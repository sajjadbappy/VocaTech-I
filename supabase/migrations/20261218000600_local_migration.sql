-- Only a completed, verified transaction can leave a migration receipt.
create table public.migration_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  source_hash text not null check (source_hash ~ '^[0-9a-f]{64}$'),
  revision bigint not null,
  verified_keys integer not null,
  completed_at timestamptz not null default statement_timestamp(),
  primary key(user_id,source_hash)
);
alter table public.migration_receipts enable row level security;
revoke all on public.migration_receipts from public,anon,authenticated;
grant select,insert on public.migration_receipts to vocatech_writer;
create policy own_migration_receipts on public.migration_receipts to vocatech_writer
  using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
grant execute on function public.study_delta(bigint,uuid) to vocatech_writer;

-- Use the actual live identifiers, including revision-one book rows which
-- incremental sync normally reconstructs from the bundled edition.
create function vocatech_private.migration_view(p_device uuid,p_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor constant uuid:=auth.uid();
  snapshot jsonb;
  receipt jsonb;
  words jsonb;
  quizzes jsonb;
begin
  if actor is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception 'Registered account required' using errcode='42501';
  end if;
  select to_jsonb(r)-'user_id' into receipt from public.migration_receipts r
    where user_id=actor and source_hash=p_hash;
  snapshot:=public.study_delta(0,p_device);
  select jsonb_object_agg('q:'||quiz_code,coalesce(display_name,'')) into quizzes
    from public.user_quizzes where user_id=actor and deleted_at is null;
  select jsonb_object_agg('w:'||w.local_word_id,case when w.deleted_at is null then
    jsonb_build_object('word',w.word,'bookNumber',m.position,
      'meaning',coalesce(w.meaning,d.meaning,''),'example',coalesce(w.example,d.example,''),
      'usage',coalesce(w.usage,d.usage,''),'notes',coalesce(w.notes,''),
      'partsOfSpeech',w.parts_of_speech,'variants',w.variants,'synonyms',w.synonyms,'antonyms',w.antonyms)
    end order by w.deleted_at nulls last) into words
    from public.user_words w left join public.book_quiz_words m on m.id=w.book_membership_id
    left join public.book_words d on d.id=m.book_word_id where w.user_id=actor;
  return jsonb_build_object('owner',actor,'revision',coalesce((snapshot->>'revision')::bigint,0),
    'receipt',receipt,'records',coalesce(snapshot->'changes','{}')||coalesce(quizzes,'{}')||coalesce(words,'{}'));
end $$;

create function vocatech_private.migrate_local(p_device uuid,p_hash text,p_revision bigint,
  p_confirm boolean,p_records jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor constant uuid:=auth.uid();
  rev bigint; fresh boolean; receipt public.migration_receipts%rowtype;
  k text; val jsonb; code text; wid text; target uuid; qid uuid; membership uuid;
  before_word public.user_words%rowtype;
  stamp constant timestamptz:=statement_timestamp();
  actual jsonb;
begin
  if actor is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception 'Registered account required' using errcode='42501';
  end if;
  if p_confirm is not true or p_device is null or p_revision is null or p_hash is null
    or p_hash !~ '^[0-9a-f]{64}$' or jsonb_typeof(p_records) is distinct from 'object'
    or octet_length(p_records::text)>8000000 then
    raise exception 'Invalid migration envelope' using errcode='22023';
  end if;
  insert into public.sync_state(user_id) values(actor) on conflict do nothing;
  select current_revision into strict rev from public.sync_state where user_id=actor for update;
  select * into receipt from public.migration_receipts where user_id=actor and source_hash=p_hash;
  if found then return to_jsonb(receipt)-'user_id'; end if;
  if rev<>p_revision then raise exception 'Preview expired' using errcode='PT409'; end if;
  fresh:=rev=0;
  if fresh then
    perform vocatech_private.apply_change(gen_random_uuid(),p_device,'initialize',
      '{"for_import":true}',0,0,0);
    rev:=1;
  end if;
  rev:=rev+1;
  -- Establish quizzes before references and words before progress.
  for k,val in select key,value from jsonb_each(p_records)
    order by case left(key,2) when 'q:' then 1 when 'w:' then 2 when 'p:' then 3 else 4 end
  loop
    wid:=substr(k,3);
    code:=split_part(wid,'-',1);
    if left(k,2)='q:' then
      insert into public.user_quizzes(user_id,quiz_code,quiz_type,display_name,revision)
        select actor,wid,'custom',val#>>'{}',rev where not exists
          (select from public.user_quizzes where user_id=actor and quiz_code=wid);
      update public.user_quizzes set display_name=val#>>'{}',updated_at=stamp,revision=rev
        where user_id=actor and quiz_code=wid and deleted_at is null
          and coalesce(display_name,'') is distinct from val#>>'{}';
    elsif left(k,2)='w:' then
      select id into strict qid from public.user_quizzes where user_id=actor and quiz_code=code and deleted_at is null;
      select * into before_word from public.user_words where user_id=actor and local_word_id=wid;
      if before_word.deleted_at is not null then raise exception 'Deleted identifier' using errcode='22023'; end if;
      if val='null'::jsonb then
        -- Missing edition members on first import must not return on another device.
        if not fresh then raise exception 'Cannot remove cloud data' using errcode='22023'; end if;
        insert into public.user_words(user_id,user_quiz_id,quiz_code,local_word_id,word,deleted_at,revision)
          select actor,qid,code,wid,d.headword,stamp,rev from public.book_quiz_words m
          join public.book_words d on d.id=m.book_word_id where m.quiz_code=code
            and m.position=split_part(wid,'- ',2)::integer;
        continue;
      end if;
      select id into membership from public.book_quiz_words where quiz_code=code and position=(val->>'bookNumber')::integer;
      if (val->>'bookNumber' is not null and membership is null) or
        (before_word.id is not null and (before_word.book_membership_id is distinct from membership
          or lower(before_word.word)<>lower(val->>'word'))) then
        raise exception 'Conflicting word identity' using errcode='22023';
      end if;
      insert into public.user_words(user_id,id,user_quiz_id,quiz_code,local_word_id,book_membership_id,word,
        meaning,example,usage,notes,variants,parts_of_speech,synonyms,antonyms,revision)
      values(actor,coalesce(before_word.id,gen_random_uuid()),qid,code,wid,membership,val->>'word',
        val->>'meaning',val->>'example',val->>'usage',val->>'notes',
        array(select jsonb_array_elements_text(val->'variants')),array(select jsonb_array_elements_text(val->'partsOfSpeech')),
        array(select jsonb_array_elements_text(val->'synonyms')),array(select jsonb_array_elements_text(val->'antonyms')),rev)
      on conflict(user_id,id) do update set word=excluded.word,meaning=excluded.meaning,example=excluded.example,
        usage=excluded.usage,notes=excluded.notes,variants=excluded.variants,parts_of_speech=excluded.parts_of_speech,
        synonyms=excluded.synonyms,antonyms=excluded.antonyms,revision=rev,updated_at=stamp;
    elsif left(k,2)='p:' then
      select id into strict target from public.user_words where user_id=actor and local_word_id=wid and deleted_at is null;
      insert into public.word_progress as p(user_id,user_word_id,mastery_passes,missed_count,status,archived_at,last_missed_at,revision)
      values(actor,target,(val->>0)::integer,(val->>1)::integer,
        case when val->>0='3' then 'archived' else 'active' end,
        case when val->>0='3' then stamp end,case when (val->>1)::integer>0 then stamp end,rev)
      on conflict(user_id,user_word_id) do update set mastery_passes=excluded.mastery_passes,
        missed_count=excluded.missed_count,status=excluded.status,archived_at=coalesce(p.archived_at,excluded.archived_at),
        last_missed_at=excluded.last_missed_at,revision=rev,updated_at=stamp
        where p.mastery_passes<=excluded.mastery_passes and p.restore_epoch=(val->>2)::bigint;
    elsif left(k,2)='h:' then
      select id into qid from public.user_quizzes where user_id=actor and quiz_code=val->>'quizId' and deleted_at is null;
      insert into public.practice_sessions(user_id,id,legacy_session_id,user_quiz_id,quiz_code,mode,words_typed,
        chars_typed,correct_chars,accuracy,wpm,duration_ms,completed_at,local_date,local_time,device_id,revision)
      values(actor,gen_random_uuid(),wid,qid,val->>'quizId',(val->>'mode')::public.practice_mode,
        (val->>'wordsTyped')::integer,(val->>'charsTyped')::integer,(val->>'correctChars')::integer,
        (val->>'accuracy')::numeric,(val->>'wpm')::integer,(val->>'durationMs')::bigint,
        to_timestamp((val->>'timestamp')::bigint/1000.0),(val->>'date')::date,(val->>'time')::time,p_device,rev);
    elsif k='checkpoint' then
      insert into public.session_checkpoints(user_id,device_id,session_id,quiz_code,mode,snapshot,content_version,revision)
      values(actor,p_device,gen_random_uuid(),val->>'quizId',(val->>'mode')::public.practice_mode,val,2,rev)
      on conflict(user_id,device_id) do update set session_id=excluded.session_id,quiz_code=excluded.quiz_code,
        mode=excluded.mode,snapshot=excluded.snapshot,deleted_at=null,updated_at=stamp,revision=rev;
    elsif k not in ('s:currentQuiz','s:theme','s:mode','s:showPartsOfSpeech') then
      raise exception 'Unknown record' using errcode='22023';
    end if;
  end loop;
  if fresh and (not exists(select from public.user_words where user_id=actor and deleted_at is null)
    or exists(select from public.book_quiz_words m where not (p_records ? ('w:'||m.quiz_code||'- '||m.position)))) then
    raise exception 'Incomplete library' using errcode='22023';
  end if;
  if p_records ?| array['s:currentQuiz','s:theme','s:mode','s:showPartsOfSpeech'] then
    update public.user_preferences set theme=coalesce(p_records->>'s:theme',theme),
      default_mode=coalesce((p_records->>'s:mode')::public.practice_mode,default_mode),
      show_parts_of_speech=coalesce((p_records->>'s:showPartsOfSpeech')::boolean,show_parts_of_speech),
      current_quiz_id=coalesce((select id from public.user_quizzes where user_id=actor
        and quiz_code=p_records->>'s:currentQuiz'),current_quiz_id),revision=rev,updated_at=stamp where user_id=actor;
  end if;
  update public.sync_state set current_revision=rev,migration_completed_at=stamp,updated_at=stamp where user_id=actor;
  actual:=vocatech_private.migration_view(p_device,p_hash)->'records';
  if exists(select from jsonb_each(p_records) e where actual->e.key is distinct from e.value) then
    raise exception 'Migration verification failed' using errcode='22023';
  end if;
  insert into public.migration_receipts(user_id,source_hash,revision,verified_keys)
    values(actor,p_hash,rev,(select count(*) from jsonb_object_keys(p_records))) returning * into receipt;
  return to_jsonb(receipt)-'user_id';
end $$;

create function public.migration_view(p_device uuid,p_hash text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select vocatech_private.migration_view($1,$2)
$$;
create function public.migrate_local(p_device uuid,p_hash text,p_revision bigint,p_confirm boolean,p_records jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select vocatech_private.migrate_local($1,$2,$3,$4,$5)
$$;
grant create on schema vocatech_private to vocatech_writer;
do $$
declare signature text;
begin
  foreach signature in array array['migration_view(uuid,text)','migrate_local(uuid,text,bigint,boolean,jsonb)'] loop
    execute 'revoke all on function public.'||signature||' from public,anon,authenticated';
    execute 'revoke all on function vocatech_private.'||signature||' from public,anon,authenticated';
    execute 'grant execute on function public.'||signature||' to authenticated';
    execute 'grant execute on function vocatech_private.'||signature||' to authenticated';
    execute 'alter function vocatech_private.'||signature||' owner to vocatech_writer';
  end loop;
end $$;
revoke create on schema vocatech_private from vocatech_writer;
