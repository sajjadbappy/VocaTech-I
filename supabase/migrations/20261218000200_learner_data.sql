-- All learner keys are scoped by owner. A UUID collision across accounts
-- cannot disclose another account's records or link a child to that account.
create type public.practice_mode as enum
  ('word-sentence','words-only','definitions','sentences-only','recall','story');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision bigint not null check (revision > 0)
);

create table public.user_quizzes (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  quiz_code text not null,
  book_quiz_code text references public.book_quizzes on delete restrict,
  quiz_type text not null check (quiz_type in ('book','custom','other')),
  display_name text check (char_length(display_name) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  revision bigint not null check (revision > 0),
  primary key (user_id, id),
  unique (user_id, quiz_code),
  unique (user_id, id, quiz_code),
  check (case quiz_type
    when 'book' then book_quiz_code is not null and quiz_code = book_quiz_code and deleted_at is null
    when 'other' then book_quiz_code is null and quiz_code = 'OTHER' and deleted_at is null
    when 'custom' then book_quiz_code is null and quiz_code ~ '^QZ[1-9][0-9]{0,15}$'
      and substr(quiz_code,3)::bigint between 87 and 9007199254740991
    else false end)
);
create index user_quizzes_delta on public.user_quizzes (user_id, revision);

create table public.user_words (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  user_quiz_id uuid not null,
  quiz_code text not null,
  book_membership_id uuid,
  local_word_id text not null,
  word text not null check (char_length(btrim(word)) between 1 and 400),
  normalized_word text generated always as (lower(btrim(word))) stored,
  -- NULL inherits the catalog value. Empty text is an explicit learner edit.
  meaning text check (char_length(meaning) <= 20000),
  example text check (char_length(example) <= 20000),
  usage text check (char_length(usage) <= 20000),
  variants text[] not null default '{}',
  parts_of_speech text[] not null default '{}',
  synonyms text[] not null default '{}',
  antonyms text[] not null default '{}',
  notes text check (char_length(notes) <= 50000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  revision bigint not null check (revision > 0),
  primary key (user_id, id),
  foreign key (user_id, user_quiz_id, quiz_code)
    references public.user_quizzes(user_id, id, quiz_code),
  foreign key (book_membership_id, quiz_code)
    references public.book_quiz_words(id, quiz_code),
  check (local_word_id ~ ('^' || quiz_code || '- [1-9][0-9]{0,15}$')
    and split_part(local_word_id,'- ',2)::bigint <= 9007199254740991),
  check (parts_of_speech <@ array['Noun','Pronoun','Adjective','Verb','Adverb','Preposition','Conjunction','Interjection']),
  check (cardinality(variants) <= 100 and cardinality(parts_of_speech) <= 8
    and cardinality(synonyms) <= 200 and cardinality(antonyms) <= 200)
);
create unique index live_word_ids on public.user_words (user_id, local_word_id) where deleted_at is null;
create unique index live_spellings on public.user_words (user_id, user_quiz_id, normalized_word) where deleted_at is null;
create unique index live_memberships on public.user_words (user_id, book_membership_id)
  where deleted_at is null and book_membership_id is not null;
create index user_words_delta on public.user_words (user_id, revision);

create table public.word_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  user_word_id uuid not null,
  mastery_passes smallint not null default 0 check (mastery_passes between 0 and 3),
  status text not null default 'active',
  missed_count integer not null default 0 check (missed_count >= 0),
  archived_at timestamptz,
  last_missed_at timestamptz,
  updated_at timestamptz not null default now(),
  revision bigint not null check (revision > 0),
  primary key (user_id, user_word_id),
  foreign key (user_id, user_word_id) references public.user_words(user_id, id),
  check ((status = 'active' and mastery_passes < 3 and archived_at is null)
      or (status = 'archived' and mastery_passes = 3 and missed_count = 0 and archived_at is not null))
);
create index progress_status on public.word_progress (user_id, status);
create index progress_missed on public.word_progress (user_id) where missed_count > 0;
create index progress_delta on public.word_progress (user_id, revision);

create table public.practice_sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  legacy_session_id text check (char_length(legacy_session_id) between 1 and 200),
  user_quiz_id uuid,
  quiz_code text not null,
  mode public.practice_mode not null,
  words_typed integer not null check (words_typed >= 0),
  chars_typed integer not null check (chars_typed >= 0),
  correct_chars integer not null check (correct_chars between 0 and chars_typed),
  accuracy numeric(5,2) not null check (accuracy between 0 and 100),
  wpm integer not null check (wpm >= 0),
  duration_ms bigint not null check (duration_ms >= 0),
  completed_at timestamptz not null check (isfinite(completed_at)),
  local_date date not null check (isfinite(local_date)),
  local_time time not null,
  timezone text check (char_length(timezone) between 1 and 100),
  device_id uuid,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  revision bigint not null check (revision > 0),
  primary key (user_id, id),
  unique (user_id, legacy_session_id),
  foreign key (user_id, user_quiz_id, quiz_code) references public.user_quizzes(user_id,id,quiz_code),
  check ((user_quiz_id is null) = (quiz_code in ('MISSED','MASTERED','MISTAKES'))),
  check (mode <> 'story' or quiz_code ~ '^QZ([1-9]|[1-7][0-9]|8[0-6])$')
);
create index sessions_recent on public.practice_sessions (user_id, completed_at desc);
create index sessions_calendar on public.practice_sessions (user_id, local_date);
create index sessions_delta on public.practice_sessions (user_id, revision);

create table public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  current_quiz_id uuid,
  default_mode public.practice_mode not null default 'word-sentence',
  theme text not null default 'system' check (theme in ('system','light','dark','sepia')),
  show_parts_of_speech boolean not null default true,
  book_edition integer not null default 2 check (book_edition in (1,2)),
  qz1_sentences_edition integer not null default 1 check (qz1_sentences_edition = 1),
  updated_at timestamptz not null default now(),
  revision bigint not null check (revision > 0),
  foreign key (user_id, current_quiz_id) references public.user_quizzes(user_id,id)
);

create table public.sync_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  current_revision bigint not null default 0 check (current_revision >= 0),
  minimum_available_revision bigint not null default 0 check (minimum_available_revision between 0 and current_revision),
  stats_generation bigint not null default 0 check (stats_generation >= 0),
  data_generation bigint not null default 0 check (data_generation >= 0),
  migration_completed_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.sync_operations (
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  device_id uuid not null,
  operation_type text not null check (operation_type in
    ('initialize','profile','preferences','quiz','word','delete_word','pass','restore',
     'miss','clean','session','pause','discard','clear_stats')),
  request_hash bytea not null check (octet_length(request_hash) = 32),
  applied_revision bigint not null check (applied_revision > 0),
  result jsonb not null check (jsonb_typeof(result) = 'object'),
  created_at timestamptz not null default now(),
  primary key (user_id, operation_id)
);
create index receipts_created on public.sync_operations (created_at);

create table public.session_checkpoints (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null,
  session_id uuid not null,
  quiz_code text not null,
  mode public.practice_mode not null,
  snapshot jsonb not null,
  content_version integer not null check (content_version > 0),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  revision bigint not null check (revision > 0),
  primary key (user_id, device_id),
  unique (user_id, session_id),
  check (jsonb_typeof(snapshot) = 'object' and octet_length(snapshot::text) <= 524288),
  check (deleted_at is not null or (
    snapshot ?& array['queue','index','mode','quizId']
    and snapshot->>'mode' is not distinct from mode::text
    and snapshot->>'quizId' is not distinct from quiz_code
    and jsonb_typeof(snapshot->'queue') = 'array'
    and jsonb_typeof(snapshot->'index') = 'number'
    and (snapshot->>'index')::integer between 0 and jsonb_array_length(snapshot->'queue') - 1
  ))
);
create index checkpoints_delta on public.session_checkpoints (user_id, revision);

-- Explicitly remove Supabase's possible default API grants before granting
-- read-only access. No direct client DML, including TRUNCATE, on any table.
alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
create policy own_profile on public.profiles for select to authenticated using (
  id = (select auth.uid()) and not coalesce((select auth.jwt()->>'is_anonymous')::boolean,false)
);

do $policies$
declare t text;
begin
  foreach t in array array['user_quizzes','user_words','word_progress','practice_sessions',
                           'user_preferences','sync_state','session_checkpoints','sync_operations']
  loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    if t <> 'sync_operations' then
      execute format('grant select on public.%I to authenticated',t);
      execute format('create policy owner_read on public.%I for select to authenticated
                      using (user_id = (select auth.uid())
                        and not coalesce((select auth.jwt()->>''is_anonymous'')::boolean,false))',t);
    end if;
  end loop;
end
$policies$;

create view public.archived_words with (security_invoker = true) as
select w.*, p.mastery_passes, p.archived_at, p.revision as progress_revision,
       q.display_name, b.position, coalesce(w.meaning,d.meaning) as effective_meaning,
       coalesce(w.example,d.example) as effective_example, coalesce(w.usage,d.usage) as effective_usage
from public.user_words w
join public.user_quizzes q on (q.user_id,q.id)=(w.user_id,w.user_quiz_id)
join public.word_progress p on (p.user_id,p.user_word_id)=(w.user_id,w.id)
left join public.book_quiz_words b on b.id=w.book_membership_id
left join public.book_words d on d.id=b.book_word_id
where w.deleted_at is null and q.deleted_at is null and p.status='archived';

create view public.missed_words with (security_invoker = true) as
select w.*, p.missed_count, p.last_missed_at, p.revision as progress_revision
from public.user_words w
join public.word_progress p on (p.user_id,p.user_word_id)=(w.user_id,w.id)
join public.user_quizzes q on (q.user_id,q.id)=(w.user_id,w.user_quiz_id)
where w.deleted_at is null and q.deleted_at is null and p.status='active' and p.missed_count>0;
revoke all on public.archived_words, public.missed_words from public, anon, authenticated;
grant select on public.archived_words, public.missed_words to authenticated;
