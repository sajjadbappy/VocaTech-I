-- Fresh private staging: close the Data API before 004 inserts any content.
-- The non-login writer retains its separate policies for study RPCs.
revoke all on public.book_quizzes, public.book_words, public.book_quiz_words
  from public, anon, authenticated;
drop policy library_read on public.book_quizzes;
drop policy library_read on public.book_words;
drop policy library_read on public.book_quiz_words;

do $$
declare t text;
begin
  foreach t in array array['book_quizzes','book_words','book_quiz_words'] loop
    if has_table_privilege('anon','public.'||t,'SELECT')
       or has_table_privilege('authenticated','public.'||t,'SELECT') then
      raise exception 'Unexpected client privileges on % before seed', t;
    end if;
  end loop;
end $$;
