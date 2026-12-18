-- Public catalog. Editor access is reserved for trusted migrations.
create table public.book_quizzes (
  quiz_code text primary key,
  quiz_number smallint not null unique check (quiz_number between 1 and 86),
  title text not null check (btrim(title) <> ''),
  story_title text not null check (btrim(story_title) <> ''),
  story_markdown text not null check (btrim(story_markdown) <> ''),
  story_text text not null check (btrim(story_text) <> ''),
  usage_notes jsonb not null default '[]' check (jsonb_typeof(usage_notes) = 'array'),
  content_version integer not null check (content_version > 0),
  updated_at timestamptz not null default now(),
  check (quiz_code = 'QZ' || quiz_number)
);

create table public.book_words (
  id uuid primary key,
  headword text not null check (btrim(headword) <> ''),
  normalized_word text generated always as (lower(btrim(headword))) stored unique,
  meaning text not null,
  example text,
  usage text,
  parts_of_speech text[] not null default '{}',
  synonyms text[] not null default '{}',
  antonyms text[] not null default '{}',
  dictionary_metadata jsonb not null default '{}' check (jsonb_typeof(dictionary_metadata) = 'object'),
  content_version integer not null check (content_version > 0),
  updated_at timestamptz not null default now()
);

create table public.book_quiz_words (
  id uuid primary key,
  quiz_code text not null references public.book_quizzes on delete restrict,
  book_word_id uuid not null references public.book_words on delete restrict,
  position smallint not null check (position > 0),
  typing_sentence text not null check (btrim(typing_sentence) <> ''),
  cambridge_url text not null check (cambridge_url ~ '^https://dictionary[.]cambridge[.]org/[^[:space:]]+$'),
  oxford_url text not null check (oxford_url ~ '^https://www[.]oxfordlearnersdictionaries[.]com/[^[:space:]]+$'),
  wiktionary_url text not null check (wiktionary_url ~ '^https://en[.]wiktionary[.]org/[^[:space:]]+$'),
  content_version integer not null check (content_version > 0),
  updated_at timestamptz not null default now(),
  unique (quiz_code, position),
  unique (quiz_code, book_word_id),
  unique (id, quiz_code)
);
create index book_memberships_by_word on public.book_quiz_words (book_word_id);

alter table public.book_quizzes enable row level security;
alter table public.book_words enable row level security;
alter table public.book_quiz_words enable row level security;
revoke all on public.book_quizzes, public.book_words, public.book_quiz_words
  from public, anon, authenticated;
grant select on public.book_quizzes, public.book_words, public.book_quiz_words
  to anon, authenticated;
create policy library_read on public.book_quizzes for select to anon, authenticated using (true);
create policy library_read on public.book_words for select to anon, authenticated using (true);
create policy library_read on public.book_quiz_words for select to anon, authenticated using (true);
