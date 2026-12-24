# Local-first refactor — 24 December 2026

Branch: `simplify-local-first`. No push, deployment, site changes or remote
resource operations. The only untracked item at the start was the independent
`VocaTech-I/` checkout. It remains at `de5f9e9` on `cloud-migration` and is
ignored by the parent. The old implementation is still present there.

## Recovery

- Local checkpoint `before-local-first-e814d8a` contains the original application
  plus the [Phase 0 inventory and storage audit](LOCAL-FIRST-BASELINE.md).
  To inspect it independently, use a **new, empty destination**:
  `git worktree add --detach ../VocaTech-original before-local-first-e814d8a`.
- Independent backup: `%LOCALAPPDATA%\VocaTech-Backups\before-local-first-e814d8a`.
  `snapshot/` includes both checkouts and Git databases. All 226 SHA-256
  entries matched before and after cleanup; both copies passed Git integrity
  checks. `checkpoint.bundle` verified as complete history to the tag.
- Neither backup captures browser storage, keys or remote databases. Keep the
  original authenticated service available for signed-in exports. For users
  who opened the old HTML directly, the old `dist/VocaTech I.html` is in the
  snapshot. Browser access may require that exact original path and profile;
  copying the HTML elsewhere does not transfer storage. Do not overwrite an
  existing file or clear browser data.

## Before and after

The initial application had 79 tracked files. Phase 0 added one report.
From that 80-file checkpoint: **58 removed, 12 modified, 10 unchanged,
4 added, 26 tracked now**. Generated output and the nested checkout are excluded.

| Directory | Checkpoint | Final |
|---|---:|---:|
| Root files | 13 | 9 |
| `src/` including icons | 17 | 11 |
| `tests/` | 9 | 5 |
| `tools/` | 10 | 1 |
| `supabase/` | 23 | 0 |
| `dist/` | 8 | 0 |

**Unchanged:** `CONTENT-PROVENANCE.md`, `Vocabulary-Index.md`,
`LOCAL-FIRST-BASELINE.md`, `wrangler.jsonc`, `src/book.js`, `src/icon.svg`,
`src/icons/icon-{180,192,512}.png`, `src/manifest.webmanifest`.
The provenance review and baseline are historical records: follow their old
file links and line references at the checkpoint. The validation failure
described in the baseline was fixed in `4667f89`.

**Modified:** `.gitignore`, `README.md`, `build.mjs`, `tools/pages/build.mjs`,
`src/{app.js,core.js,index.html,style.css,sw.js}`,
`tests/{reader_e2e.js,test_book.cjs,test_core.js}`.

**Added:** `serve.mjs`, `tests/browser.cjs`, `tests/static.cjs`, `REFACTOR.md`.

**Deleted from this branch only**, after checking the application without
them, comparing candidates against the backup, and running browser tests:

| Group | Paths (braces list alternatives) |
|---|---|
| Client (6) | `src/{auth-config,auth-sdk,auth,migration,offline,sync}.js` |
| Database and services (23) | `supabase/{AUTH,MIGRATION,README,SYNC}.md`, `supabase/{catalog.mjs,config.toml}`, `supabase/functions/{delete-account,study-key}/{handler.mjs,index.ts}`, `supabase/templates/{invite,recovery}.html`, `supabase/tests/{local-postgres.sh,permissions.sql}`, the nine migrations below |
| Build dependencies and backend suites (9) | `tools/auth/{bundle,features-test,migration-test,pages-test,security-test,sync-test,test}.mjs`, `tools/auth/{package,package-lock}.json` |
| Generated standalone copies (8) | `dist/{VocaTech I.html,auth-sdk.js,icon.svg,manifest.webmanifest,sw.js}`, `dist/icons/icon-{180,192,512}.png` |
| Replaced tools and tests (8) | `build.ps1`, `serve.ps1`, `tests/{browser_e2e.js,polyfills.js}`, `tests/{check_browser_e2e,check_ids,check_word,run_tests}.ps1` |
| Superseded release guides (4) | `DEPLOYMENT.md`, `LAUNCH-READINESS.md`, `PHASE-2-BASELINE.md`, `SECURITY.md` |

Removed under `supabase/migrations/`:

```
20261218000100_library.sql
20261218000200_learner_data.sql
20261218000300_account_operations.sql
20261218000350_private_catalog.sql
20261218000400_catalog_v1.sql
20261218000500_study_sync.sql
20261218000600_local_migration.sql
20261218000700_session_boundary.sql
20261218000750_catalog_sessions.sql
```

Exact machine-readable inventory: `git diff --name-status before-local-first-e814d8a HEAD`.

## Verification

Windows, temporary Node 24.24.0, optional Playwright Core 1.66.1 and isolated
Chromium profiles. All learner fixtures were synthetic.

| Phase | Result |
|---|---|
| Safety | Regression test failed before the fix on edition 99. Afterwards raw and wrapped unsupported editions were rejected. Reload preserved occupied recovery slots and the primary record. Valid editions and legacy imports passed. Existing Windows suite: 729 core + 74 supplementary checks passed. |
| Guest-only build | Direct browser-local startup using `vocatech_data_v2`. A minimal copy excluding the obsolete files built successfully. Content, core and static checks passed. |
| Interface | Five tabs, search in Vocabulary, previous search route supported. Navigation and search passed at 320, 390, 768 and 1440 px without page overflow. |
| Cleanup | Verified all 58 candidates unchanged against the independent snapshot. Rebuilt after removal. No SDK, account UI, RPCs, sync client or external requests in the tested release. |
| Content | All 86 quizzes, 899 ordered IDs/positions, 893 distinct headwords, 86 stories, 899 associated rows and 2,697 lookup links passed. Book, QZ1 starters and installed quiz objects matched the original combined hash; book file, index and provenance matched byte for byte. |
| Final tests | 735 Node core assertions passed. Book and static suites passed. Chrome loopback HTTP and Edge local HTTPS: 17 reader assertions each, six modes, offline reload, interrupted session, blocked/full/malformed storage, desktop and emulated phone workflows, accuracy/WPM, retry, progress, keyboard shortcuts, parts of speech, bulk/edit/delete, themes, mastery, archive, DOCX, JSON rejection/cancellation/restore and legacy import passed. |
| Upgrade | Old-code guest fixture loaded byte-for-byte. Resume/pause retained quizzes, history, settings and misses. Synthetic account and IndexedDB entries stayed intact. Old v12 to v13 worker transition passed after activation, including offline reload. |
| Static output | Nine files under `pages-dist/`. Verified CSP and HTML integrity, manifest, stable repeat builds, cache version change on CSS edit, unexpected-file rejection and automatic Pages build refusal. |

The first HTTPS test rejected the temporary certificate for the worker. The
test now trusts only its ephemeral certificate in the child browser. An early
cache test reloaded before the new controller activated and saw the old UI;
waiting for activation fixed the check. Existing tabs can show the previous
version until refreshed. No browser storage purge is required.

**Limits:** no production or hosted verification, real learner access, physical
phone testing, Word desktop automation, Linux execution or public rights
clearance. DOCX checks cover generated bytes and XML. Keep releases on hold
until exports, content rights and explicit deployment approval are confirmed.
See the [manual procedure](README.md#cloudflare-pages--manual-release-only).
