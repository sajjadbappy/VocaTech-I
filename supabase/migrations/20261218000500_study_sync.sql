-- Batches are atomic and replayable even if the connection closes after COMMIT.
create table public.study_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  batch_id uuid not null,
  fingerprint bytea not null,
  result jsonb not null,
  primary key(user_id,batch_id)
);
alter table public.study_receipts enable row level security;
revoke all on public.study_receipts from public,anon,authenticated;
grant select,insert on public.study_receipts to vocatech_writer;
create policy own_receipts on public.study_receipts to vocatech_writer
  using(user_id=(select vocatech_private.writer_uid())) with check(user_id=(select vocatech_private.writer_uid()));

-- Distinguish a deliberate restore from a stale device with fewer passes.
alter table public.word_progress add column restore_epoch bigint not null default 0;
create function vocatech_private.track_restore() returns trigger
language plpgsql set search_path='' as $$
begin
  if old.status='archived' and new.status='active' then
    new.restore_epoch := old.restore_epoch+1;
  end if;
  return new;
end $$;
revoke all on function vocatech_private.track_restore() from public, anon, authenticated;
create trigger count_restores before update on public.word_progress
  for each row execute function vocatech_private.track_restore();

-- One statement snapshot includes the watermark and all rows through it.
-- Edition 2 memberships installed at revision 1 already exist in the client.
create function public.study_delta(p_since bigint, p_device uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
select jsonb_build_object(
  'owner',s.user_id,'revision',s.current_revision,'stats',s.stats_generation,'generation',s.data_generation,
  'minimum',s.minimum_available_revision,
  'changes',coalesce((select jsonb_object_agg(k,v) from (
    select 'q:'||q.quiz_code k, to_jsonb(coalesce(q.display_name,'')) v
      from public.user_quizzes q where q.user_id=s.user_id and q.revision>greatest(1,p_since)
    union all
    select 'w:'||w.local_word_id, case when w.deleted_at is null then jsonb_build_object(
      'word',w.word,'meaning',w.meaning,'example',w.example,'usage',w.usage,'notes',w.notes,
      'bookNumber',m.position,'partsOfSpeech',w.parts_of_speech,'variants',w.variants,
      'synonyms',w.synonyms,'antonyms',w.antonyms) end
      from public.user_words w left join public.book_quiz_words m on m.id=w.book_membership_id
      where w.user_id=s.user_id and w.revision>greatest(1,p_since)
    union all
    select 'p:'||w.local_word_id, jsonb_build_array(p.mastery_passes,p.missed_count,p.restore_epoch)
      from public.word_progress p join public.user_words w on w.user_id=p.user_id and w.id=p.user_word_id
      where p.user_id=s.user_id and p.revision>p_since and w.deleted_at is null
    union all
    select 's:'||e.key,e.value from public.user_preferences u
      join public.user_quizzes q on q.user_id=u.user_id and q.id=u.current_quiz_id
      cross join lateral jsonb_each(jsonb_build_object('theme',u.theme,'mode',u.default_mode,
        'currentQuiz',q.quiz_code,'showPartsOfSpeech',u.show_parts_of_speech)) e
      where u.user_id=s.user_id and u.revision>p_since
    union all
    select 'h:'||coalesce(h.legacy_session_id,h.id::text),
      case when h.deleted_at is null then jsonb_build_object(
        'id',coalesce(h.legacy_session_id,h.id::text),'timestamp',(extract(epoch from h.completed_at)*1000)::bigint,
        'date',h.local_date,'time',h.local_time,'quizId',h.quiz_code,'mode',h.mode,'wordsTyped',h.words_typed,
        'charsTyped',h.chars_typed,'correctChars',h.correct_chars,'accuracy',h.accuracy,
        'wpm',h.wpm,'durationMs',h.duration_ms) end
      from public.practice_sessions h where h.user_id=s.user_id and h.revision>p_since
    union all
    select 'checkpoint',case when c.deleted_at is null then c.snapshot end
      from public.session_checkpoints c where c.user_id=s.user_id and c.device_id=p_device and c.revision>p_since
  ) rows),'{}'::jsonb))
from public.sync_state s where s.user_id=vocatech_private.writer_uid()
$$;
revoke all on function public.study_delta(bigint,uuid) from public,anon,authenticated;
grant execute on function public.study_delta(bigint,uuid) to authenticated;
-- Invoked by both the learner directly and the restricted migration writer.
grant execute on function vocatech_private.writer_uid() to authenticated;

create function vocatech_private.commit_study(p_batch uuid,p_device uuid,p_revision bigint,
  p_generation bigint,p_stats bigint,p_ops jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor constant uuid := vocatech_private.writer_uid();
  digest bytea;
  receipt public.study_receipts%rowtype;
  cur public.sync_state%rowtype;
  op jsonb; a text; b jsonb; code text; wid text; target uuid; qid uuid; membership uuid;
  ack jsonb;
begin
  if actor is null then
    raise exception 'Registered account required' using errcode='42501';
  end if;
  if p_batch is null or p_device is null or jsonb_typeof(p_ops) is distinct from 'array'
    or jsonb_array_length(p_ops) not between 1 and 100 or octet_length(p_ops::text)>1500000 then
    raise exception 'Invalid batch' using errcode='22023';
  end if;
  digest := sha256(convert_to(jsonb_build_array(p_device,p_revision,p_generation,p_stats,p_ops)::text,'UTF8'));
  select * into strict cur from public.sync_state where user_id=actor for update;
  select * into receipt from public.study_receipts where user_id=actor and batch_id=p_batch;
  if found then
    if receipt.fingerprint<>digest then raise exception 'Batch ID reused' using errcode='22023'; end if;
    return receipt.result;
  end if;
  if (cur.current_revision,cur.data_generation,cur.stats_generation)
    is distinct from (p_revision,p_generation,p_stats) then
    -- This is an application precondition, not a serialization failure.
    -- Gateways may retry 40001 internally without ever changing the cursor.
    raise exception 'Stale checkpoint' using errcode='PT409';
  end if;
  for op in select value from jsonb_array_elements(p_ops) loop
    a:=op->>'action'; b:=op->'body'; wid:=op->>'word'; code:=coalesce(op->>'quiz',split_part(wid,'-',1));
    select id into qid from public.user_quizzes where user_id=actor and quiz_code=code and deleted_at is null;
    if a='quiz' then
      b:=b||jsonb_build_object('id',coalesce(qid,gen_random_uuid()),'quiz_code',code);
    elsif a in ('word','pass','restore','clean','miss','delete_word') then
      select id,book_membership_id into target,membership from public.user_words
        where user_id=actor and local_word_id=wid and deleted_at is null;
      if a='word' then
        if target is null and exists(select from public.user_words where user_id=actor and local_word_id=wid) then
          raise exception 'Deleted identifier' using errcode='22023';
        end if;
        b:=b||jsonb_build_object('id',coalesce(target,gen_random_uuid()),'user_quiz_id',qid,
          'quiz_code',code,'local_word_id',wid,'book_membership_id',membership);
      else
        b:=jsonb_build_object('id',target);
      end if;
    elsif a='preferences' then
      if code is not null then
        if qid is null then raise exception 'Missing quiz' using errcode='22023'; end if;
        b:=b||jsonb_build_object('current_quiz_id',qid);
      end if;
    elsif a='session' then
      b:=b||jsonb_build_object('user_quiz_id',qid,'quiz_code',code);
    elsif a in ('pause','discard') then
      select session_id into target from public.session_checkpoints where user_id=actor and device_id=p_device and deleted_at is null;
      b:=b||jsonb_build_object('id',coalesce(target,gen_random_uuid()));
    elsif a is distinct from 'clear_stats' then
      raise exception 'Unsupported operation' using errcode='22023';
    end if;
    ack:=vocatech_private.apply_change((op->>'id')::uuid,p_device,a,b,
      cur.current_revision,cur.data_generation,cur.stats_generation);
    if (ack->>'revision')::bigint<>cur.current_revision+1 then
      raise exception 'Operation replay outside batch' using errcode='22023';
    end if;
    cur.current_revision:=cur.current_revision+1;
    cur.stats_generation:=(ack->>'stats_generation')::bigint;
  end loop;
  ack:=ack||jsonb_build_object('batch',p_batch,'owner',actor);
  insert into public.study_receipts values(actor,p_batch,digest,ack);
  return ack;
end $$;
revoke all on function vocatech_private.commit_study(uuid,uuid,bigint,bigint,bigint,jsonb) from public,anon,authenticated;
grant execute on function vocatech_private.commit_study(uuid,uuid,bigint,bigint,bigint,jsonb) to authenticated;
grant create on schema vocatech_private to vocatech_writer;
alter function vocatech_private.commit_study(uuid,uuid,bigint,bigint,bigint,jsonb) owner to vocatech_writer;
revoke create on schema vocatech_private from vocatech_writer;
create function public.commit_study(p_batch uuid,p_device uuid,p_revision bigint,
  p_generation bigint,p_stats bigint,p_ops jsonb) returns jsonb
language sql security invoker set search_path='' as $$
  select vocatech_private.commit_study($1,$2,$3,$4,$5,$6)
$$;
revoke all on function public.commit_study(uuid,uuid,bigint,bigint,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.commit_study(uuid,uuid,bigint,bigint,bigint,jsonb) to authenticated;
