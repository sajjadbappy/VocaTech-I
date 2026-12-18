# VocaTech I — Phase 11 security assessment

**18 December 2026 · Local verification only.** Reviewed the vanilla browser application, both builds, service worker, Supabase configuration, seven migrations and two Edge Function handlers. Tested disposable learners in Chrome with PostgreSQL 17, GoTrue 2.177.0, PostgREST 12.2.12 and local SMTP. Tested Pages separately with local Wrangler HTTPS. No production credentials, hosted resources or real learner data were used.

## Findings and corrections

| ID | Severity | Evidence, impact and disposition |
| --- | --- | --- |
| S1 | High | **Unexpired tokens retained private database access after online logout.** Before migration 007 a revoked session still returned its learner's profile over PostgREST. Anyone already holding that token retained the owner's access until expiry. Existing owner checks continued to isolate other learners. Fixed locally: restrictive RLS on all 11 private tables requires a matching active session and confirmed, eligible user for both authenticated readers and RPC writers. The browser checks for explicit online revocation before opening a cached workspace. Retest denied private reads, sync downloads and writes, while the other learner retained access. |
| S2 | Low | **Deletion input lacked a body limit and accepted media types by prefix.** This allowed unnecessary request processing before bearer validation completed. No unauthorized deletion was observed. The handler now limits the incoming stream to 1 KiB, validates UTF-8 and the exact JSON media type, and rejects extra fields. The browser refuses redirects and requires HTTP 204. Tested 413, 415 and 400 plus valid deletion. |
| S3 | Low | **Migration downloads were missing from Git exclusions.** The original, cloud backup and report filenames were eligible for accidental inclusion in a commit. Added patterns and checked all three with `git check-ignore`. No evidence of a committed learner export was found in the current index. Files remain plaintext. |
| S4 | Low | **Standalone build accepted private-looking configuration.** Previously, runtime key rejection happened after embedding the configuration. Added checks before writing browser output in Node and PowerShell. Node rejected synthetic secret configuration. No matching credentials were found in the 35 files scanned across `src`, `dist` and `pages-dist`. This is pattern-based detection. PowerShell was unavailable for execution. |

No critical finding or cross-account disclosure was observed in the tested paths. Severity reflects potential impact and prerequisites; this assessment cannot rule out other vulnerabilities.

## Control review and test evidence

| Scope | Checks and outcome |
| --- | --- |
| Authentication, registration abuse | Public signup rejected by GoTrue. Administrator invitation, email verification, wrong-password rejection and normal sign-in passed. Anonymous Auth identities rejected in SQL. Display metadata is never an ownership source. |
| Authorization, RLS, database permissions | Two independently authenticated learners each saw their own profile and 899 personal word rows. Reading the other owner's rows returned an empty set in both directions. Foreign word deletion and supplied ownership fields were rejected. Both received 403 on shared vocabulary modification and direct receipt reads. SQL also checked views, composite ownership, grants, writer restrictions and session mismatch. |
| Account isolation, session management | Account cache substitution, guest separation, switching tabs, local offline sign-out and online global revocation followed by reload passed. Revoked JWTs returned zero private profile rows, no study delta and failed mutation. Missing or invalid bearers returned 401. Public catalog reads remain intentional. |
| Password reset | Local SMTP recovery OTP changed the password; the previous password failed. Temporary verification uses a separate nonpersistent SDK client. Authenticated password change passed. Production email delivery, expiry enforcement and abuse quotas require hosted verification. |
| Input validation, XSS | Reviewed HTML assembly, escaped vocabulary and quiz labels, text-only account and conflict output, bundled Markdown and import normalization. A markup-like saved note remained literal text; no element was created. Invalid JSON, duplicate history IDs, invalid dates and conflicting vocabulary IDs were blocked. Pages CSP uses a script hash and disallows framing. Existing inline styles remain permitted. |
| API keys, backup privacy | Public build inputs are allowlisted. Browser artifact scan covered secret-key prefixes, private key headers, JWT-like strings, database URLs, AWS access-key patterns and server secret identifiers. Both distributions match the source Auth SDK. Standard study JSON omitted SDK session fields, cache key and sync metadata. Private account records use authenticated encryption. |
| Synchronization and migration | Identity comes from Auth. Both users' sync and migration responses identified their own account. SQL tests checked receipt isolation, stale versions, replay, atomic rollback and missing/mismatched sessions. Two-device sync, interrupted uploads, tombstones and migration recovery passed. |
| Account deletion | Wrong origin, missing, invalid and revoked tokens, wrong password and target override rejected. The handler verifies the bearer via Auth, checks recent password authentication and derives the target from the verified subject. Successful self-deletion prevented subsequent login. Local encrypted copies remain by design. |
| Rate limiting | Local CLI config now specifies 900-second JWTs, refresh rotation with 10-second reuse interval, 600-second email codes, 60-second email cooldown, and explicit Auth rate limits. The browser handles HTTP 429. The disposable harness launches GoTrue directly; these CLI values were configuration-reviewed, not load-tested. |
| Dependencies | `npm --prefix tools/auth audit --audit-level=low` reported zero known vulnerabilities. Reviewed installed Auth JS 2.120.1, Noble Ciphers 2.5.0, tslib 2.8.1, esbuild 0.28.2 and Playwright Core 1.66.1. The audit covers the npm lockfile; it does not certify container images, Wrangler, hosted services or transitive runtime infrastructure. |

## Remaining risks and release checks

1. **High until deployed:** apply migration `20261218000700_session_boundary.sql` after the first six on a development project. Verify the migration owner can read the referenced managed `auth.users` and `auth.sessions` columns. The no-argument private helper uses a fixed empty search path and returns a boolean. Keep only `public` exposed. Do not grant direct Auth table access to the application roles. Verify online logout, account ban, password reset, token refresh, RLS and normal sync with disposable hosted accounts. Deploy the updated deletion handler and rebuilt frontend together with the database change. Never drop the restrictive policies to resolve a configuration failure.
2. **Medium — trusted device:** the offline unlock key and SDK tokens live together in browser storage. A compromised origin, extension or unlocked profile can read them. Remote logout cannot erase an offline copy. Offline sign-out cannot confirm remote revocation. A still-open device may retain displayed data until a session check. Use a dedicated origin and separate OS/browser profiles, sign out on shared devices, and keep browsers updated.
3. **Medium — abuse and storage growth:** in Supabase Authentication settings verify signup and anonymous login are disabled, refresh rotation enabled and OTP expiry/cooldown configured. Review **Rate Limits** against `supabase/config.toml` and expected shared-IP traffic. The local email cap of two per hour is a development setting. Use approved production SMTP capacity. Set and verify project-level quotas, alerts and per-user request budgets for RPCs and Edge Functions. The static Pages host cannot throttle traffic sent directly to Supabase. Receipts and tombstones accumulate; monitor growth. No stress testing was performed.
4. **Medium — backup handling:** guest records, downloaded JSON and DOCX are readable by anyone with file access. Treat recovery files and reports as private, use encrypted storage and exclude them from sharing and repositories. Account deletion cannot remove prior downloads. Server-side study data is protected by database access controls, not end-to-end encryption.
5. **Operational:** verify live HTTPS headers, CORS allowlist, API grants, email templates, secret rotation procedures and dependency advisories before release. The local harness uses synthetic secrets and test Auth helpers. A hosted gateway, administrator access and the entire Git history were outside the scan.

## Reproduction

Use the [local prerequisites](supabase/AUTH.md#testing-and-maintenance) and blank public configuration. From `VocaTech-I/`:

```sh
node build.mjs
node build.mjs --pages
bash supabase/tests/local-postgres.sh
npm --prefix tools/auth test -- --security
npm --prefix tools/auth test
npm --prefix tools/auth test -- --sync
npm --prefix tools/auth test -- --migration
npm --prefix tools/auth audit --audit-level=low
npm exec --yes --package=wrangler@4.176.0 -- node tools/auth/pages-test.mjs
```

The security suite is restricted to the disposable loopback stack. All listed local suites passed. The generated guest Pages build was `b7fd632c9f15ef340c34`. No deployment or production change occurred.
