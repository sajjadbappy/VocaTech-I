-- A valid signature alone outlives an online sign-out. Check the caller's
-- session at statement time, in addition to every existing ownership policy.
-- The migration owner needs SELECT on the referenced managed Auth columns.
-- No API or writer role receives access to the underlying Auth tables.
create function vocatech_private.active_session() returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from auth.sessions s join auth.users u on u.id=s.user_id
    where s.id=(auth.jwt()->>'session_id')::uuid
      and s.user_id=auth.uid() and auth.jwt()->>'role'='authenticated'
      and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
      and (s.not_after is null or s.not_after>statement_timestamp())
      and u.email_confirmed_at is not null and u.deleted_at is null
      and not coalesce(u.is_anonymous,false)
      and (u.banned_until is null or u.banned_until<=statement_timestamp())
  )
$$;
revoke all on function vocatech_private.active_session() from public,anon,authenticated;
grant execute on function vocatech_private.active_session() to authenticated,vocatech_writer;
do $$
declare t text;
begin
  foreach t in array array['profiles','user_quizzes','user_words','word_progress',
    'practice_sessions','user_preferences','sync_state','session_checkpoints',
    'sync_operations','study_receipts','migration_receipts']
  loop
    execute format('create policy require_live_session on public.%I as restrictive
      for all to authenticated,vocatech_writer
      using ((select vocatech_private.active_session()))
      with check ((select vocatech_private.active_session()))',t);
  end loop;
end $$;
