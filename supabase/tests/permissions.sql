-- psql integration tests. Disposable local databases only. No committed fixtures.
\set ON_ERROR_STOP on
begin;
set local plpgsql.check_asserts = on;
insert into auth.users(id,email_confirmed_at) values
 ('10000000-0000-4000-8000-000000000001',now()),
 ('20000000-0000-4000-8000-000000000002',now());
insert into auth.sessions(id,user_id) values
 ('f0000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001'),
 ('f0000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002');

-- Runs with the current test role, including for failed statements.
create function pg_temp.expect_error(command text, expected text) returns void
language plpgsql security invoker as $$
begin
  begin
    execute command;
  exception when others then
    if sqlstate=expected then return; end if;
    raise;
  end;
  raise exception 'Expected SQLSTATE % for %',expected,command;
end $$;

create function pg_temp.change(action text, body jsonb, base bigint, op uuid default gen_random_uuid())
returns jsonb language sql security invoker as $$
  select public.apply_change(op,'dddddddd-0000-4000-8000-000000000001',action,body,base,0,0)
$$;

do $$
declare t text;
begin
  foreach t in array array['book_quizzes','book_words','book_quiz_words','profiles','user_quizzes',
    'user_words','word_progress','practice_sessions','user_preferences','sync_state',
    'sync_operations','session_checkpoints','migration_receipts'] loop
    assert (select relrowsecurity from pg_class where oid=('public.'||t)::regclass), t;
    assert not has_table_privilege('anon','public.'||t,'INSERT,UPDATE,DELETE,TRUNCATE'), t;
    assert not has_table_privilege('authenticated','public.'||t,'INSERT,UPDATE,DELETE,TRUNCATE'), t;
    assert not has_table_privilege('anon','public.'||t,'SELECT'), t;
  end loop;
  assert not has_table_privilege('authenticated','public.sync_operations','SELECT');
  assert not has_function_privilege('anon','vocatech_private.active_session()','EXECUTE');
  assert not has_table_privilege('vocatech_writer','auth.sessions','SELECT');
  assert not has_schema_privilege('vocatech_writer','auth','USAGE');
  assert has_function_privilege('authenticated','vocatech_private.writer_uid()','EXECUTE');
  assert not has_function_privilege('anon','vocatech_private.writer_uid()','EXECUTE');
  assert not has_table_privilege('authenticated','auth.sessions','SELECT');
  assert not has_table_privilege('authenticated','public.migration_receipts','SELECT');
  assert not has_function_privilege('anon','public.migration_view(uuid,text)','EXECUTE');
  assert not has_function_privilege('anon','public.migrate_local(uuid,text,bigint,boolean,jsonb)','EXECUTE');
  assert not has_table_privilege('authenticated','public.study_receipts','SELECT,UPDATE,DELETE,INSERT');
  assert not has_function_privilege('anon','public.study_delta(bigint,uuid)','EXECUTE');
  assert not has_function_privilege('anon','public.commit_study(uuid,uuid,bigint,bigint,bigint,jsonb)','EXECUTE');
  assert not pg_has_role('anon','vocatech_writer','MEMBER');
  assert not pg_has_role('authenticated','vocatech_writer','MEMBER');
  assert (select not (rolcanlogin or rolbypassrls or rolsuper) from pg_roles where rolname='vocatech_writer');
  assert not has_table_privilege('vocatech_writer','public.book_words','INSERT,UPDATE,DELETE');
  assert not has_table_privilege('vocatech_writer','public.user_words','DELETE,TRUNCATE');
  assert not has_schema_privilege('vocatech_writer','vocatech_private','CREATE');
  assert not has_function_privilege('anon',
    'vocatech_private.apply_change(uuid,uuid,text,jsonb,bigint,bigint,bigint)','EXECUTE');
end $$;
\echo PASS: RLS and explicit table grants

set local role anon;
do $$
begin
  perform pg_temp.expect_error('select * from public.book_quizzes','42501');
  perform pg_temp.expect_error('select * from public.book_words','42501');
  perform pg_temp.expect_error('select * from public.book_quiz_words','42501');
  perform pg_temp.expect_error('select * from public.user_words','42501');
  perform pg_temp.expect_error('select * from public.archived_words','42501');
  perform pg_temp.expect_error('update public.book_quizzes set title=''edited''','42501');
  perform pg_temp.expect_error('select pg_temp.change(''initialize'',''{}'',0)','42501');
end $$;
\echo PASS: guest denied catalog, private reads, RPC and writes

set local role authenticated;
do $$ begin
  assert not exists (select from public.book_words);
end $$;
select pg_temp.expect_error('select pg_temp.change(''initialize'',''{}'',0)','42501');
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000001","is_anonymous":true}';
select pg_temp.expect_error('select pg_temp.change(''initialize'',''{}'',0)','42501');
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000001","session_id":"f0000000-0000-4000-8000-000000000001"}';
do $$
begin
  assert (select count(*)=86 from public.book_quizzes);
  assert (select count(*)=893 from public.book_words);
  assert (select count(*)=899 from public.book_quiz_words);
  assert (select sum(jsonb_array_length(usage_notes))=26 from public.book_quizzes);
  assert not exists (select from public.book_quiz_words m join public.book_quizzes b using(quiz_code)
                     where strpos(b.story_text,m.typing_sentence)=0);
end $$;
\echo PASS: valid session can read all catalog entries

do $$
declare
  quiz uuid;
  w uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  op uuid := gen_random_uuid();
  payload jsonb;
  result jsonb;
begin
  assert (select count(*)=899 from public.book_quiz_words);
  perform pg_temp.expect_error('update public.book_words set meaning=''edited''','42501');
  perform pg_temp.expect_error('select * from public.sync_operations','42501');
  perform pg_temp.change('initialize','{}',0);
  assert (select count(*)=87 from public.user_quizzes);
  assert (select count(*)=899 from public.user_words);
  assert (select count(*)=1 from public.user_words where local_word_id='QZ1- 1' and word='abash');
  select id into strict quiz from public.user_quizzes where quiz_code='QZ1';
  perform pg_temp.change('profile','{"display_name":"Learner A","timezone":"Asia/Dhaka"}',1);
  perform pg_temp.change('preferences','{"theme":"sepia","default_mode":"story"}',2);
  assert (select theme='sepia' from public.user_preferences);
  perform pg_temp.change('quiz','{"id":"aaaaaaaa-0000-4000-8000-000000000002","quiz_code":"QZ87","display_name":"Personal"}',3);
  payload := jsonb_build_object('user_quiz_id',quiz,'quiz_code','QZ1','id',w,'word','personal','local_word_id','QZ1- 12');
  perform pg_temp.change('word',payload,4);
  perform pg_temp.change('word',payload||'{"notes":"private","example":"","variants":["alternative"]}',5);
  assert (select notes='private' and example='' and variants[1]='alternative' from public.user_words where id=w);
  perform pg_temp.expect_error('update public.user_words set word=''bypass''','42501');
  perform pg_temp.expect_error('select pg_temp.change(''preferences'',''{"theme":"unknown"}'',6)','23514');
  perform pg_temp.expect_error('select pg_temp.change(''profile'',''{"user_id":"spoof"}'',6)','22023');
  perform pg_temp.expect_error('select pg_temp.change(''profile'',''{}'',5)','40001');
  perform pg_temp.expect_error(format('select pg_temp.change(''word'',%L,6)',
     payload||jsonb_build_object('id',gen_random_uuid(),'local_word_id','QZ1- 13','word','PERSONAL')),'23505');
  perform pg_temp.expect_error(format('select pg_temp.change(''word'',%L,6)',
     payload||jsonb_build_object('id',gen_random_uuid(),'local_word_id','QZ2- 13','word','invalid')),'23514');
  perform pg_temp.expect_error(format('select pg_temp.change(''word'',%L,6)',
     payload||jsonb_build_object('id',gen_random_uuid(),'local_word_id','QZ1- 14','word','mismatch',
      'book_membership_id',(select id from public.book_quiz_words where quiz_code='QZ2' and position=1))),'23505');
  assert (select current_revision=6 from public.sync_state);
  payload := jsonb_build_object('id',w);
  perform pg_temp.change('miss',payload,6);
  assert (select count(*)=1 from public.missed_words);
  result := pg_temp.change('pass',payload,7,op);
  assert pg_temp.change('pass',payload,7,op)=result;
  perform pg_temp.expect_error(format('select pg_temp.change(''clean'',%L,7,%L)',payload,op),'22023');
  assert (select mastery_passes=1 from public.word_progress);
  perform pg_temp.change('pass',payload,8);
  perform pg_temp.change('pass',payload,9);
  assert (select count(*)=1 from public.archived_words);
  assert not exists(select from public.missed_words);
  perform pg_temp.expect_error(format('select pg_temp.change(''pass'',%L,10)',payload),'22023');
  perform pg_temp.change('restore',payload,10);
  assert (select mastery_passes=0 from public.word_progress);
  perform pg_temp.change('miss',payload,11);
  payload := jsonb_build_object('id',gen_random_uuid(),'user_quiz_id',quiz,'quiz_code','QZ1','mode','story',
    'words_typed',70,'chars_typed',388,'correct_chars',388,'accuracy',100,'wpm',40,'duration_ms',116400,
    'completed_at','2026-12-18T10:00:00Z','local_date','2026-12-18','local_time','10:00:00');
  perform pg_temp.expect_error(format('select pg_temp.change(''session'',%L,12)',payload||'{"correct_chars":999}'),'23514');
  perform pg_temp.change('session',payload,12);
  perform pg_temp.expect_error(format('select pg_temp.change(''session'',%L,13)',payload),'23505');
  payload := '{"id":"aaaaaaaa-0000-4000-8000-000000000003","quiz_code":"QZ1","mode":"story","content_version":1,
    "snapshot":{"quizId":"QZ1","mode":"story","index":0,"queue":[{"quizId":"QZ1","wordId":"STORY"}]}}';
  perform pg_temp.expect_error(format('select pg_temp.change(''pause'',%L,13)',
       jsonb_set(payload,'{snapshot,queue,0,wordId}','"QZ1- 1"')),'22023');
  perform pg_temp.change('pause',payload,13);
  assert (select count(*)=1 from public.session_checkpoints);
  select jsonb_build_object('id',id) into strict payload from public.user_words where local_word_id='QZ1- 1';
  perform pg_temp.change('pass',payload,14);
  perform pg_temp.change('pass',payload,15);
  perform pg_temp.change('pass',payload,16);
  assert (select count(*)=1 from public.archived_words);
end $$;
\echo PASS: private writes, catalog protection, constraints, idempotency, mastery, history and Story

set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000001","is_anonymous":true}';
do $$ begin
  assert not exists(select from public.profiles);
  assert not exists(select from public.user_words);
end $$;
set local request.jwt.claims = '{"role":"authenticated","sub":"20000000-0000-4000-8000-000000000002","session_id":"f0000000-0000-4000-8000-000000000002"}';
do $$
declare t text; visible bigint;
begin
  foreach t in array array['profiles','user_quizzes','user_words','word_progress','practice_sessions',
     'user_preferences','sync_state','session_checkpoints','archived_words','missed_words'] loop
    execute format('select count(*) from public.%I',t) into visible;
    assert visible=0,t;
  end loop;
  perform pg_temp.change('initialize','{"for_import":true}',0);
  assert not exists (select from public.user_words);
  -- An empty import account can exercise the composite FK independently
  -- of the unique index on already installed catalog memberships.
  perform pg_temp.expect_error(format('select pg_temp.change(''word'',%L,1)',
    jsonb_build_object('id',gen_random_uuid(),'quiz_code','QZ1','local_word_id','QZ1- 1','word','mismatch',
      'user_quiz_id',(select id from public.user_quizzes where quiz_code='QZ1'),
      'book_membership_id',(select id from public.book_quiz_words where quiz_code='QZ2' and position=1))),'23503');
  perform pg_temp.change('profile','{"display_name":"Learner B"}',1);
  perform pg_temp.expect_error('select pg_temp.change(''preferences'',''{"current_quiz_id":"aaaaaaaa-0000-4000-8000-000000000002"}'',2)','23503');
  perform pg_temp.expect_error('select pg_temp.change(''word'',''{"id":"bbbbbbbb-0000-4000-8000-000000000001","user_quiz_id":"aaaaaaaa-0000-4000-8000-000000000002","quiz_code":"QZ87","local_word_id":"QZ87- 1","word":"test"}'',2)','22023');
  perform pg_temp.expect_error('select pg_temp.change(''delete_word'',''{"id":"aaaaaaaa-0000-4000-8000-000000000001"}'',2)','22023');
  perform pg_temp.expect_error('select pg_temp.change(''pass'',''{"id":"aaaaaaaa-0000-4000-8000-000000000001"}'',2)','22023');
  perform pg_temp.expect_error('update public.profiles set display_name=''unauthorized''','42501');
  perform pg_temp.change('clear_stats','{}',2);
  assert (select stats_generation=1 from public.sync_state);
  perform pg_temp.expect_error('select pg_temp.change(''profile'',''{}'',3)','40001');
end $$;
-- Exercise the RPC owner's actual RLS boundary independently of its WHERE clauses.
set local role vocatech_writer;
do $$
declare affected bigint;
begin
  update public.profiles set display_name='forbidden' where id='10000000-0000-4000-8000-000000000001';
  get diagnostics affected = row_count;
  assert affected=0;
  perform pg_temp.expect_error('insert into public.user_quizzes(user_id,quiz_code,quiz_type,revision)
    values (''10000000-0000-4000-8000-000000000001'',''QZ88'',''custom'',1)','42501');
  perform pg_temp.expect_error('update public.user_quizzes set user_id=''10000000-0000-4000-8000-000000000001''
    where quiz_code=''QZ1''','42501');
end $$;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000001","session_id":"f0000000-0000-4000-8000-000000000001"}';
do $$
begin
  assert (select display_name='Learner A' from public.profiles);
  assert (select current_revision=17 and stats_generation=0 from public.sync_state);
  assert (select count(*)=1 from public.missed_words);
  assert (select count(*)=1 from public.practice_sessions where deleted_at is null);
  assert (select count(*)=1 from public.session_checkpoints where deleted_at is null);
  perform pg_temp.change('discard','{"id":"aaaaaaaa-0000-4000-8000-000000000003"}',17);
  perform pg_temp.change('delete_word','{"id":"aaaaaaaa-0000-4000-8000-000000000001"}',18);
  assert not exists(select from public.missed_words);
  assert (select count(*)=1 from public.user_words where deleted_at is not null);
end $$;
\echo PASS: two-account isolation, foreign ownership rejection, soft deletion and reset isolation
do $$
declare
  device uuid:=gen_random_uuid();
  batch uuid:=gen_random_uuid();
  n bigint:=(select current_revision from public.sync_state);
  ops jsonb:=jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'action','pass','word','QZ1- 2','body','{}'::jsonb));
  ack jsonb;
begin
  ack:=public.commit_study(batch,device,n,0,0,ops);
  assert public.commit_study(batch,device,n,0,0,ops)=ack;
  assert (public.study_delta(n,device)->'changes'->'p:QZ1- 2')='[1,0,0]'::jsonb;
  assert (select current_revision=n+1 from public.sync_state);
  perform pg_temp.expect_error(format('select public.commit_study(%L,%L,%s,0,0,%L)',gen_random_uuid(),device,n,ops),'PT409');
  ops:=ops||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'action','pass','word','QZ1- 999','body','{}'::jsonb));
  perform pg_temp.expect_error(format('select public.commit_study(%L,%L,%s,0,0,%L)',batch,device,n,ops),'22023');
  ops:=jsonb_set(ops,'{0,id}',to_jsonb(gen_random_uuid()));
  perform pg_temp.expect_error(format('select public.commit_study(%L,%L,%s,0,0,%L)',gen_random_uuid(),device,n+1,ops),'22023');
  assert (select current_revision=n+1 from public.sync_state);
end $$;
\echo PASS: batch replay, changed request rejection, stale revisions and atomic rollback
set local request.jwt.claims = '{"role":"authenticated","sub":"20000000-0000-4000-8000-000000000002","session_id":"f0000000-0000-4000-8000-000000000002"}';
do $$
declare delta jsonb:=public.study_delta(0,gen_random_uuid());
begin
  assert delta->>'owner'=auth.uid()::text;
  assert not (delta->'changes' ? 'p:QZ1- 2');
  assert not (delta->'changes' ? 'q:QZ87');
  assert (delta->>'stats')::bigint=1;
end $$;
\echo PASS: sync download restricted to active learner
do $$
declare
  d uuid:=gen_random_uuid();
  h text:=repeat('a',64);
  n bigint:=(select current_revision from public.sync_state);
  patch jsonb:='{"s:theme":"sepia"}';
  ack jsonb;
begin
  perform pg_temp.expect_error(format('select public.migrate_local(%L,%L,%s,false,%L)',d,h,n,patch),'22023');
  perform pg_temp.expect_error(format('select public.migrate_local(%L,%L,%s,true,%L)',d,h,n-1,patch),'PT409');
  assert public.migration_view(d,h)->'receipt'='null'::jsonb;
  ack:=public.migrate_local(d,h,n,true,patch);
  assert public.migrate_local(d,h,n,true,patch)=ack;
  assert public.migration_view(d,h)->'receipt'=ack;
  assert (select current_revision=n+1 from public.sync_state);
end $$;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000001","session_id":"f0000000-0000-4000-8000-000000000001"}';
do $$
begin
  assert public.migration_view(gen_random_uuid(),repeat('a',64))->'receipt'='null'::jsonb;
end $$;
\echo PASS: migration consent, stale preview, replay and receipt isolation
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000001","session_id":"f0000000-0000-4000-8000-000000000002"}';
do $$ begin
  assert not vocatech_private.active_session();
  assert not exists(select from public.profiles);
  assert public.study_delta(0,gen_random_uuid()) is null;
  assert public.migration_view(gen_random_uuid(),repeat('a',64))->'records'='{}'::jsonb;
end $$;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000001"}';
do $$ begin
  assert not vocatech_private.active_session();
  assert not exists(select from public.user_words);
end $$;
\echo PASS: missing session and mismatched session owner denied
rollback;
