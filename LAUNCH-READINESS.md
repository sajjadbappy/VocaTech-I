# VocaTech I — Phase 15 public launch review

**19 December 2026 · Decision: NOT READY · Public release on hold**

Scope: a publicly reachable Cloudflare Pages site with invitation-only Supabase accounts. Public registration must stay disabled. No publication, hosted changes, registration changes or real learner transfers were performed. **The owner must explicitly approve the exact release before launch.** Approval alone cannot resolve missing content rights or replace security verification.

## Release blockers

| Owner | Evidence required to close the blocker |
| --- | --- |
| Application and test maintainers | Resolve the account restoration mismatch at `tools/auth/test.mjs:401` described below. Demonstrate durable saves and exact recovery under overlapping tab initialization and ordinary load before sign-off. |
| Content owner | Document redistribution rights and required credits for the exact edition, or approve an independently cleared replacement. Cover HTML, offline copies, exports and SQL seeds. The [content review](CONTENT-PROVENANCE.md) remains unresolved. Both the static bundle and anonymous catalog expose content. Keep public previews and hosted catalog seeding on hold. |
| Release engineer | Freeze a reviewed source revision that includes all required files. The current working tree contains modified and untracked code, including cloud modules and migrations. A checkout of the current HEAD cannot reproduce this candidate. Build an account-enabled artifact for the intended environment, record its hash, and verify it against the approved project. |
| Supabase administrator | Provide hosted migration history, Auth settings, email delivery tests, signup denial, RLS and session-revocation results, Edge Function checks and two-account acceptance results. Verify quotas and rate limits. Local CLI settings do not establish hosted enforcement. |
| Operations owner | Demonstrate monitoring, redacted error reporting, alert delivery and a working incident contact. Prove backup retention and an isolated restore of the hosted database. Record recovery targets, last compatible release and rollback rehearsal. |
| Release owner | Review the evidence, device results and residual risks. Record explicit approval against the artifact hash, domain, Supabase project and migration versions. No approval is recorded here. |

## Final release checklist

Checked boxes indicate a completed local check within the stated scope. Open boxes require additional evidence. Hosted checks are separate release conditions even where a local check passed.

- [x] **1. Original features:** 729 core assertions passed under Node with Windows API shims; 17 reader checks passed. All six modes completed. Desktop and mobile emulation covered browsing, selection, advancement, accuracy, WPM, mastery, search, archive, custom words, themes, shortcuts, statistics, JSON and DOCX opened with LibreOffice.
- [x] **2. Authentication:** local invitation, confirmation, wrong password rejection, sign-in and session restoration exercised. Real SMTP and the hosted gateway remain unverified.
- [x] **3. Isolation:** separate learners could not read or modify each other's records through the local API. Foreign cache substitution locked the workspace. See the separate recovery failure below.
- [x] **4. Synchronization:** local two-device sync, offline reconnect, retries, concurrent edits, conflict choices, deletion markers, statistics reset and replay passed.
- [x] **5. Offline practice:** local PWA cold launch and saved vocabulary passed. Story pause, resume and completion passed in the browser suite.
- [ ] **6. Data preservation:** migration compared 998 values across 900 words, including one archived entry, six passes, four misses, one session, four preferences and a paused session. Rollback and replay passed. Account recovery produced an intermittent mismatch; preservation cannot be signed off.
- [x] **7. Database security:** all seven migrations and PostgreSQL assertion groups passed locally. Tested grants, owner policies, denied shared edits, receipt isolation, missing/mismatched sessions and token revocation. Hosted policies remain unverified.
- [ ] **8. Critical tests:** the initial account suite failed during recovery. Require a root cause, regression coverage and repeated clean runs. The historical 11-word browser suite also remains incompatible with this edition.
- [ ] **9. Redistribution:** missing evidence for the book selection and grouping, Cambridge examples, dictionary-linked collection and contributor rights. Resolve applicable attribution and license conditions for adaptations.
- [x] **10. PWA:** local HTTPS Chrome installation, offline launch with saved vocabulary, cache replacement and rollback passed. Headless launch does not establish standalone window behavior on every platform.
- [x] **11. Mobile:** emulated Chrome touch navigation and overflow checks passed across six views. Test physical Android Chrome and iOS Safari, virtual keyboard, install, offline resume and reconnect before device sign-off.
- [ ] **12. Production security:** local headers and build guards passed. No production origin, configured artifact, hosted policies, secret custody or rate-limit enforcement verified.
- [x] **13. Backup procedures:** [JSON and restore-point instructions](README.md#where-data-is-stored), [migration recovery](supabase/MIGRATION.md#interruption-and-recovery) and [release rollback](DEPLOYMENT.md#rollback) exist. JSON round trip passed. Hosted disaster recovery needs a separate restore exercise.
- [ ] **14. Monitoring:** evidence and delivery test outstanding. See the operational requirements below.
- [x] **15. Deletion:** malformed and unauthorized requests were rejected. The isolated local rerun confirmed password-verified self-deletion, subsequent login denial and retention of the encrypted local copy. Repeat through the hosted gateway using only a disposable account, with a second learner unaffected.
- [ ] **16. Registration protections:** local GoTrue denied public registration. [Local settings](supabase/config.toml) disable global signup and anonymous sign-ins while keeping email available for invitations. Verify the corresponding hosted switches, direct signup rejection and abuse limits independently.

### Critical failure and reproduction

The first `npm --prefix tools/auth test` ran alongside the other local suites. In a disposable Chrome profile, the test exported learner B's study state after adding `bravoonlyword` and completing a session. It saved B's encrypted record, temporarily substituted A's ciphertext and verified that the application locked. After restoring B's original bytes and reloading, the next export lacked B's custom word and had empty history. The comparison at [test.mjs:401](tools/auth/test.mjs#L401) failed. No exposure of A's study data was observed. This was a synthetic fault test; there is no evidence of real learner data loss.

**Unmodified isolated rerun: passed**, including exact restoration, cross-tab isolation, offline practice, pending saves through worker replacement, storage quota recovery, IndexedDB recovery, password reset, password change and deletion. The cause of the first failure remains unresolved. A passing rerun does not establish reliable recovery.

To investigate, repeat the unmodified suite in isolation and with concurrent suites. Capture non-sensitive checkpoint identifiers and storage-warning status after both tabs initialize, after the edit, before substitution and after restoration. Compare the persisted state with the live export before fault injection. Check for a rejected local write, initialization timing or test ordering. These are hypotheses. Preserve the exact equality check; never perform the substitution with real accounts.

### Local test record

Follow [the test instructions](README.md#local-automated-checks) from the project root. This review used Node, a temporary build copy, Chrome, local Wrangler HTTPS, Podman, PostgreSQL 17, GoTrue, PostgREST and captured email. No hosted dashboard, physical phone, production load or live release was tested.

| Check | Result |
| --- | --- |
| Standalone and Pages builds, `npm --prefix tools/auth ci`, content check, core assertions, `git diff --check` | Passed |
| `bash supabase/tests/local-postgres.sh` | Passed; nonfatal container locale warning |
| `node tools/auth/features-test.mjs` and `node tools/auth/pages-test.mjs` with local Wrangler | Passed |
| `npm --prefix tools/auth test` | First run failed at line 401; isolated rerun passed. Release blocker remains open. |
| `npm --prefix tools/auth test -- --security`, `--sync`, `--migration` (separate runs) | Passed, including expected denials, stale batch 409 and transaction failure injection |
| `npm --prefix tools/auth audit --audit-level=low` | Zero known vulnerabilities reported for the npm lockfile |
| `tests/browser_e2e.js` | Historical Phase 13 result: 16 passed, 12 failed against obsolete assumptions. Not rerun for this review; current reader and feature suites used. |

## Candidate identification

- Branch `cloud-migration`, base HEAD `806fc03e9455cb2a82ff7712298a687c16991143` plus working-tree changes. Review untracked files individually; exclude editor locks, credentials, learner exports and test output.
- Built from a temporary copy of the current sources with blank public configuration. SHA-256 comparisons matched all 8 standalone and 10 Pages files in the workspace. Pages version `230c77f30afa27ffdd55` is **guest only**. Its CSP allows connections to the site itself. It cannot serve as the cloud release.
- `pages-dist/index.html` SHA-256: `f01c84c3c574cb8f5919ade919d04d61fb155da8672a5f141bb5ca305af3a61d`
- `dist/VocaTech I.html` SHA-256: `332805e3abe0a70a42eb1a0944183926cea013bc36614eca5962710d479a96e9`
- Verified the pre-cloud Git bundle with `git bundle verify`. It contains the pre-cloud source history only. Preserve a separate snapshot of the reviewed cloud release, database, function versions and protected secrets.

## Security findings and limits

- **High — revoked token access:** [migration 007](supabase/migrations/20261218000700_session_boundary.sql) adds live-session checks on all 11 private tables. The hosted project must demonstrate the same enforcement. Never bypass RLS or expose the private schema to make a test pass.
- **Three low-severity findings:** the [security review](SECURITY.md) documents local fixes for deletion request validation, Git exclusions for migration downloads and build-time credential checks. A fresh pattern scan of 35 browser source and distribution files found no matching secret keys, private key headers, JWTs or credential-bearing PostgreSQL URLs. This does not cover hosted secrets or all Git history.
- **Privacy:** active browser sessions can unlock local data. Remote deletion cannot erase exported files or disconnected devices. JSON and DOCX are plaintext. Cloud study columns are protected by authorization without end-to-end encryption. Protect browser profiles and backups.
- **Capacity:** no production load test or per-user RPC/Edge quota evidence. Receipts and deletion markers accumulate. Browser storage and hosted request limits may constrain large libraries. The migration transaction has an 8,000,000-byte PostgreSQL JSON-text limit; intermediaries may allow less.

## Monitoring and error reporting — manual, outstanding

No production error-reporting integration, alert rules or successful notification tests were evidenced in the repository. Browser warnings and local test logs cannot demonstrate production coverage. External dashboards were not accessed.

1. Assign an incident owner and backup contact. Configure availability checks for `/`, `/sw.js` and the manifest, plus alerts for sustained HTTP 5xx, function failures, Auth/SMTP delivery failures, unusual 401/403/429 rates, database saturation, storage growth and backup failures.
2. Capture aggregate client error categories for startup, sync retries, failed saves, migration verification and worker installation. Use release ID, time, error category and status only. Exclude emails, learner content, request bodies, tokens, keys, codes, backups and URL parameters. Review consent, retention, access and CSP before adding any third-party destination.
3. Agree on thresholds and escalation times. In isolated staging, trigger a synthetic failure, confirm delivery to the responsible person, inspect redaction and verify recovery notification. Record the timestamp and evidence before sign-off.

## Database migration instructions — manual, after authorization

1. Start with an approved development project and authorized content. For an existing environment, record the current migration list, take a protected database backup and rehearse restoring it in isolation. Preserve Auth settings, function versions and the original study secret separately. Never run test fixtures against a live database.
2. From `VocaTech-I/`, follow the [database guide](supabase/README.md#hosted-development-setup--account-owner-action-required). Confirm the account and replace the project reference before linking:

   ```sh
   supabase login
   supabase link --project-ref REPLACE_WITH_APPROVED_PROJECT_REF
   supabase migration list --linked
   supabase db push --linked --dry-run
   ```

3. Inspect [the seven migrations](supabase/README.md#files-and-order) in order: 001 library, 002 learner data, 003 account operations, 004 catalog, 005 sync, 006 local transfer, 007 live sessions. **Stop before applying any batch containing 004 while redistribution remains unresolved.** A later deletion would not prevent initial exposure. Never edit an applied migration or skip versions to work around a blocker.
4. Confirm only `public` is exposed for the app. Check the migration owner can read the required managed Auth columns without giving API or writer roles direct Auth table access. Stop on unexpected versions or privileges. Only with separate authorization for the selected environment, apply `supabase db push --linked` and recheck `supabase migration list --linked`.
5. Use two disposable ordinary sessions to verify ownership, denied foreign writes, denied catalog changes, private receipts, logout revocation, conflict recovery and verified self-deletion. Use the [learner transfer workflow](supabase/MIGRATION.md) separately. Export both sides, preview, obtain explicit confirmation and save the verification report. Never implicitly merge guest records.

## Deployment instructions — manual, currently blocked

1. Follow [Direct Upload setup](DEPLOYMENT.md#manual-release--only-after-approval). Keep Git-triggered releases and public previews off. Choose one canonical HTTPS origin. Separate development and production projects. Obtain authorization before any external change.
2. Configure [invitation-only Auth](supabase/AUTH.md): public and anonymous signup off; email/password and confirmation on; approved Site URL and redirects, code templates, SMTP, password minimum, refresh rotation, OTP expiry and rate limits verified. Confirm an ordinary public signup request is rejected. Keep registration closed after launch.
3. Complete the database steps. Set `VOCATECH_APP_ORIGIN` and `VOCATECH_STUDY_SECRET` only in Supabase. Keep the existing secret for an existing project. With the intended project linked and authorized, deploy `supabase functions deploy study-key` and `supabase functions deploy delete-account`. Check bearer validation, allowed origin and denial from other origins through the actual gateway.
4. In a clean release workspace, provide **only** `VOCATECH_SUPABASE_URL` and `VOCATECH_SUPABASE_PUBLISHABLE_KEY` as application build settings. Run `node build.mjs --pages`. Require “accounts configured.” Verify the project origin, security headers, HTML digest, worker version, release contents and absence of private credentials. Preserve the exact artifact and hash. Disable HTML transformations. Recheck all affected tests after any content or configuration change.
5. Verify on an authorized restricted environment with representative devices and disposable accounts. Record site URL, artifact hash, function versions, migration list, device results, alert evidence and rollback target. Obtain the owner's **explicit launch approval**. The [publication command](DEPLOYMENT.md#manual-release--only-after-approval) uploads `pages-dist/` immediately. Never upload the repository or `dist/`.
6. After an approved launch, verify HTTPS headers, install and offline reopening, signup denial, invitation delivery, account isolation, sync and recovery before onboarding learners. Watch alerts and halt invitations on regressions.

## Rollback and recovery plan

| Trigger | Response |
| --- | --- |
| Suspected data exposure, signup bypass or unlicensed material | Stop invitations and releases. Restrict affected site and API access immediately through authorized controls, preserve redacted evidence and escalate to the owner. Take the site offline if no safe version exists. Removing the site alone leaves the catalog API and prior offline copies. |
| Broken UI, stale worker, missing account controls or widespread sync errors | Export pending local work where safe. In Cloudflare Pages → Deployments, roll back to the last compatible approved production release. For a first launch without a predecessor, restrict access until a verified artifact is available. Follow [Pages rollback](DEPLOYMENT.md#rollback). |
| Edge Function regression | Restore the previous reviewed, compatible handler only if it preserves security controls. Retain the original study secret. Recheck origins, session verification and deletion using disposable accounts. |
| Database failure or suspected corruption | Pause affected writes, preserve a snapshot and compare actual migration history. Prefer a reviewed forward correction. For recovery, restore into an isolated project, validate counts, ownership and revisions, reconcile intervening writes and obtain approval before cutover. Never reset production, remove live-session policies or blindly reverse SQL. |
| Interrupted learner transfer | Preserve both originals, reopen the same source and preview again to check the receipt. A committed transfer has no automatic undo. Follow [migration recovery](supabase/MIGRATION.md#interruption-and-recovery). |

After recovery, verify the same origin, worker replacement, offline reopening, saved vocabulary, login, isolation, sync and alerts. Confirm data integrity before resuming invitations. Record the incident, recovery time and any data loss. A Pages rollback does not roll back Supabase or erase caches on offline devices.
