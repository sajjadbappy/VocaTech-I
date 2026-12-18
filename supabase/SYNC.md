# Cloud study synchronization

## Enable on a device

1. Use a dedicated Supabase development project with [all seven migrations](README.md) and [invitation-only Auth and study-key](AUTH.md). Keep only `public` exposed to PostgREST. Build with `node build.mjs` and serve the complete `dist/` directory on HTTPS or localhost.
2. Export a version 2 JSON backup from every existing workspace first. To transfer guest progress, use the [migration workflow](MIGRATION.md). Confirm the intended user in **Settings → Account**. Choose **Sync now** and confirm cloud storage. Repeat for each device. The app never enrolls guest storage.
3. Wait for **Synced · Server revision …** before depending on another device. Sync runs after saves, on reconnect and focus, and approximately every 30 seconds while the app is open. **Sync now** requests an immediate check. Finish or pause active typing and close editing dialogs to allow reconciliation. No background worker uploads when the app is closed.
4. If a conflict appears, review both versions in Account. Export JSON before choosing a version. When different new words receive the same visible ID, **Keep both** assigns the local addition a new number with confirmation. Deleted cloud IDs cannot be restored by an outdated edit. Save the text separately if it is needed as a new entry.

## Persistence and reconciliation

The encrypted primary record and IndexedDB mirror hold the current workspace, device UUID, revision and generation counters, last confirmed shared changes, deleted IDs, restore epochs and any in-flight request. The original book is a local baseline. JSON exports omit these internal fields. An initial sync uses the standard edition 2 catalog and reconciles changes against it. Do not connect an incomplete `for_import` workspace or a different book edition.

Each local save immediately records new intent. Before transmission the client derives bounded operation batches, gives each batch and operation its own UUID, and persists the request with the local workspace. If more edits arrive during an upload, they remain in the current workspace while the original request stays fixed. `commit_study` locks one account and calls the existing `apply_change` implementation with consecutive revisions in one transaction. Failed operations roll back the whole batch. The database records the request fingerprint and result with the mutations. A replay must match the stored request. A stale revision rejects the batch and triggers another comparison.

Each `study_delta` call returns an owner-scoped, single-statement snapshot of changes since the local cursor including its high-water mark. The browser checks the owner, batch ID, revision advance and generations before advancing its upload checkpoint. It checks for additional changes before reporting success. Network errors and missing acknowledgements leave the request pending. Transient failures retry with exponential backoff and jitter, capped at about two minutes. Refreshing or signing out preserves the request. Sign back into the same account and origin to resume.

- **History:** completed sessions retain their local IDs, timestamps, accuracy and WPM. Different session IDs are additive. The database enforces uniqueness per learner. A statistics reset advances a generation and tombstones older sessions. Missing history in a backup alone does not erase cloud sessions.
- **Vocabulary:** edits use a three-way comparison of the previous checkpoint, current device and server. A competing edit to the same word requires a decision. Visible IDs, quiz memberships and book positions remain separate. Deletions are tombstones. Colliding spellings and incompatible membership changes must be corrected before upload.
- **Mastery:** count new passes from the common checkpoint up to three. A restore advances an epoch, so an old device cannot quietly undo a reset. Misses accumulate independently. Competing clears and additions require review.
- **Preferences:** compare the theme, practice mode, quiz selection, parts-of-speech setting and quiz names separately. Independent changes can merge. Text size stays device-local. Paused practice belongs to its device, while completed sessions appear across devices.

## Recovery and limits

Do not clear site storage to resolve a sync failure. Check connectivity, account, migration versions and storage warnings. Retry after correcting the problem. A rejected record or unresolved conflict can hold up further changes on that device. Use one editing tab per device. Keep backups: storage quotas apply to the encrypted local copy plus its checkpoint, and very large histories or changes can exceed storage or HTTP limits. Receipts and tombstones are retained indefinitely in this phase. The app uses Supabase RLS for server privacy; the browser's local encryption does not end-to-end encrypt database columns.

## Local tests

Use the [Auth test prerequisites](AUTH.md). Run from `VocaTech-I/` with the unconfigured client:

```sh
node build.mjs
bash supabase/tests/local-postgres.sh
npm --prefix tools/auth test
npm --prefix tools/auth test -- --sync
```

The sync suite uses disposable PostgreSQL 17, Supabase GoTrue, PostgREST, local mail capture and separate Chrome contexts for desktop and mobile. The proxy can withhold a response after PostgreSQL has committed. Independent SQL reads check server persistence. No hosted credentials are required.
