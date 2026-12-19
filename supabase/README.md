# VocaTech I — Cloud database

The browser saves study data locally. Invited learners can enable [synchronization](SYNC.md) or [transfer existing study data](MIGRATION.md) to PostgreSQL. See [Auth configuration](AUTH.md) for invitations, sign-in and account deletion. No hosted project reference, API key or database password is required to run the isolated tests.

**Private staging only.** Disable public registration and anonymous Auth before applying migrations. The HTML includes the full catalog, so protect the site and all preview URLs separately. The [redistribution hold](../CONTENT-PROVENANCE.md) remains in effect.

## Files and order

Apply all nine migrations once, in filename order, through the Supabase CLI. Each migration should run as a transaction.

| Migration | Contents |
| --- | --- |
| `20261218000100_library.sql` | Three shared tables, membership keys, checks and public read policies |
| `20261218000200_learner_data.sql` | Practice mode enum, nine private tables, indexes, owner policies, archive and missed-word views |
| `20261218000300_account_operations.sql` | Restricted writer role, owner policies for RPC writes, private implementation and public invoker function |
| `20261218000350_private_catalog.sql` | Remove browser access and verify denial before seeding |
| `20261218000400_catalog_v1.sql` | Initial shared educational records, with no learner records |
| `20261218000500_study_sync.sql` | Transactional sync batches, restricted receipts, restore epochs and incremental reads. See [sync guide](SYNC.md). |
| `20261218000600_local_migration.sql` | Account-scoped preview, transactional migration and verification receipts. See [migration guide](MIGRATION.md). |
| `20261218000700_session_boundary.sql` | Require a live, matching Auth session for all private reads and writes, including RPCs. See [security report](../SECURITY.md). |
| `20261218000750_catalog_sessions.sql` | Allow catalog reads only with a confirmed, active session |

The owner of migration 00700 must be able to read the referenced `auth.sessions` and `auth.users` columns. The private no-argument helper returns only a boolean for the current JWT. It has an empty search path. Never expose `vocatech_private` or grant managed Auth table access to API or writer roles. Test the hosted Auth schema and claims on a disposable development account before release.

Target: **PostgreSQL 17**, Supabase Auth (`auth.users`, `auth.uid()`, `auth.jwt()`), API roles `anon` and `authenticated`. Use a new, dedicated project. These migrations assume the object names, including the cluster role `vocatech_writer`, are unused. The migration administrator needs schema creation, role creation/membership, references to `auth.users(id)` and access to the standard Auth identity helpers. Hosted PostgreSQL restricts grants on the managed `auth` schema. The writer and the authenticated sync reader use `vocatech_private.writer_uid()` to obtain only the current non-anonymous user ID. The live-session policies still apply. Never grant the writer Auth schema usage, superuser, `BYPASSRLS` or table ownership.

### Local configuration

`config.toml` sets the local CLI project name, PostgreSQL major version, database port 54322, API port 54321, a 1,000-row API limit, and the local Auth site URL for the existing `serve.ps1` address. Only `public` is exposed via the Data API. Keep `vocatech_private` unexposed. The seed is a migration, so the CLI seed step is off. Anonymous Auth sign-ins and public signups are off. Guests use the bundled book locally. Configure invitation-only email authentication as described in [AUTH.md](AUTH.md).

These local settings **do not configure a hosted project**. Database tests need no frontend environment variables. Keep `.env` files, Supabase CLI state, personal JSON exports and database credentials outside version control and both output directories. The [browser configuration](../README.md#supabase-setup) needs only the project URL and publishable key. Never put a database password, secret key, service-role key, CLI access token or SMTP credential in a frontend build or chat.

## Run the database tests

From `VocaTech-I/`, with Bash, Node 18+ and Podman:

```sh
node tests/test_book.cjs
bash supabase/tests/local-postgres.sh
```

For Docker, use `CONTAINER_ENGINE=docker bash supabase/tests/local-postgres.sh`. The container engine may need to pull the official `postgres:17-alpine` image. The harness initializes an ephemeral PostgreSQL cluster **inside a new container** with networking disabled, a Unix socket, no host volumes, no published ports and no external connection string. It supplies two API roles, a minimal `auth.users` table, and test implementations of the identity helpers. It models permissive API default grants and runs migrations under a non-superuser role. It then runs `tests/permissions.sql` as role-switched clients. Any SQL error or failed assertion terminates the run with a nonzero status.

The SQL suite uses synthetic UUIDs and a transaction ending in `ROLLBACK`. It checks RLS flags, privileges, public catalog counts and story text, missing identity, anonymous Auth, private edits, stale requests, idempotent retries, word and quiz ownership, invalid memberships, duplicate spellings, preferences, mastery and restoration, session constraints, Story checkpoints, views, statistics reset isolation and tombstones. It also exercises RLS as the restricted RPC writer independently of the function's filters.

**Local verification, 2026-12-18:** all seven migrations and all assertion groups passed on PostgreSQL 17 in Podman. The database-only suite uses simulated JWT claims. For separate browser, GoTrue and PostgREST checks see [security tests](../SECURITY.md), [sync tests](SYNC.md#local-tests) and [migration tests](MIGRATION.md).

### Optional Supabase-stack verification

Use a fresh, disposable local Supabase installation with a supported CLI and Docker runtime. Do not point the SQL fixtures at a live project. From the project root:

```sh
supabase start
supabase migration list --local
```

On a fresh local stack, startup applies the migrations. If any remain pending, review them before running `supabase migration up --local`. Run the following against the **local** stack using the local database password at the prompt, with `psql` installed:

```sh
psql -X -W -h 127.0.0.1 -p 54322 -U postgres -d postgres -v ON_ERROR_STOP=1 -f supabase/tests/permissions.sql
```

The SQL suite uses psql commands and PL/pgSQL assertions, not pgTAP. It needs a local administrator able to set test roles and create temporary fixtures in `auth.users`. Never expose that connection to a browser. Do not run the mock bootstrap against Supabase. No database reset, destructive migration or production fixture insertion is needed.

## Hosted development setup — account owner action required

1. Create an **empty private staging project**, select PostgreSQL 17 where offered, and retain the generated database password privately.
2. In Auth settings, configure your actual approved development site URL and exact callback URLs. Disable public signup and anonymous sign-ins. Enable email/password and email confirmation, set the password policy and follow the [invitation and SMTP instructions](AUTH.md#configure-a-private-development-project). Do not enable arbitrary preview redirects.
3. In API settings expose `public` only for this app, with RLS enabled. Keep the private schema out of the exposed list. Verify that the project has the standard Supabase roles and identity helpers. Use different projects for development and production.
4. With a current Supabase CLI, run the following from `VocaTech-I/`. Replace the placeholder locally. Use interactive prompts; do not paste secrets into commands or source files.

   ```sh
   supabase login
   supabase link --project-ref REPLACE_WITH_DEVELOPMENT_PROJECT_REF
   supabase migration list --linked
   supabase db push --linked --dry-run
   ```

5. Confirm the linked project and nine pending versions on an empty project. Stop on any unexpected history, naming conflict or permission error. After approval, apply with `supabase db push --linked`, then check `supabase migration list --linked` again.
6. Use two confirmed test accounts and their separate sessions. Verify denial of anonymous catalog reads, authenticated initialization per account and cross-account filtering through the Data API. Confirm that client credentials cannot write tables directly or read operation receipts. A dashboard administrator session bypasses ordinary client permissions and cannot establish user isolation.
7. Before any future production release, take a database backup, retain the Phase 2 Git bundle and separately export the original learner JSON from its original browser profile. Review migration history and run the same acceptance checks in staging. If a migration fails, stop, inspect its transaction and recorded version, and prepare a reviewed forward correction. Do not edit applied versions, clear the schema, disable RLS or reset a database containing learner data.

## Access model

| Object | Guest (`anon`) | Registered user (`authenticated`) |
| --- | --- | --- |
| `book_quizzes`, `book_words`, `book_quiz_words` | None | Read with a confirmed, active session |
| `profiles`, `user_quizzes`, `user_words`, `word_progress`, `practice_sessions`, `user_preferences`, `session_checkpoints`, `sync_state` | None | Own rows only, including sync tombstones |
| `archived_words`, `missed_words` | None | Own live records via security-invoker views |
| `sync_operations`, `study_receipts`, `migration_receipts` | None | No direct access |
| `public.migration_view`, `public.migrate_local` | None | Preview and migrate own study data |
| `public.apply_change`, `public.commit_study`, `public.study_delta` | None | Authenticated operations on own data |

All private rows reference a real Auth account. Shared data has no client write grants. The ordinary client roles have no direct table mutation privileges. The public RPC is an invoker wrapper; its private implementation runs under the non-login, non-bypass `vocatech_writer` role with a fixed empty search path. That role owns no tables and has no delete or truncate grants. RLS checks both existing and proposed ownership against `auth.uid()`. Composite account-scoped keys also prevent references to another learner's quiz or vocabulary. Auth user deletion cascades through that account's data; account deletion is outside this API.

Account initialization is explicit, with no trigger on the managed Auth schema. After sync consent, the study client calls `initialize` when no `sync_state` exists. `for_import` is reserved for a separate legacy migration workflow. The API rejects missing identities and anonymous Auth identities. An authenticated user can report progress for their own account. The database enforces state transitions; it does not verify that a person physically typed the passage.

## RPC contract for the browser

`public.apply_change` takes named arguments `p_operation_id` (UUID), `p_device_id` (UUID), `p_action` (text), `p_payload` (JSON object), `p_base_revision`, `p_data_generation`, `p_stats_generation` (bigints). No owner argument is accepted. The UUIDs identify an operation and a device; they are not authentication credentials. Provide zero for all three counters on first initialization.

Each successful call commits one operation, a receipt and one account revision in the same transaction. The result contains `revision`, `data_generation` and `stats_generation`. Reuse the same operation UUID and identical inputs only for a transport retry. A duplicate returns its original acknowledgement, which can be older than the current server revision. Reusing an ID with changed input fails. An outdated account revision or generation raises SQLSTATE `40001`: retrieve current records, reconcile pending changes, and submit an updated operation. Do not blindly replay an old update against a newer base.

| Action | Payload and behavior |
| --- | --- |
| `initialize` | `{}` creates a profile, preferences, 86 book quizzes, `OTHER` and 899 word identities. `migrate_local` uses `{"for_import":true}` inside its transaction to supply the original word identities. Use only once. |
| `profile` | Patch `display_name` and/or IANA `timezone`. |
| `preferences` | Patch `current_quiz_id`, `default_mode`, `theme`, `show_parts_of_speech`. |
| `quiz` | `id`, `quiz_code`, `display_name`; create a custom quiz starting at QZ87 or rename an existing quiz. IDs and codes are immutable. |
| `word` | Full editable record: `id`, `user_quiz_id`, `quiz_code`, `local_word_id`, `word`, optional `book_membership_id`, `meaning`, `example`, `usage`, `notes`, `variants`, `parts_of_speech`, `synonyms`, `antonyms`. Omitted lists become empty. Send the membership on subsequent edits. |
| `delete_word` | `id` of a live personal word. Marks it deleted. Filter tombstones from normal lists. |
| `pass`, `restore`, `miss`, `clean` | `id` of the learner word UUID. Third pass archives and clears misses. Restore resets to zero. Missing progress means active with zero passes. |
| `session` | `id` plus history columns in snake case: `quiz_code`, `user_quiz_id` (omit for `MISSED`, `MASTERED`, `MISTAKES`), `mode`, `words_typed`, `chars_typed`, `correct_chars`, `accuracy`, `wpm`, `duration_ms`, `completed_at` with offset, `local_date`, `local_time`, optional `timezone`, `legacy_session_id`. Completion closes a matching checkpoint. |
| `pause` | `id` is the session UUID. Supply `quiz_code`, `mode`, `content_version` and `snapshot` in the existing browser format with `quizId`, `mode`, `queue`, zero-based `index`. Story requires one `STORY` entry. One live checkpoint per device. Validate full browser snapshots with the existing core before resuming. |
| `discard` | `id` of the calling device's session. Clears its snapshot and marks it deleted. |
| `clear_stats` | `{}` only after user confirmation. Marks history and checkpoints deleted, clears missed counts and advances the stats generation. Mastery and vocabulary remain. This is logical deletion, not a permanent purge. |

`study_delta(p_since, p_device)` reads changes and their revision in a single SQL snapshot. `commit_study(p_batch, p_device, p_revision, p_generation, p_stats, p_ops)` returns the batch ID, owner UUID and new counters. Expect HTTP 409 (`PT409`) for stale batch preconditions; download again before replanning. The single-operation RPC retains its original `40001` error. Keep receipts and tombstones until a compaction and rebootstrap procedure exists. Bulk legacy migration, hard purging and whole-account replacement remain separate concerns.

## Content and local data mapping

- `node supabase/catalog.mjs` checks the generated v1 SQL against `src/book.js` and the Quick Quiz 1 starter fields in `src/core.js`. `--create` only writes a missing initial file and refuses to overwrite it. Future editions need new migrations preserving UUIDs. The 86 stories, 893 shared headwords, 899 quiz memberships, 26 usage notes and 2,697 lookup links are separate from learner data.
- Built-in `bookNumber` maps to `book_quiz_words.position` within the original quiz. The immutable local `QZ1- 1`-style ID maps to `user_words.local_word_id` independently. Keep both the account-scoped UUID and the original local ID. Match by book membership, not global spelling. Resolve the shared meaning/example/usage only when the override is SQL NULL; empty text is an intentional edit.
- `vocatech_data_v2.quizzes` maps to `user_quizzes` and `user_words`; mastery, archive and `missed` map to `word_progress`. `history` maps to `practice_sessions`; `pausedSession` to a device checkpoint; `settings` to preferences and quiz names. `vocatech_restore_v2` and `vocatech_ui_v1` remain local.
- Browser data stays in its original origin/profile. Use the [reviewed migration workflow](MIGRATION.md) for history, original IDs, deleted book entries and progress. Do not initialize a full default vocabulary over an existing learner backup.
