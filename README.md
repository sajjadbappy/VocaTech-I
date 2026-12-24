# VocaTech I

A static vocabulary reader and typing trainer. Practice includes Word + Sentence,
Words Only, Definitions, Sentences Only, Recall from Clue and Story. Search in
**Vocabulary**. Use **Settings → Manual vocabulary management** for words, bulk
paste and named quizzes. Three clean mastery passes move a word to **Archive**,
where you can restore it or export a DOCX. **Progress** keeps practice history.

**Publication hold:** the HTML contains the entire book. Keep the repository,
build, previews and exports private pending explicit redistribution clearance.
See [content provenance](CONTENT-PROVENANCE.md), including the Cambridge-sourced
Quick Quiz 1 usage sentences. Historical links in that review refer to the
original revision `de5f9e9`.

## Run locally

Use Node.js 24 LTS. No package installation, credentials or environment files
are required to build or run. From the repository root in Windows PowerShell
or a Linux terminal:

```sh
node build.mjs
node serve.mjs
```

Open **http://localhost:8765/**. The previous `/VocaTech%20I.html` path works
on this preview server. Stop with Ctrl+C. Rebuild after source changes and
refresh once the updated service worker activates. Offline practice requires
a successful first visit on localhost or HTTPS. External dictionaries need
a connection. Keep one editing tab open at a time.

## Back up and restore

Data lives in this browser profile and origin (scheme, hostname and port),
under `vocatech_data_v2`. Keep the same origin, including `localhost` versus
`127.0.0.1`. Old `file:` installations should export from the original file
and browser before switching. Clearing site data can erase progress.

1. **Settings → Data Management → Export JSON backup**. Keep separate dated,
   private copies; JSON is unencrypted. Pause practice before transferring.
2. On the destination, export the existing library first. Choose **Import
   backup**, select the file, check the summary and confirm only if you want
   to replace the current library. Cancellation leaves it unchanged.
3. Check vocabulary, archive, progress and paused practice. **Restore previous
   data** can reverse the last replacement. Each confirmed import rotates
   this one restore point. DOCX is for reading, not restoration.

Supports v2, the older VocaTech wrapper and legacy quiz, vocabulary, list and
recycle-bin imports. Text size stays device-local. If storage is blocked, full
or unreadable, export immediately. Download the original from Settings if
offered. Do not clear storage to fix errors.

**Before retiring the old app:** export each signed-in workspace separately
from its original authenticated app and device. Encrypted local records require
the matching study key. This build leaves those records untouched. Verify the
exports in an isolated profile before replacing anything. See the [storage
audit and recovery procedure](LOCAL-FIRST-BASELINE.md).

## Tests

```sh
node build.mjs
node tests/test_core.js
node tests/test_book.cjs
node tests/static.cjs
```

Optional browser suite: install `playwright-core@1.66.1` locally with
`npm install --no-save --no-package-lock playwright-core@1.66.1`. Use installed
Chrome or set `CHROME_BIN` to a Chromium executable. For loopback HTTPS set
`TEST_HTTPS=1` with OpenSSL on PATH (or set `OPENSSL` to its executable).

```powershell
# Windows PowerShell
$env:CHROME_BIN = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node tests/browser.cjs
```

```sh
# Linux
CHROME_BIN=/usr/bin/chromium node tests/browser.cjs
```

## Cloudflare Pages — manual release only

**Build:** `node build.mjs` (also accepts `--pages`). **Output:** `pages-dist/`.
The build refuses automatic Pages CI runs. No runtime server is deployed.

1. Obtain redistribution authorization, verified learner exports and explicit
   release approval. Keep automatic production and preview builds disabled.
   Confirm the existing project, production branch, hostname and previous
   deployment ID. Do not create a replacement project or change DNS.
2. Run the local build and tests above. Review the nine generated files.
   Upload only `pages-dist/`, never the checkout. A direct upload bypasses the
   CI guard. Preview and branch URLs can also expose the book.
3. Only after approval, using an authorized Wrangler session, substitute the
   existing production branch for `BRANCH_NAME` and verify `vocatech-i` is the
   intended project:

   ```sh
   npx wrangler@4 pages deploy pages-dist --project-name vocatech-i --branch BRANCH_NAME
   ```

4. On the original HTTPS origin verify headers, refresh, worker update, offline
   reload, mobile navigation and a disposable import. If needed, roll back to
   the recorded deployment in Pages. Preserve browser storage and JSON copies.

## Vercel — manual release only

**Framework preset:** Other. **Root directory:** `./`. **Build command:**
`node build.mjs`. **Output directory:** `pages-dist`. Leave Install Command
blank and set no environment variables. `vercel.json` also pins the Other
preset (`framework: null`), skips installs, and is regenerated by the build
alongside `_headers` with the matching CSP script hash and security headers;
commit the updated `vercel.json` with source changes. A Vercel build rejects a
missing or stale `vercel.json`. Preview deployments can also expose the book,
so the publication hold and explicit release approval apply before any
deployment.

See [inventory and test report](REFACTOR.md) for the local recovery checkpoint.
