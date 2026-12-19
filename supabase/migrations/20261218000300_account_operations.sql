-- A non-login, non-table-owner role owns the private implementation.
-- The API roles cannot assume this role. RLS still applies inside the RPC.
create role vocatech_writer nologin noinherit nobypassrls;
grant vocatech_writer to current_user;
create schema vocatech_private;
revoke all on schema vocatech_private from public, anon, authenticated;
grant usage on schema vocatech_private to authenticated;
grant usage on schema public to vocatech_writer;
-- Hosted postgres cannot delegate USAGE on the managed auth schema.
-- Return only the current non-anonymous identity, never the JWT or Auth rows.
create function vocatech_private.writer_uid() returns uuid
language sql stable security definer set search_path='' as $$
  select case when not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
              then auth.uid() end
$$;
revoke all on function vocatech_private.writer_uid() from public,anon,authenticated;
grant execute on function vocatech_private.writer_uid() to vocatech_writer;
grant usage, create on schema vocatech_private to vocatech_writer;
grant usage on type public.practice_mode to vocatech_writer;
grant select on public.book_quizzes,public.book_words,public.book_quiz_words to vocatech_writer;
create policy writer_read on public.book_quizzes for select to vocatech_writer using (true);
create policy writer_read on public.book_words for select to vocatech_writer using (true);
create policy writer_read on public.book_quiz_words for select to vocatech_writer using (true);

do $writer$
declare t text; owner_column text;
begin
  foreach t in array array['profiles','user_quizzes','user_words','word_progress','practice_sessions',
                           'user_preferences','sync_state','session_checkpoints','sync_operations'] loop
    owner_column := case when t='profiles' then 'id' else 'user_id' end;
    execute format('grant select, insert on public.%I to vocatech_writer',t);
    if t <> 'sync_operations' then
      execute format('grant update on public.%I to vocatech_writer',t);
    end if;
    execute format('create policy rpc_owner on public.%I for all to vocatech_writer
                    using (%I = (select vocatech_private.writer_uid())) with check (%I = (select vocatech_private.writer_uid()))',
                    t,owner_column,owner_column);
  end loop;
end
$writer$;

create function vocatech_private.apply_change(
  p_operation_id uuid, p_device_id uuid, p_action text, p_payload jsonb,
  p_base_revision bigint, p_data_generation bigint, p_stats_generation bigint
) returns jsonb
language plpgsql security definer set search_path = '' as $fn$
declare
  actor constant uuid := vocatech_private.writer_uid();
  body constant jsonb := p_payload;
  state_row public.sync_state%rowtype;
  receipt public.sync_operations%rowtype;
  fingerprint bytea;
  rev bigint;
  target uuid;
  qid uuid;
  code text;
  response jsonb;
  mode_value public.practice_mode;
  snapshot_value jsonb;
  stamp constant timestamptz := statement_timestamp();
begin
  if actor is null then
    raise exception 'Registered account required' using errcode='42501';
  end if;
  if p_operation_id is null or p_device_id is null or p_action is null
     or jsonb_typeof(body) is distinct from 'object' or octet_length(body::text)>600000
     or body ?| array['user_id','owner_id','revision','updated_at','deleted_at'] then
    raise exception 'Invalid change envelope' using errcode='22023';
  end if;
  fingerprint := sha256(convert_to(jsonb_build_array(p_device_id,p_action,body,
                      p_base_revision,p_data_generation,p_stats_generation)::text,'UTF8'));

  -- Serialize commits for a single learner. No cross-account lock or
  -- timestamp-based cursor. Failed validation rolls the whole call back.
  if p_action='initialize' then
    insert into public.sync_state(user_id) values(actor) on conflict do nothing;
  end if;
  select * into state_row from public.sync_state where user_id=actor for update;
  if not found then
    raise exception 'Initialize account first' using errcode='22023';
  end if;
  select * into receipt from public.sync_operations
    where user_id=actor and operation_id=p_operation_id;
  if found then
    if receipt.request_hash <> fingerprint then
      raise exception 'Operation ID already used for different input' using errcode='22023';
    end if;
    return receipt.result;
  end if;
  if p_base_revision is distinct from state_row.current_revision
     or p_data_generation is distinct from state_row.data_generation
     or p_stats_generation is distinct from state_row.stats_generation then
    raise exception 'Stale account revision or generation; reconcile changes' using errcode='40001';
  end if;
  rev := state_row.current_revision + 1;
  target := (body->>'id')::uuid;
  code := body->>'quiz_code';
  if p_action in ('profile','session') and body->>'timezone' is not null and not exists
      (select 1 from pg_catalog.pg_timezone_names where name=body->>'timezone') then
    raise exception 'Unknown time zone' using errcode='22023';
  end if;

  case p_action
    when 'initialize' then
      if rev<>1 or (select count(*) from public.book_quiz_words)<>899 then
        raise exception 'Account already initialized or catalog unavailable' using errcode='22023';
      end if;
      insert into public.profiles(id,revision) values(actor,rev);
      insert into public.user_quizzes(user_id,quiz_code,book_quiz_code,quiz_type,revision)
        select actor,quiz_code,quiz_code,'book',rev from public.book_quizzes;
      insert into public.user_quizzes(user_id,quiz_code,quiz_type,revision)
        values(actor,'OTHER','other',rev);
      insert into public.user_preferences(user_id,current_quiz_id,revision)
        select actor,id,rev from public.user_quizzes where user_id=actor and quiz_code='QZ1';
      -- An import must preserve deleted memberships and legacy IDs. Its
      -- vocabulary is supplied separately, never inferred from the catalog.
      if not coalesce((body->>'for_import')::boolean,false) then
        insert into public.user_words(user_id,user_quiz_id,quiz_code,book_membership_id,local_word_id,word,revision)
          select actor,q.id,q.quiz_code,m.id,q.quiz_code||'- '||m.position,w.headword,rev
          from public.user_quizzes q join public.book_quiz_words m on m.quiz_code=q.book_quiz_code
          join public.book_words w on w.id=m.book_word_id where q.user_id=actor;
      end if;

    when 'profile' then
      update public.profiles set
        display_name=case when body?'display_name' then body->>'display_name' else display_name end,
        timezone=coalesce(body->>'timezone',timezone), updated_at=stamp,revision=rev
      where id=actor;

    when 'preferences' then
      update public.user_preferences set
        current_quiz_id=coalesce((body->>'current_quiz_id')::uuid,current_quiz_id),
        default_mode=coalesce((body->>'default_mode')::public.practice_mode,default_mode),
        theme=coalesce(body->>'theme',theme),
        show_parts_of_speech=coalesce((body->>'show_parts_of_speech')::boolean,show_parts_of_speech),
        updated_at=stamp, revision=rev
      where user_id=actor;

    when 'quiz' then
      -- Only the display name can change after creation.
      update public.user_quizzes set display_name=body->>'display_name',updated_at=stamp,revision=rev
        where user_id=actor and id=target and quiz_code=code and deleted_at is null;
      if not found then
        insert into public.user_quizzes(user_id,id,quiz_code,quiz_type,display_name,revision)
          values(actor,target,code,'custom',body->>'display_name',rev);
      end if;

    when 'word' then
      -- Full editable record, not a patch. Never move/reassign an existing ID.
      if octet_length(body::text)>131072 or exists (
        select from jsonb_each(body) f where f.key in ('variants','parts_of_speech','synonyms','antonyms')
          and (jsonb_typeof(f.value)<>'array' or jsonb_path_exists(f.value,'$[*] ? (@.type() != "string")'))
      ) then raise exception 'Invalid word fields' using errcode='22023'; end if;
      qid := (body->>'user_quiz_id')::uuid;
      if not exists (select from public.user_quizzes where user_id=actor and id=qid
                     and quiz_code=code and deleted_at is null) then
        raise exception 'Invalid quiz' using errcode='22023';
      end if;
      insert into public.user_words as w
        (user_id,id,user_quiz_id,quiz_code,book_membership_id,local_word_id,word,
         meaning,example,usage,variants,parts_of_speech,synonyms,antonyms,notes,revision)
      values (actor,target,qid,code,(body->>'book_membership_id')::uuid,body->>'local_word_id',
        btrim(body->>'word'),body->>'meaning',body->>'example',body->>'usage',
        array(select jsonb_array_elements_text(body->'variants')),
        array(select jsonb_array_elements_text(body->'parts_of_speech')),
        array(select jsonb_array_elements_text(body->'synonyms')),
        array(select jsonb_array_elements_text(body->'antonyms')),body->>'notes',rev)
      on conflict (user_id,id) do update set
        word=excluded.word,meaning=excluded.meaning,example=excluded.example,usage=excluded.usage,
        variants=excluded.variants,parts_of_speech=excluded.parts_of_speech,
        synonyms=excluded.synonyms,antonyms=excluded.antonyms,notes=excluded.notes,
        updated_at=stamp,revision=rev
      where w.deleted_at is null and w.user_quiz_id=excluded.user_quiz_id
        and w.local_word_id=excluded.local_word_id
        and w.book_membership_id is not distinct from excluded.book_membership_id;
      if not found then raise exception 'Immutable or deleted word' using errcode='22023'; end if;

    when 'delete_word' then
      update public.user_words set deleted_at=stamp,updated_at=stamp,revision=rev
        where user_id=actor and id=target and deleted_at is null;
      if not found then raise exception 'Invalid word' using errcode='22023'; end if;

    when 'pass','restore','miss','clean' then
      if not exists (select from public.user_words where user_id=actor and id=target and deleted_at is null) then
        raise exception 'Invalid word' using errcode='22023';
      end if;
      insert into public.word_progress(user_id,user_word_id,revision)
        values(actor,target,rev) on conflict do nothing;
      update public.word_progress set
        mastery_passes=case p_action when 'restore' then 0 when 'pass' then mastery_passes+1 else mastery_passes end,
        status=case when p_action='pass' and mastery_passes=2 then 'archived' else 'active' end,
        archived_at=case when p_action='pass' and mastery_passes=2 then stamp end,
        missed_count=case when p_action='miss' then missed_count+1
          when p_action='clean' or (p_action='pass' and mastery_passes=2) then 0 else missed_count end,
        last_missed_at=case when p_action='miss' then stamp else last_missed_at end,
        updated_at=stamp,revision=rev
      where user_id=actor and user_word_id=target
        and (status='archived')=(p_action='restore');
      if not found then raise exception 'Invalid mastery transition' using errcode='22023'; end if;

    when 'session' then
      insert into public.practice_sessions
        (user_id,id,legacy_session_id,user_quiz_id,quiz_code,mode,words_typed,chars_typed,
         correct_chars,accuracy,wpm,duration_ms,completed_at,local_date,local_time,timezone,device_id,revision)
      values(actor,target,body->>'legacy_session_id',(body->>'user_quiz_id')::uuid,code,
        (body->>'mode')::public.practice_mode,(body->>'words_typed')::integer,
        (body->>'chars_typed')::integer,(body->>'correct_chars')::integer,
        (body->>'accuracy')::numeric,(body->>'wpm')::integer,(body->>'duration_ms')::bigint,
        (body->>'completed_at')::timestamptz,(body->>'local_date')::date,
        (body->>'local_time')::time,body->>'timezone',p_device_id,rev);
      update public.session_checkpoints set deleted_at=stamp,snapshot='{}',updated_at=stamp,revision=rev
        where user_id=actor and session_id=target and deleted_at is null;

    when 'pause' then
      mode_value := (body->>'mode')::public.practice_mode;
      snapshot_value := body->'snapshot';
      if exists (select from public.practice_sessions where user_id=actor and id=target)
         or (code not in ('MISSED','MASTERED','MISTAKES') and not exists
           (select from public.user_quizzes where user_id=actor and quiz_code=code and deleted_at is null))
         or (mode_value='story' and (not exists (select from public.book_quizzes where quiz_code=code)
           or snapshot_value->'queue' is distinct from
             jsonb_build_array(jsonb_build_object('quizId',code,'wordId','STORY'))))
         or (mode_value<>'story' and exists (
           select from jsonb_array_elements(snapshot_value->'queue') e
           where not exists (select from public.user_words w where w.user_id=actor
             and w.quiz_code=e->>'quizId' and w.local_word_id=e->>'wordId' and w.deleted_at is null)
         )) then raise exception 'Invalid checkpoint' using errcode='22023'; end if;
      insert into public.session_checkpoints as c
        (user_id,device_id,session_id,quiz_code,mode,snapshot,content_version,revision)
      values(actor,p_device_id,target,code,mode_value,snapshot_value,(body->>'content_version')::integer,rev)
      on conflict (user_id,device_id) do update set session_id=excluded.session_id,
        quiz_code=excluded.quiz_code,mode=excluded.mode,snapshot=excluded.snapshot,
        content_version=excluded.content_version,updated_at=stamp,deleted_at=null,revision=rev
      where c.deleted_at is not null or c.session_id=excluded.session_id;
      if not found then raise exception 'Another session is paused' using errcode='22023'; end if;

    when 'discard','clear_stats' then
      if p_action='clear_stats' then
        update public.practice_sessions set deleted_at=stamp,revision=rev
          where user_id=actor and deleted_at is null;
        update public.word_progress set missed_count=0,last_missed_at=null,updated_at=stamp,revision=rev
          where user_id=actor and (missed_count>0 or last_missed_at is not null);
        state_row.stats_generation := state_row.stats_generation+1;
      end if;
      update public.session_checkpoints set deleted_at=stamp,snapshot='{}',updated_at=stamp,revision=rev
        where user_id=actor and deleted_at is null
          and (p_action='clear_stats' or (device_id=p_device_id and session_id=target));
      if not found and p_action='discard' then raise exception 'Unknown checkpoint' using errcode='22023'; end if;
    else raise exception 'Unknown operation' using errcode='22023';
  end case;

  update public.sync_state set current_revision=rev,stats_generation=state_row.stats_generation,
    updated_at=stamp where user_id=actor;
  response := jsonb_build_object('revision',rev,'stats_generation',state_row.stats_generation,
                               'data_generation',state_row.data_generation);
  insert into public.sync_operations(user_id,operation_id,device_id,operation_type,request_hash,applied_revision,result)
    values(actor,p_operation_id,p_device_id,p_action,fingerprint,rev,response);
  return response;
end
$fn$;

revoke all on function vocatech_private.apply_change(uuid,uuid,text,jsonb,bigint,bigint,bigint)
  from public, anon, authenticated;
grant execute on function vocatech_private.apply_change(uuid,uuid,text,jsonb,bigint,bigint,bigint) to authenticated;
alter function vocatech_private.apply_change(uuid,uuid,text,jsonb,bigint,bigint,bigint)
  owner to vocatech_writer;
revoke create on schema vocatech_private from vocatech_writer;

create function public.apply_change(
  p_operation_id uuid, p_device_id uuid, p_action text, p_payload jsonb,
  p_base_revision bigint, p_data_generation bigint, p_stats_generation bigint
) returns jsonb language sql security invoker set search_path = ''
as $fn$ select vocatech_private.apply_change($1,$2,$3,$4,$5,$6,$7) $fn$;
revoke all on function public.apply_change(uuid,uuid,text,jsonb,bigint,bigint,bigint)
  from public, anon, authenticated;
grant execute on function public.apply_change(uuid,uuid,text,jsonb,bigint,bigint,bigint) to authenticated;
