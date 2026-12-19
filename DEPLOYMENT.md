# VocaTech I — Cloudflare Pages

**Current release status: hold public distribution.** See the [content review](CONTENT-PROVENANCE.md) and [security requirements](SECURITY.md). Local builds and loopback testing can proceed. A guest-only preview on a public URL would still distribute the vocabulary.

## Private Git staging

Grant the Cloudflare GitHub App access only to `sajjadbappy/VocaTech-I`. Use `cloud-migration` for production and disable preview builds and automatic deployments during setup. Leave `VOCATECH_PRIVATE_STAGING` unset. The Pages build will fail closed until explicitly enabled.

Protect the assigned `pages.dev` hostname and its wildcard subdomains with Cloudflare Access. Restrict access to approved testers. Check the root, assets, branch aliases and deployment URLs from a signed-out browser using a harmless placeholder before publishing the application. Preview protection alone leaves the root exposed. After verification, set `VOCATECH_PRIVATE_STAGING=access-verified` in production only and configure both public Supabase variables. This flag records operator approval; it cannot enforce or inspect Cloudflare policies. Direct uploads bypass this check.

## Build settings

Run commands from `VocaTech-I/`, the directory containing `wrangler.jsonc`. The application is static vanilla HTML, CSS and JavaScript. No Pages Functions, server runtime or framework adapter is required.

| Setting | Value |
| --- | --- |
| Framework preset | None |
| Root directory | Repository root (`VocaTech-I` only if the repository contains the parent directory) |
| Build command | `node build.mjs --pages` |
| Output directory | `pages-dist` |
| Node | 22.23.4 tested; no npm install needed for the build |
| Project name | `vocatech-i` in `wrangler.jsonc`; change it and the commands below if unavailable |
| Launch URL | `/` at the root of a dedicated HTTPS origin |

`node build.mjs` and `build.ps1` continue to produce the standalone `dist/VocaTech I.html`. Use the Pages command for hosting. Only `pages-dist/` is intended for upload. The build writes `index.html`, `404.html`, the local Auth SDK, manifest, worker, SVG, three PNGs and `_headers`. It refuses unexpected output files. Inspect any build failure before using an older output directory.

## Environment

The Pages build ignores `src/auth-config.js`. It reads only the two public client values below from the build process. Both unset produces a guest-only installation. Partial configuration, HTTP, legacy JWT keys and secret-key formats fail the build. The browser can read every value baked into static files.

| Variable | Where | Value |
| --- | --- | --- |
| `VOCATECH_SUPABASE_URL` | Build environment | `https://PROJECT_REF.supabase.co` with the actual lowercase project reference, no path or trailing slash |
| `VOCATECH_SUPABASE_PUBLISHABLE_KEY` | Build environment | Supabase dashboard → Project Settings → API Keys → publishable key beginning `sb_publishable_` |
| `NODE_VERSION` | Optional managed build environment | `22.23.4` |
| `VOCATECH_APP_ORIGIN` | Supabase Edge Functions only | Exact canonical HTTPS origin, no trailing slash |
| `VOCATECH_STUDY_SECRET` | Supabase Edge Functions only | Existing protected study secret; on a new project generate 32 random bytes as 64 hex characters and back it up securely |

For manual upload, export the public settings in the local build shell before building. Example for Bash, replacing both placeholders:

```sh
export VOCATECH_SUPABASE_URL='https://replaceprojectref.supabase.co'
export VOCATECH_SUPABASE_PUBLISHABLE_KEY='sb_publishable_REPLACE_WITH_PUBLIC_KEY'
node build.mjs --pages
```

Static files do not read runtime dashboard variables. Rebuild after changing either value. If an existing Git-integrated Pages project is used later, set the two **build** values under **Settings → Variables and Secrets** for Production, leave Preview guest-only, and disable automatic production and preview deployments under **Builds & deployments → Branch control** before pushing. Creating a Git integration can trigger a first deployment. The manual procedure below avoids Git triggers entirely.

Never put database credentials, service-role or secret keys, SMTP credentials, private study keys, Cloudflare API tokens or `.env` files in the site. Use Wrangler's interactive login only when release is authorized.

## Local verification without publishing

For a guest build, leave the public variables unset:

```sh
node build.mjs --pages
npx --yes wrangler@4.176.0 pages dev --ip 127.0.0.1 --port 8794 --local-protocol https
```

Open `https://127.0.0.1:8794/`. Wrangler uses a local development certificate. Use a trusted local certificate with `--https-cert-path` and `--https-key-path` for manual PWA testing. Stop the emulator before running the automated suite on the same port.

On Linux with Chrome installed, run the following from the repository root with both public variables unset. Set `CHROME_BIN` if Chrome is outside `/usr/bin/google-chrome`.

```sh
npm ci --prefix tools/auth
node build.mjs --pages
npm exec --yes --package=wrangler@4.176.0 -- node tools/auth/pages-test.mjs
```

The test starts Wrangler on loopback in a temporary copy. It uses disposable Chrome profiles, trusts the self-signed test certificate only in those profiles, and tests a synthetic Supabase configuration without signing in. It checks the headers, blocked configuration formats, navigation, touch layout, cache contents, offline launch, shortcuts, release replacement and rollback. It installs and launches the desktop PWA through Chrome DevTools. Headless Chrome launched it as a tab; visually verify standalone window behavior on real devices.

## Manual release — only after approval

**Stop here for preparation.** The commands below affect external services. No upload is part of the build or test commands.

1. Confirm permission to publish the bundled educational content. The static site and its vocabulary are publicly readable even with invitation-only accounts. Export JSON backups before changing origins. Local storage, Auth sessions and installed PWAs are bound to the browser origin. Use [migration](supabase/MIGRATION.md) for existing data.
2. In Cloudflare, choose **Workers & Pages → Pages**. Use a **Direct Upload** project for manual releases. The following commands authenticate, check the account and create an empty Pages project; skip creation for an existing project. Keep the branch label `main` consistent, or substitute the existing project's production branch in both commands.

   ```sh
   npx wrangler@4.176.0 login
   npx wrangler@4.176.0 whoami
   npx wrangler@4.176.0 pages project create vocatech-i --production-branch main
   ```

3. Confirm the assigned `pages.dev` address in Cloudflare. For a custom domain, use **Pages project → Custom domains → Set up a domain**, follow the displayed DNS instructions and wait for the HTTPS certificate to become active. Choose one canonical origin. On a Cloudflare-managed custom domain enable **SSL/TLS → Edge Certificates → Always Use HTTPS** if appropriate for the zone, or use a host-specific HTTP-to-HTTPS redirect rule. Redirect alternate hosts to the canonical origin before inviting users. Keep HTML rewriting, Rocket Loader and additional script injection disabled. The script hash depends on the exact generated bytes. The Pages worker also verifies the HTML's SHA-256 digest on installation. Serve `/?release=…` directly from the same build without redirects or HTML changes; a mismatch prevents the new worker from activating.
4. For accounts, follow [database setup](supabase/README.md), [Auth and Edge Function setup](supabase/AUTH.md) and the [security checklist](SECURITY.md). Review all seven migrations, test RLS, disable public and anonymous signup, enable email sign-in, configure OTP templates and SMTP, and set **Authentication → URL Configuration → Site URL** to `https://YOUR_HOST/`. Restrict redirects to approved URLs. Set `VOCATECH_APP_ORIGIN` to `https://YOUR_HOST` and the study secret in Supabase. Deploy `study-key` and `delete-account` there. Preserve the existing study secret across releases. A different preview origin cannot use these functions without separate configuration.
5. Rebuild with the approved public settings. Check the printed build mode, retain a private copy of the exact output and record the previous production deployment ID. Upload only after approval. **This command publishes immediately**:

   ```sh
   npx wrangler@4.176.0 pages deploy pages-dist --project-name vocatech-i --branch main
   ```

6. Check the canonical HTTPS URL, `/sw.js`, `/manifest.webmanifest`, `/auth-sdk.js` and icons. Confirm no redirects on `/`, no CSP errors, and a 404 for unknown paths. Verify `curl -I https://YOUR_HOST/` shows CSP, HSTS, `nosniff`, `DENY`, a referrer policy and cache revalidation. The CSP permits the hashed application, own-origin scripts and the configured Supabase connection. Inline styles support existing UI rendering. Avoid cache rules that override revalidation.
7. Verify all six tabs. On desktop Chrome use **Install VocaTech I**; on Android use **Install app**; on iOS Safari use **Share → Add to Home Screen**. Wait for offline readiness in Settings, close the app, enable airplane mode and reopen. Verify saved vocabulary and practice. For configured builds, check invitation, sign-in, account isolation, offline study and synchronization with disposable learners before onboarding.

## Rollback

1. Pause releases. Record the affected deployment ID and export any pending local work. In **Workers & Pages → vocatech-i → Deployments**, find the last known-good **production** deployment, open its menu, choose **Rollback to this deployment** and confirm. Preview deployments cannot be used for production rollback. If no earlier production release is available, use the approved upload command with a saved, verified compatible artifact.
2. Verify the previous content, headers, SDK configuration and worker on the same origin. The worker cache name incorporates the generated assets and headers. On reconnect, open the site online, allow the worker update to complete, then close and reopen the app. In desktop DevTools, **Application → Service Workers → Update** can request a check. Recheck offline startup and existing progress.
3. Do not clear site data, reset Supabase, rotate the study secret or reverse database migrations as part of a Pages rollback. A Pages rollback restores static files only. Verify compatibility with current schema and encrypted records before choosing a previous release. Offline devices retain the installed release until they reconnect.
