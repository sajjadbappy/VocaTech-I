-- Only confirmed, active sessions can read shared entries directly.
do $$
declare t text;
begin
  foreach t in array array['book_quizzes','book_words','book_quiz_words'] loop
    execute format('create policy catalog_session on public.%I for select to authenticated
                    using ((select vocatech_private.active_session()))', t);
  end loop;
end $$;
grant select on public.book_quizzes, public.book_words, public.book_quiz_words to authenticated;
