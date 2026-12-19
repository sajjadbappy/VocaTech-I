# VocaTech I — invitation-only accounts

Guest study still works without a Supabase project. The checked-in configuration is blank. **Settings → Account** activates on a configured HTTPS or localhost build. The full `dist/` folder includes the self-hosted Supabase Auth client. Opening the HTML alone with `file://` always uses guest mode.

## Configure a private development project

**Manual — project administrator.** These steps change a hosted project. For disposable local verification, skip to [Testing and maintenance](#testing-and-maintenance). Review the [content hold](../CONTENT-PROVENANCE.md) before hosting the shared catalog.

1. Use a dedicated Supabase development project. Review [the database instructions](README.md) before applying any migrations. Apply all nine before enabling [cloud sync](SYNC.md) or [existing data migration](MIGRATION.md). Review the [security checklist](../SECURITY.md) for hosted controls.
2. In **Authentication → Sign In / Providers**, turn **Allow new users to sign up OFF**. Keep anonymous sign-ins off, email/password **on**, and email confirmation **on**. Disable unused providers. Set a minimum of 12 characters. Do this before distributing a publishable key. The UI has no public signup call, but the **server switch** enforces the restriction. Confirm that a direct public signup attempt in development returns “Signups not allowed”.
3. For the local CLI, `config.toml` sets `[auth] enable_signup = false` (GoTrue `DISABLE_SIGNUP=true`). `[auth.email] enable_signup = true` keeps the email provider available (`EXTERNAL_EMAIL_ENABLED=true`) for invited users. Local CLI configuration does not automatically change a hosted project's settings.
4. Set **URL Configuration → Site URL** to the exact deployed app page, including the filename if needed. For local hosting use `http://localhost:8765/VocaTech%20I.html`. Restrict redirects to approved URLs. Set **Email Templates → Invite user** and **Reset password** to the contents of `templates/invite.html` and `templates/recovery.html`. Both use `{{ .Token }}`. The UI accepts one-time codes, not default redirect tokens. Set short expiration, suitable email rate limits and a trusted SMTP provider for external recipients. Never log or forward codes.
5. For standalone development, set `url` in `src/auth-config.js` to the Supabase project origin, without `/auth/v1`, and `publishableKey` to the project's **`sb_publishable_…`** key. These are public client values. Do not put a secret key, admin JWT, password, access token or SMTP credential in the application, repository or logs. The config rejects legacy JWT keys and remote plaintext HTTP. Run `node build.mjs` from the project root and serve `dist/` over HTTPS or localhost. Use a separate development origin and browser profile. If changing an already installed build, update the service-worker shell version before rebuilding. **Cloudflare Pages** uses [two build environment variables](../DEPLOYMENT.md#environment) instead of this file.
6. Configure and deploy `study-key` before enabling signed-in study and `delete-account` before offering account deletion. Test with disposable accounts before inviting learners.

On the Free plan, configure custom SMTP before changing the invitation and recovery templates or email send limit. Until the approved site is protected, keep the Auth site URL at `https://vocatech.invalid`, the redirect allowlist empty and `VOCATECH_APP_ORIGIN` unset. Both functions deny requests without an approved origin. Verify the one-time code flows before inviting learners.

## Independent learner storage (Phase 6)

Set the function secret `VOCATECH_APP_ORIGIN` to the exact app origin as described below. Create `VOCATECH_STUDY_SECRET` in the Supabase Edge Function secrets dashboard using **32 cryptographically random bytes encoded as 64 lowercase hex digits**, unique to this project. Keep a secure administrator backup. Never put the secret in a build, shell history, source file or client configuration. Deploy with `supabase functions deploy study-key` after confirming the linked project. Do not change this secret without first arranging exports and a key migration: losing it can make existing encrypted browser data permanently unreadable.

The function verifies the bearer with Supabase Auth `/user`, checks the confirmed account, and uses HMAC-SHA-256 to derive only that UUID's key. No study data is sent. The browser stores the key with the current SDK session so offline practice continues when the session is available. Signing out removes that session and key, retaining encrypted study records. A new sign-in needs network access to unlock the records again. An unavailable key or failed authentication of ciphertext locks the workspace; retry or sign out. Do not clear browser storage to troubleshoot.

The signed-in study cache, restore point and text scale are separately encrypted with XChaCha20-Poly1305, random nonces and the storage key name as authenticated data. Each account has its own text size at `vocatech_ui_v1:{userId}`. The study cache references unchanged book entries by original quiz and position in edition 2. Keep that edition available when introducing new content. Personal words, edits, notes, mastery, archive, missed words, preferences, session history and paused practice belong to the selected account. JSON exports remain portable full backups. Treat downloads as private plaintext.

Phase 5 plaintext account records need their owner's confirmation to upgrade on that device. Until upgraded, previous plaintext remains accessible to anyone with browser storage access. Guest data stays separate and is accessible to anyone using guest mode. For sensitive use, use separate browser profiles, sign out before sharing a device, and close older app versions. Encryption cannot protect an unlocked session from another person using it, developer tools, malicious extensions or scripts running on the app origin. Open tabs share one login: changing sessions hides the old workspace and reloads each tab. Use one editing tab per profile and see [sync and conflict handling](SYNC.md) for multiple devices.

## Registration, sign-in and account settings

- An administrator uses **Authentication → Users → Invite user** in Supabase. The invited learner opens **Settings → Account → Accept invitation**, enters the invited email, their one-time code and a new password twice. Supabase verifies the email and sets the password. The learner then signs in normally. For expired invitations use the administrator's resend workflow.
- **Forgot password?** sends a recovery email. **Enter reset code** is available separately for returning users. Enter the email, recovery code and new password. The temporary verification session stays in memory. Sign in with the new password after completion.
- **Edit display name** updates the Supabase Auth user's `display_name` metadata. It is display-only and never used for authorization. **Change password** requires the current password. No custom password store is used.
- **Sign out** uses local scope. The SDK clears this browser's session. If offline, the browser cannot confirm remote token revocation. A cached session can be used for local study offline; remote account operations require a connection. Use a trusted browser profile, since local storage is readable on the device.
- Guest data remains under `vocatech_data_v2` / `vocatech_restore_v2`. Each account uses `vocatech_account_v1:{userId}` / `vocatech_restore_v2:{userId}`. Sessions are managed by the SDK under a separate project-specific key. JSON study exports do not contain authentication credentials. Switching accounts reloads the app. Save unsaved form edits first. A new account starts with the book and does not inherit guest progress. Sign out to return to the original guest data.
- To transfer existing progress, export the original JSON first and use [Move existing study data to the cloud](MIGRATION.md). **Import backup** replaces the selected workspace. On a sync-enabled device, vocabulary changes and removals can propagate to other devices.

## Deploy self-deletion

From the project root, after linking the intended development project with the Supabase CLI:

```sh
supabase secrets set VOCATECH_APP_ORIGIN=https://your-approved-app-origin.example
supabase functions deploy delete-account
```

Replace the example with one exact origin (scheme, host and optional port, **no path or trailing slash**). Use `http://localhost:8765` only for that local development origin. The function uses Supabase's server-provided `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`. Confirm the runtime provides these. They must remain server-side. Deployment fails closed for requests when configuration is missing.

`verify_jwt = false` for this function delegates verification to its own handler to support Supabase's newer JWT signing keys. The handler **requires** a bearer and verifies it by calling Supabase Auth `/user` before trusting any claim. It checks the origin, confirmed account, signed subject and role, plus a password authentication event within the last minute. The browser obtains that token via fresh password sign-in. The only accepted JSON body is `{"confirmation":"DELETE"}`. The target ID comes from Auth, never from request parameters. The elevated key is used only in the server's final admin request. Keep these checks together.

**Deletion is permanent.** Export JSON before proceeding. Deletion removes the Auth identity and cascades to account rows. Public vocabulary is unaffected. The local study copy remains on the device, but the deleted account cannot sign in to access it. A new account using the same address receives a new ID. Deletion cannot erase exported files or remote devices' offline caches. Migration 007 requires a live account and session for private study rows, even while a signed token is unexpired.

## Testing and maintenance

With Node 22+, Podman and Chrome installed, run from `VocaTech-I/` with the checked-in blank config:

```sh
npm --prefix tools/auth ci
npm --prefix tools/auth run bundle
node build.mjs
npm --prefix tools/auth test
```

Set `CHROME_BIN` if Chrome is not `/usr/bin/google-chrome`. The test uses disposable PostgreSQL, Supabase GoTrue, a template HTTP server, Mailpit and a fresh headless browser profile. It generates temporary test-only secrets and sends mail only to the local SMTP capture. It does not read a hosted project's configuration. The Node harness invokes the Edge Function handlers locally; hosted gateway, actual email delivery and production settings still need separate validation. Use the [database test harness](README.md) separately for RLS.

The browser suite also exercises two-account switching, encrypted cache substitution, an offline PWA launch, service-worker replacement, vocabulary edits, mastery, completed and interrupted sessions, a simulated quota error, recovery of a missing primary record and a blocked IndexedDB connection. See [offline storage and recovery](../README.md#offline-study-and-recovery) for the primary record and pending snapshot design.

`tools/auth/package-lock.json` pins build and test tooling. `src/auth-sdk.js` bundles the official `@supabase/auth-js` and `@noble/ciphers` with license notices. Regenerate it after dependency updates and rebuild `dist/`. Ordinary application builds do not require npm installation. Never replace the client with an admin SDK.
