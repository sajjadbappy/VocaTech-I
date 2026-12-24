# VocaTech I — Phase 0, 24 December 2026

## Inventory before edits

Outer checkout: `cloud-migration` at `de5f9e972e182a6b41da17a5018bfc55534f7da5`,
tracking `origin/cloud-migration`. No staged or modified tracked files. The only
untracked entry was `VocaTech-I/`. No submodules or reparse points. Work branch:
`simplify-local-first`, created locally after backup.

The following covers all 79 tracked paths. **REMOVE-LATER** requires a tested
replacement or proof that nothing still consumes the file.

| Class | Files | Role / dependency |
|---|---|---|
| KEEP | `src/book.js`, `Vocabulary-Index.md`, `CONTENT-PROVENANCE.md` | Book, index, sources and rights review. Public release on hold. |
| KEEP | `src/icon.svg`, `src/icons/icon-{180,192,512}.png` | Manifest and home-screen assets. |
| MODIFY | `src/core.js` | Preserve learning, import and DOCX logic; see validation failure below. Includes original QZ1 starter content. |
| MODIFY | `src/index.html`, `src/app.js`, `src/style.css` | Guest startup, storage, navigation and account controls. Settings already contains manual entry. Vocabulary already has cross-quiz search. |
| MODIFY | `src/sw.js`, `src/manifest.webmanifest` | Worker currently requires the auth SDK. Verify update and offline navigation before retention. |
| REMOVE-LATER | `src/auth-config.js`, `src/auth-sdk.js`, `src/auth.js`, `src/offline.js`, `src/sync.js`, `src/migration.js` | Configuration, bundled SDK, auth, account-only IndexedDB mirror, RPC sync and cloud migration. Guest offline shell is separate. |
| REMOVE-LATER | `dist/VocaTech I.html`, `dist/auth-sdk.js`, `dist/sw.js`, `dist/manifest.webmanifest`, `dist/icon.svg`, `dist/icons/*.png` | All eight generated: HTML matched a fresh Node build after LF normalization; all seven assets matched source byte for byte. Preserve the old launch path for users during transition. |
| MODIFY | `build.mjs`, `tools/pages/build.mjs`, `.gitignore` | Assembly, output allowlist, CSP, cache version and private build gate. Retain backup and secret exclusions. |
| KEEP | `wrangler.jsonc` | Existing Pages name and `pages-dist` output; no remote changes. |
| INVESTIGATE | `build.ps1`, `serve.ps1` | Duplicate standalone assembler and loopback server. Preserve localhost origin and Windows workflow. |
| MODIFY | `README.md`, `DEPLOYMENT.md` | Replace cloud setup with local workflow and publication safeguards. |
| INVESTIGATE | `SECURITY.md`, `LAUNCH-READINESS.md`, `PHASE-2-BASELINE.md` | Preserve recovery, historical and release guidance before consolidation. |
| KEEP | `tests/test_book.cjs`, `tests/test_core.js`, `tests/reader_e2e.js` | Content, behavior and current reader coverage. |
| MODIFY | `tests/run_tests.ps1`, `tests/check_browser_e2e.ps1`, `tests/check_ids.ps1` | Runner assumes standalone output, SDK and old README; ID and browser checks remain useful. |
| INVESTIGATE | `tests/browser_e2e.js`, `tests/check_word.ps1`, `tests/polyfills.js` | Older selectors; optional Word COM test; JScript dependencies. Current browser runner injects `reader_e2e.js`. |
| INVESTIGATE | `tools/auth/features-test.mjs`, `tools/auth/pages-test.mjs` | Contain reusable guest, mobile, HTTPS and worker tests despite directory name. |
| REMOVE-LATER | `tools/auth/{bundle,test,security-test,sync-test,migration-test}.mjs`, `tools/auth/package{,-lock}.json` | Auth bundler, disposable backend tests and dependencies; extract useful browser checks first. |
| INVESTIGATE | `supabase/catalog.mjs`, `supabase/migrations/20261218000400_catalog_v1.sql` | Generated catalog also contains book associations and stable database IDs. Retain historical originals. |
| REMOVE-LATER | Remaining eight `supabase/migrations/*.sql`, `supabase/config.toml`, `supabase/functions/{delete-account,study-key}/{handler.mjs,index.ts}`, `supabase/templates/*.html`, `supabase/tests/{local-postgres.sh,permissions.sql}`, `supabase/{README,AUTH,SYNC,MIGRATION}.md` | Database schema, access controls, session boundaries, receipts, functions, emails, tests and setup. No hosted operations. |
| INVESTIGATE | Untracked `VocaTech-I/` | Independent clean Git checkout on the same commit, all 79 tracked files byte-identical. Keep intact and outside staging/builds. |

Backup: user-local `VocaTech-Backups/pre-simplify-20261224-153125` outside Git.
Both working trees and both `.git` directories copied, 215 relative paths and
SHA-256 digests matched, both copied repositories passed `git fsck --full`.
This is a repository snapshot. It does not include browser profiles or remote databases.

## Storage and transfer boundaries

- `vocatech_data_v2`: plaintext guest state (`version`, `quizzes`, `settings`,
  `history`, `missed`, `pausedSession`). `QZ1`–`QZ86`, additional numbered quizzes
  and `OTHER` contain ordered word objects. Preserve `id` separately from
  `bookNumber`, spelling, meanings, examples, usage, variants, parts of speech,
  synonyms, antonyms, notes, passes and active/archived status. Keep edition
  markers, category names, selected quiz, mode, theme and part-of-speech preference.
  History stores session IDs, time, quiz, mode, totals, accuracy, WPM and duration.
  Misses refer to active word IDs or older quiz/spelling keys. Pause records include
  queue, cursor, labels, mode, timing, counts, partial input, mistakes, flags
  and the `STORY` sentinel. Each live input can checkpoint the session.
- `vocatech_restore_v2`: one previous JSON backup or unreadable original.
  A confirmed replacement rotates this slot. Save independent exports first.
  `vocatech_before_upgrade_v2` holds only the first pre-upgrade original.
  `vocatech_ui_v1` stores device-local text scale outside the backup.
- Export: `app: "VocaTech I"`, `format: "vocatech-backup"`, `version: 2`,
  `exportedAt`, `data`. Also reads the `VocaTech` wrapper, raw v2, legacy
  quiz/vocabulary maps and grouped arrays, flat arrays/words/items/entries
  and recycle aliases (`recycleBin`, `recycle_bin`, `trash`, `deleted`,
  `deletedWords`, `bin`). Legacy unassigned words use `OTHER`; recycle entries
  recover as active. Legacy input without QZ1 can inherit the current QZ1.
  Import validates, asks for confirmation, saves a restore point and attempts
  rollback on write failure. A replacement is not a general merge.
- Leave `vocatech_auth_v1:<host>` and its SDK session/verifier, probe and
  temporary verification keys alone. Leave `vocatech_account_v1:<owner>`,
  owner-suffixed restore/UI keys, `vocatech_migration_original_v1:<owner>:<hash>`
  and `vocatech_migration_device_v1:<owner>` alone. The old app can have older
  plaintext records or `vt1:` XChaCha20-Poly1305 ciphertext bound to the slot
  name. Account snapshots can reference edition 2 positions and omit unchanged
  quizzes. They also carry revisions, device IDs, generations, tombstones,
  pending changes and sync checkpoints. They are not guest backups.
- IndexedDB `vocatech-offline` v1, store `pending`, mirrors encrypted snapshots
  by owner with change/confirmation IDs. Cache Storage `vocatech-i-shell-v*`
  contains application assets. Never clear site data to refresh this app.
- Server data includes book membership, profiles, custom quizzes and words,
  progress, sessions, preferences, checkpoints, sync operations and receipts.
  The repository cannot establish which users have live or unsynced records.

**Before retiring access:** keep the old app, original browser profile, origin,
account and key service available. Do not sign out or clear storage first.
Use the old app with the matching authenticated session and study key. If a
key must be reissued, the original account and matching server key material
are required. Ciphertext alone cannot be recovered. Export each device's
workspace separately via **Settings → Data Management → Export JSON backup**.
Save guest exports separately. Preserve unsynced copies before resolving any
conflicts. Verify the exports with an isolated profile, including IDs, counts,
archive, history and pause. Only then select the intended file in **Import
backup**, review its summary and explicitly confirm replacement. Keep the
original exports private; exported JSON is plaintext. No automatic conversion.

## Baseline checks (unmodified application)

Windows, temporary Node 24.24.0 and Playwright Core 1.66.1, disposable copies
and fresh browser profiles with synthetic state. No hosted services contacted.

| Check | Result |
|---|---|
| `tests/run_tests.ps1` | 729 core assertions and 74 build/DOCX/README checks passed; UI ID check passed (198 static IDs, 135 references, no duplicates). |
| `tests/check_browser_e2e.ps1` | Chrome 17/17, Edge 17/17 on loopback HTTP. Reader, story, retry, pause, manual entry, editing and bulk paste. |
| `node tests/test_book.cjs` and independent ID comparison | Pass: 86 quizzes, 899 positions, 893 distinct headwords, 86 stories, 899 typing rows, 2,697 links. All fresh IDs and positions matched. All installed quiz records survived JSON round trip. |
| `node build.mjs --pages` with account settings absent | Built locally. The current guest build still ships cloud code and caches the SDK. |
| Additional Chrome checks on built HTML (`file:`) | All six QZ86 modes completed and recorded at 1440 and 390 px. Malformed JSON protected, storage blocked warning, theme and partial story survived reload, resume worked. JSON download, invalid file rejection, cancellation, confirmed replacement, restore and legacy list/trash import passed. |
| Supplemental core checks | Custom quiz, name, mastery, misses and pause survived. Invalid history container, paused container, theme, missed count and mastery rejected. Supplemental Node adapter initially misread XML as hex; corrected in memory, 729 passed. |
| `node supabase/catalog.mjs` | Failed exact text comparison on Windows CRLF. Retest using committed LF blobs passed 86/893/899; all four inputs matched after LF normalization. SQL unchanged. |
| Invalid edition startup | **Critical failure** described below. |

Not verified: live accounts or remote data, Word COM, actual phones, production
HTTPS/Access settings, final worker upgrades or deployment. Public distribution
remains blocked by the content review, including preview URLs.

SHA-256 (UTF-8, LF):

```
f37eb90ef863e71f7149bae7d83ed303fdb643b074c50979cc3f1f1a67b2a4c6  src/book.js
fab5714b07e3e8a885fb3f77eae511b2a2626f5b38784c90082cd4d9ae254a62  src/core.js
725513a89e23e98145d55e82ec8fef4d099e0446cfe5aa4b3af3a5f3a80cdca4  Vocabulary-Index.md
189d1b8af74565059b0481ebfd9fa1853cc0ad935fac3369f7170f067b706d56  CONTENT-PROVENANCE.md
4bf37089491a3d69ba36f047940f12a1f53e00f2f020bc3ffb17dc7a2d5fb323  JSON.stringify(ordered [quizId,id,bookNumber,word] rows)
```

### Critical reproduction

In an isolated Chrome profile, start a fresh guest library, remove the last
QZ86 entry from the synthetic state and reload. Edition 2 preserved all three
remaining entries and the exact storage string. With only `settings.bookEdition`
changed to `99`, startup silently changed the edition to 2, restored the fourth
entry and rewrote the primary key. The empty pre-upgrade slot received the
original this time; an occupied slot would not protect a second original.

`checkBackupRecords` accepts the unknown edition. `normalizeState` drops it,
`installBook` treats the result as uninstalled and `initApp` saves it.
Other malformed inputs accepted in core probes included a non-string category
name, invalid book position, unknown history mode and dangling pause reference.
Distinguish legitimate stale queue cleanup from corrupt records. Protect the
raw record and reject unsupported markers before any backfill or write.

**Follow-up, loopback HTTP:** with both recovery slots already populated,
the original app reproduced the overwrite and neither slot captured the
affected record. A validation guard tested only in memory rejected explicit
edition 99, showed the warning and left all three keys untouched. Edition 2
was unchanged; edition 1 upgraded and retained the deletion. A missing marker
still triggered the older book installation path. Absence can be legitimate
in pre-book exports, so blanket rejection would break compatibility. Test
that path separately and preserve the raw original before any write. The
guard is experimental; no application code was changed in Phase 0.
