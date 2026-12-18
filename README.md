# VocaTech I

VocaTech I is a local-first vocabulary typing app for **Word Smart I**. Practise with 86 quizzes, read stories, add words and track accuracy, speed and mastery. You can study offline as a guest. Invited learners can sign in and choose whether to synchronize their own library across devices. Signing in never merges guest progress.

## Start here

| I want to… | Start with |
| --- | --- |
| Study without an account | Open `dist/VocaTech I.html` for guest study, or [run locally](#run-locally) for installation and more consistent storage. |
| Sign in or use a second device | [Accounts and synchronization](#accounts-and-synchronization) |
| Bring over existing progress | [Move an existing library to the cloud](#move-an-existing-library-to-the-cloud) or [restore a JSON backup](#move-data-to-another-browser-or-computer) |
| Work on the app | [Architecture](#architecture), [local builds](#run-locally) and [automated tests](#tests) |
| Administer a site | [Supabase setup](#supabase-setup), [Cloudflare Pages and rollback](#cloudflare-pages-and-rollback) and [troubleshooting](#troubleshooting) |

> **Publication hold:** the [content review](CONTENT-PROVENANCE.md) identified unresolved redistribution rights. Both HTML builds contain the vocabulary, and the shared database catalog allows anonymous reads. Invitation-only accounts protect personal records. Keep the current edition private and use local tests until the intended distribution is authorized. Review [security requirements](SECURITY.md) before hosted use.

The editable app also runs directly from `src/index.html`. Keep using the same browser profile and app address to access your saved progress. If Quick Quiz 1 is empty, choose **Settings → Manual vocabulary management → Quick Quiz 1 → Restore Quick Quiz 1 starter words** to add its 11 starter entries.

VocaTech I is built for **phones, tablets, and desktop computers** from the same file. It shows a single-row header on wide screens, a two-row header on tablets, and a fixed bottom tab bar with bottom-sheet dialogs and stacked cards on phones. When served over `http://localhost` or HTTPS it also installs as a standalone app and launches offline; the single HTML file still works on its own (including `file://`).

> **Renamed from VocaTech:** The project folder, website branding, built app, download names, and documentation now use **VocaTech I**. Existing browser progress is preserved because the local storage key stays `vocatech_data_v2`, and backups exported by the earlier `VocaTech` app name still import normally.

## Architecture

| Component | Responsibility |
| --- | --- |
| Browser | Vanilla HTML, CSS and JavaScript. `src/book.js` provides the catalog, `src/core.js` handles study logic and `src/app.js` runs the interface. Typing works locally without a network request per character. |
| Local saves | `localStorage` holds guest data and separate encrypted account records. `src/offline.js` mirrors account snapshots in IndexedDB. `src/sw.js` caches the application files for offline launch. |
| Supabase Auth | `src/auth.js` uses the bundled client for invitation codes, sign-in, sessions and password recovery. Two server-side Edge Functions unlock an account's local data and handle verified self-deletion. |
| Supabase PostgreSQL | Stores the shared read-only catalog and private learner records. `src/sync.js` exchanges changes; `src/migration.js` handles reviewed transfers. Both use authenticated database functions (RPCs). |
| Cloudflare Pages | Serves the static site over HTTPS. The browser connects directly to Supabase. Pages needs no application server or database password. |

The catalog has 893 distinct headwords in 899 numbered positions. A visible word ID, its original book position and the database UUID serve different purposes. Preserve all three when moving existing data.

## Run locally

Run commands from **`VocaTech-I/`**, the folder containing `build.mjs`. From its parent, run `cd VocaTech-I` once. No Supabase or Cloudflare account is needed for guest development. Use Node.js 22 for the examples. The ordinary build uses the bundled SDK and needs no `npm install`.

**Quick start with Python 3** (Linux/macOS):

```sh
node build.mjs
python3 -m http.server 8765 --bind 127.0.0.1 --directory dist
```

Leave the terminal open. Visit the address below, select a quiz and start practice. After editing `src/`, rerun the build in another terminal. For an installed standalone release, increment `CACHE_NAME` in `src/sw.js` before rebuilding so browsers replace the cached files. The Pages build calculates its own version from the output.

Recommended everyday address (stable origin for browser storage):

**http://localhost:8765/VocaTech%20I.html**

**Windows alternative:** start the included local-only server from the project folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\serve.ps1
```

Then open **http://localhost:8765/VocaTech%20I.html** in your browser (or run `start http://localhost:8765/VocaTech%20I.html`). The PowerShell server also serves the app at `http://localhost:8765/`. The Python server lists files there. Press `Ctrl+C` in the server window to stop either server.

Alternatives:

- If your Python 3 executable is named `python`: `python -m http.server 8765 --bind 127.0.0.1 --directory dist`.
- Direct file fallback in Windows Command Prompt: `start "" "dist\VocaTech I.html"`. This works offline, but browsers can treat `file://` storage less consistently than a fixed `localhost` origin — use the localhost address for everyday use.

Rebuild the standalone file and copy the optional install/offline assets after editing anything in `src/`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\build.ps1
```

or, on any platform with Node.js 18+:

```bash
node build.mjs
```

Both builds produce `dist/VocaTech I.html` plus `auth-sdk.js`, `manifest.webmanifest`, `sw.js`, `icon.svg`, and `icons/`. Serve the complete folder for offline launch and account support. The HTML file alone supports standalone guest study.

For the full app experience — install prompt, standalone window and offline launch — serve `dist/` over localhost or HTTPS. Installation depends on browser support. Opening the HTML file directly always selects guest mode.

## Accounts and synchronization

1. **Manual — administrator:** configure the [Supabase project](#supabase-setup) and invite the learner under **Authentication → Users → Invite user**.
2. **Manual — learner:** on the configured site, open **Settings → Account → Accept invitation**. Enter the invited email, emailed code and new password twice. Sign in normally afterward. Use **Forgot password?** and **Enter reset code** for recovery.
3. Check the displayed account. A new account starts with the book. If you have existing progress, follow the transfer steps below first. Otherwise choose **Sync now** and confirm on **each** device you want to connect.
4. Wait for **Synced · Server revision …** before switching devices. While open, the app checks after edits, on reconnect, on focus and about every 30 seconds. Repeated focus checks are limited. Pause or finish practice and close edit dialogs to let sync proceed.

The app downloads changes since the last confirmed revision and compares them with local edits. It saves outgoing batches before sending them so retries can use the same request. Completed sessions sync across devices; paused practice and text size are device-specific. Signing out returns to guest study. Sign out before sharing a device.

**Conflict?** Export JSON first. Review both versions under **Account** and choose explicitly. For two new words with the same ID, **Keep both** can renumber the local word. A deleted cloud ID stays deleted. See [sync rules and recovery](supabase/SYNC.md).

## Move an existing library to the cloud

This is a learner action, separate from the administrator's database migrations. Keep the original browser profile and files until you have checked the destination.

1. Finish active practice and pending sync. Open **Settings → Move existing study data to the cloud**. Choose guest data, the signed-in workspace, a restore point or a JSON file. If changing addresses or browsers, export JSON at the old address first.
2. Choose **Download source JSON** and store it privately. Sign in to the intended account and choose **Validate & preview**.
3. Check the destination email, counts and proposed changes. Use **Download cloud backup** before changing an existing cloud library. Cancel if the preview is unexpected.
4. Choose **Confirm migration** only after reviewing the changes. If the destination changed since preview, review it again. Wait for the cloud readback and **Download verification report**. Keep both backups.
5. Enable **Sync now** separately on a new device. If interrupted, follow [migration recovery](supabase/MIGRATION.md#interruption-and-recovery) before attempting another transfer.

### Offline study and recovery

Open the app online once and check **Settings → Install & offline** for shell readiness. For account study, sign in before going offline and keep that session open. The offline banner follows the browser's connectivity signal. New sign-ins and password changes require a connection. Signed-in users can enable [cloud synchronization](supabase/SYNC.md) under **Settings → Account → Sync now** on each device. Guest study stays local.

- The existing guest and account `localStorage` records remain the primary saves. They support synchronous practice checkpoints, including a partially typed word. Use **Resume session** after interruption. Guest records stay out of the account queue.
- Signed-in study saves include a pending change ID inside the encrypted snapshot. IndexedDB (`vocatech-offline`, store `pending`) keeps the latest encrypted snapshot per account, including the last confirmed checkpoint and any outstanding request. Offline edits accumulate locally; the app derives bounded batches of operations and saves each exact request before sending it. An interrupted secondary write is repaired from the primary save on startup. If the primary record is missing, the app can recover the last mirrored copy after validating it with the same account key. A damaged or mismatched encrypted record remains locked.
- App updates replace only versioned shell caches. Keep the HTML, Auth SDK, manifest and icons available together and increment the cache version for each release. A failed required download prevents activation of the incomplete shell. The service worker has no access to the application’s study records through its cache cleanup.
- If IndexedDB is unavailable, the primary save still contains pending changes. If a primary save fails, keep the tab open, **export JSON immediately**, free space if needed and retry in Settings. A conflicting save from another tab requires exporting the unsaved work and reconciling it manually. Browser storage can be cleared or evicted. Keep independent backups. JSON exports remain version 2 and exclude pending metadata, keys and login sessions.

## What is inside

- **Practice** — continuous typing. Default mode is **Word + Sentence**: the word, one space, and the complete example sentence are one prompt. When the entire prompt matches exactly (including punctuation), the input clears and the next item appears immediately — no Enter or click. Words with no sentence use just the word.
  - Secondary modes: **Words Only**, **Definitions**, **Sentences Only**, and **Recall from clue** (press Enter to submit).
  - **Story** — select Quick Quiz 1–86, choose **Story**, and press **Start quiz**. Type the whole story including punctuation. Bold highlights quiz words. The title and formatting are excluded from the target. Each quiz has one fixed story, including any words you have archived. Progress counts the words in the story. A typo lets you retry the story without adding entries to Review missed. Single-word, missed-word and archive practice use Word + Sentence when Story is selected.
  - Book entries use their story sentence for **Word + Sentence**, **Sentences Only**, and mastery. The listed headword stays first in combined prompts even when the story uses another form. Editable examples stay separate. A partially typed prompt from an older version keeps its previous example until you finish that item.
  - **Accuracy is shown before WPM.** Backspace fixes text, but a corrected typo still counts against typing accuracy. Accuracy is displayed to one decimal place, so a single corrected typo is visible (for example `99.9%` rather than rounding to `100%`). In **Recall from clue**, answers are judged on Enter (case-insensitive): each submitted attempt counts as one word, so wrong attempts lower accuracy and correct answers raise it.
  - **Pause and resume** — **Pause** saves the unfinished session (quiz, mode, remaining queue, current word, partially typed input, stats, and unique missed list) as a paused snapshot in local storage. Leaving Practice, closing, or reloading the tab saves it automatically. Paused and closed time is excluded from session duration and WPM, completed words are never counted twice, and history is recorded only when the session finishes. **Resume** continues exactly where you left off; **Discard** clears the paused session. While a session is active or paused, quiz/mode/Start/Review controls stay locked until you resume or discard.
  - **Retry this session’s mistakes** — when a session ends with missed words, the summary shows **Retry This Session’s Mistakes (N)**. It practises each missed word from that session once (even if you later corrected it), in the same practice mode, saved separately as `MISTAKES` in history. It never replaces or clears the **Review missed** queue.
  - **Recall accepted spellings** — each word can store optional accepted spellings (for example `centre` → `center`). In **Recall from clue**, the main spelling or any saved variant is accepted ignoring case and surrounding spaces. Exact-match typing modes and the zero-typo mastery check still require the main spelling.
  - **Missing meaning / missing example filters** — in Search, **Missing meaning** and **Missing example** find incomplete entries across all quizzes, even while another quiz is selected. Blank or whitespace-only fields count as missing, both filters combine with AND, and direct **Edit** refreshes the results without clearing your selected filters. **Clear** resets the search and filters and restores the normal quiz list.
  - Typos are highlighted as you type and collected as *missed words* until you type that word cleanly. **Review missed** practises them; each vocabulary row also has **Practise** for a single word.
- **Search** finds active and mastered words by spelling, meaning, exact word ID, synonym, antonym or personal note. Filter by quiz, part of speech (including **Unassigned**) or mastery level, with or without a search term. The same filters are available in Mastered Archive. **Open in quiz** highlights the original entry without changing its ID or progress.
- **Vocabulary** contains all 899 numbered entries in Quick Quizzes 1–86. Select a quiz and open a word for its study details, dictionary sources and practice controls. Personal entries follow the numbered words.
  - Meanings and examples are original study material or existing saved text. Quick Quiz 1 includes a Cambridge-sourced usage sentence for all 11 starter words. Dictionary links are for independent reference. The upgrade fills blank book fields once, and existing blank Quick Quiz 1 examples or usage sentences are backfilled once without overwriting saved text.
  - Open **Memory story** to read the quiz story and **Dictionary-checked usage** for selected notes and citations. The 86 stories, 899 typing rows and 26 notes in `Vocabulary-Index.md` are bundled for offline use in `src/book.js`. Each numbered entry has Cambridge, Oxford and Wiktionary lookup links, which require internet access. Direct citations identify the entries checked. Open **About the vocabulary and dictionary sources** for the source notes.
  - Existing words are matched within each quiz. IDs, progress, personal notes and custom quiz memberships are preserved. The one-time import keeps entries deleted after the upgrade from coming back.
- **Settings → Manual vocabulary management** contains the entry form, bulk paste and word editor.
  - **Quick add** shows the next word ID and the name of the selected quiz. For example, `QZ2- 1 · Quick Quiz 2` means the next word will be entry 1 in Quick Quiz 2. The number follows the highest saved ID in that quiz, including mastered words. The quiz selector and **Entry category** stay in sync.
  - In v1.2, **New category** creates the next quiz after the highest existing number, starting at QZ87. Give it an optional name. **Rename category** changes the display name while keeping the quiz ID and word numbers. Clear the name to return to the default label. Category names and words are saved in your JSON backup.
  - In Settings, use **Alt+N** to focus Word. **Enter** in a single-line field and **Ctrl+Enter** or **Cmd+Enter** in a field or notes run **Save & Add Next** and return focus to Word. Click **Add & practise** to practise immediately. In the Edit dialog, **Ctrl+Enter** or **Cmd+Enter** saves changes. A duplicate warning identifies the existing entry in this quiz. A separate hint lists other quizzes that already contain the word.
  - Meaning, example sentence, usage sentence, synonyms, antonyms and personal notes are optional. Separate related words with commas. The notes field accepts multiple lines. Only accepted spellings count as alternative answers in Recall.
  - **Part of speech** is optional in Quick add, Add & practise, and Edit. Choose any combination of Noun, Pronoun, Adjective, Verb, Adverb, Preposition, Conjunction, and Interjection. Uncheck every option to clear a word’s labels. Bulk paste keeps the existing formats and leaves labels blank.
  - If you have a paused session, you can still add and edit words in any quiz. **Add & practise** saves the new word. Resume or discard the paused session before starting another practice session.
  - **Bulk paste** accepts comma-separated words, one word per line, or `word | meaning | example`. **Preview words** shows which entries will be saved, which lack optional details, and which will be skipped because of a missing word or duplicate. **Back to editing** keeps your text. Confirm with **Add words** to save the reviewed list.
  - IDs use the quiz's own numbering: `QZ1- 1`, `QZ2- 1`, etc. Editing, archiving, and restoring never renumber an entry.
  - **Mastery** starts the mastery check. A pass requires an exact match with **zero typos during that attempt**, even if a typo was corrected; pasting/dropping is blocked. Failed tries never erase earlier passes. Progress is saved after each pass as 0/3, 1/3, or 2/3. Ordinary practice never counts toward mastery.
  - The third clean pass moves the word automatically to **Mastered Archive**, keeping its quiz, number, meaning, example, and usage sentence. **Restore to practice** brings it back with its original ID and resets mastery passes to 0/3.
  - **Settings → Manual vocabulary management → Delete word** removes the word and its details, mastery and missed-word record after confirmation. All other entries keep their IDs. A backup or local restore point saved before deletion may still contain the word.
- **Mastered Archive** — words grouped by quiz. **Practise mastered words** starts practice for all archived words or just one quiz without restoring anything: archived status, mastery passes, quiz assignments, and IDs stay unchanged. **Restore to practice** still returns a word with its original ID and 0/3 passes. **Download archive (.docx)** generates a real, editable Word document (ZIP + OOXML parts) grouped by quiz, sorted numerically, with quiz ID, word, meaning, example, and usage sentence (when saved). Exporting does not modify the archive. Restored words disappear from the next export.
- **Progress** — live 12-hour clock (AM/PM), native date picker, monthly activity calendar heatmap, 14-day words-typed and accuracy line graphs, recent-session table, past analysis, and a prediction card based on your 7-day pace and 14-day linear trend. Session history keeps its stored 24-hour timestamps.
- **Settings** — one screen with clearly labeled sections:
  - **Show parts of speech** in Appearance starts on. Turn it off to hide the labels in Vocabulary, search results, and Mastered Archive. Both the selections and the setting are saved locally and included in JSON backups. Dictionary labels appear automatically for recognized words.
  - **Appearance** — **Light**, **Dark**, **Sepia**, or **System Default**. The choice applies immediately to every screen (including graphs) and is remembered across sessions. **System Default** follows the device's light/dark setting and updates when that setting changes. **Sepia** uses warm paper tones for comfortable reading.
  - **Practice Preferences** — the default quiz (the 86 built-in quizzes, your custom categories and Other words) and default practice mode, kept in sync with the Practice and Vocabulary selectors.
  - **Data Management** — **Export JSON backup**, **Import backup** (with validation summary and replace confirmation), and **Clear All Stats**. Clear All Stats explains what will be reset, asks for confirmation, and clears practice history/sessions, accuracy and WPM averages, words-typed and today totals, streak, calendar activity, graphs, pace predictions, and missed-word counts. Saved words, meanings/examples/usage sentences, mastery progress, Mastered Archive entries, and preferences (including the active theme) are kept.

## Modern app experience

- **Responsive layouts for every device** — wide desktop screens get a single-row header; tablets wrap the tabs onto a second row; phones switch to a fixed six-tab bottom bar, bottom-sheet dialogs, a single-column practice layout, and stacked history cards (no sideways scrolling). Touch targets are at least 44 px, mobile inputs use a 16 px font so iOS does not zoom on focus, safe-area insets are respected on notched phones, and animations are reduced automatically when the device asks for reduced motion.
- **Command palette** — press **Ctrl+K** (Windows/Linux) or **Cmd+K** (macOS), press **`/`** while not typing in a field, or use the header **Jump to…** button. Search or arrow through views, every quiz (**Start quiz** / **Open in Vocabulary**), theme changes, JSON/DOCX exports, restore points, install, and keyboard help. **Enter** runs the highlighted command; **Esc**, the backdrop, or the header button closes it and returns focus. The current view, quiz, and practice state are used, so starting a quiz from the palette behaves exactly like pressing Start.
- **Keyboard shortcuts & help** — **Settings → Keyboard shortcuts** (or the palette command) opens a reference for `Ctrl/Cmd+K`, `/`, `Alt+N` (Quick add word), `Enter`, `Ctrl/Cmd+Enter`, and `Esc`.
- **Text size control** — **Settings → Appearance → Text size** offers **A−**, **A** (reset), and **A+** to scale the whole interface from 92% to 116%. The choice stays on this device under `vocatech_ui_v1` for guests or `vocatech_ui_v1:{userId}` for an account. It never changes your quiz data or JSON backups.
- **Installable app & offline shell** — when the browser offers installation, an **Install app** button appears in the header and in **Settings → Install & offline**; iPhone/iPad users get **How to install** guidance (Share → Add to Home Screen). The service worker (`sw.js`) caches the app shell and icons so the app opens and works offline after the first successful installation on localhost or HTTPS. The status badge shows **Local only**, **Offline ready**, or **Installed app**. The shell cache contains no personal vocabulary data. Guest study stays local unless you choose to transfer it. Account sync and confirmed migrations send study data to Supabase.
- **Deep-linkable views** — every view has a direct link such as `VocaTech I.html#progress`, `#settings`, `#archive`, `#search`, `#practice`, or `#vocabulary`, and `?view=progress` works too. The address hash updates as you navigate so links can be shared or bookmarked, and Back/Forward move between views. Installed app shortcuts jump straight to Practice, Vocabulary, or Progress.
- **Screen wake lock during sessions** — while a practice session is active or paused, VocaTech I asks the Wake Lock API (where supported) to keep the screen awake. The lock is released when you finish, discard, leave practice, or close the tab, and re-acquired when the tab becomes visible again.
- **Themes everywhere** — Light, Dark, Sepia, and System Default recolor the interface, cards, calendar, graphs, bottom navigation, command palette, and modals; the browser theme-color also follows the active theme.

## Where data is stored

Your guest vocabulary and progress use the browser `localStorage` key **`vocatech_data_v2`**. Signed-in study, restore points and text size use separate encrypted records per learner. The account key is available with the active session for offline use. Signing out removes that local key and leaves the encrypted study copy. A deleted account cannot sign back in to unlock it. Local encryption does not provide end-to-end encryption of cloud records. See [account storage and key setup](supabase/AUTH.md#independent-learner-storage-phase-6).

**Export before switching profiles, clearing browser data or deleting an account.** JSON exports include only the selected workspace's study state. They exclude text size, authentication sessions and recovery copies. Both JSON and DOCX downloads are unencrypted. Keep them in private, backed-up storage.

**Settings → Data Management → Local restore point** holds one previous copy per workspace (`vocatech_restore_v2` for guests, `vocatech_restore_v2:{userId}` for accounts). Use **Save restore point** to create one manually. A successful import or restore puts your previous data in that slot. To reverse the local replacement, choose **Restore previous data**. If validation or saving fails, your current data stays in place. **Download unreadable data** lets you keep a copy of damaged data when available. Clearing browser storage removes both copies, so keep a separate JSON export.

If browser storage is blocked or full, a clear warning banner appears. The app keeps working in memory, but changes will not survive a reload — use **Export JSON backup** right away.

## Move data to another browser or computer

**Choose the right operation.** Use [migration](#move-an-existing-library-to-the-cloud) to preview changes to an existing cloud library. The following JSON procedure **replaces the selected workspace**. If sync is enabled, vocabulary changes, including removals, propagate to other devices. Completed cloud sessions are retained. Export the destination first.

1. In **Settings → Data Management** (or **Mastered Archive**), choose **Export JSON backup**. A file like `VocaTech I_Backup_YYYY-MM-DD.json` downloads.
2. Open VocaTech I in the other browser or on the other computer. Check whether the destination is guest study or the intended signed-in account.
3. In **Settings → Data Management** (or **Mastered Archive**), choose **Import backup**, pick the JSON file, review the validation summary, and confirm. VocaTech I validates the whole backup before changing anything and asks before replacing existing data. The imported theme and preferences apply immediately.

To move the app itself, copy `dist/VocaTech I.html` for guest study. For the PowerShell server, copy the complete `dist/` directory and place `serve.ps1` alongside that directory. Your study data travels through the JSON backup or sync.

`.docx` archive downloads are named `VocaTech I_Mastered_Archive.docx`. These are editable reading documents. Use JSON for restoration.

## Backup formats verified

- **VocaTech I v2 backup** — `{ "app": "VocaTech I", "format": "vocatech-backup", "version": 2, "exportedAt": "...", "data": { ... } }`. Round-trip preserves quizzes, IDs, archive, mastery passes, missed words, settings, and history. Backups exported before the rename with `"app": "VocaTech"` are still accepted and restore identically.
- **Raw VocaTech I v2 state** — an object with `version: 2` and `quizzes` (all 86 slots + `OTHER` are recreated if missing).
- **Legacy VocabType flat backups** — objects with `words`, `vocabulary`, `items`, or `entries` arrays (also plain arrays of words). Words without a valid quiz ID go to **Other words**. Alternate field names (`term`/`text`, `definition`/`def`, `sentence`/`exampleSentence`) are mapped.
- **Legacy recycle-bin data** — entries still in `recycleBin`, `recycle_bin`, `trash`, `deleted`, `deletedWords`, or `bin` (array or `{ items: [...] }`) are recovered as **active** words with 0/3 passes in their original quiz, or in Other words if unassigned.
- **Quick Quiz 1 protection** — when a legacy backup contains no Quick Quiz 1 entries, the current Quick Quiz 1 stays intact. If the legacy backup carries its own Quick Quiz 1 entries, those are kept.
- Rejected without changing data: invalid JSON, non-objects, unrecognised objects, current backups without quiz data, and backups claiming a newer version than 2.

## Supabase setup

**Manual — project owner only, after content approval.** For local test accounts, skip to [Tests](#tests). For a hosted installation, use a separate development project first. The [database guide](supabase/README.md) and [authentication guide](supabase/AUTH.md) give the full commands and required permissions.

1. **Choose the app address.** Use a dedicated HTTPS site for hosting. The **origin** consists of scheme, hostname and optional port, such as `https://study.example.org`. The **Site URL** is the full page address, such as `https://study.example.org/`. For the standalone development server use origin `http://localhost:8765` and Site URL `http://localhost:8765/VocaTech%20I.html`.
2. **Create an empty Supabase project** with PostgreSQL 17 where available. Expose only `public` for this app's Data API. Keep `vocatech_private` unexposed. Back up any existing database before changing it.
3. **Configure hosted Auth manually.** Enable email/password and email confirmation. Disable public signup, anonymous login and unused providers. Set a minimum password length of 12. Restrict redirects to approved URLs, set the Site URL, configure SMTP and copy [invite](supabase/templates/invite.html) and [recovery](supabase/templates/recovery.html) templates into Auth. Both emails must include the `{{ .Token }}` code. Review token expiry, refresh rotation, email cooldown and rate limits against [config.toml](supabase/config.toml). That file configures the local CLI; hosted settings require separate verification.
4. **Review database migrations** using the [linked-project procedure](supabase/README.md#hosted-development-setup--account-owner-action-required). With the Supabase CLI, log in, link the intended project, inspect `supabase migration list --linked`, then run `supabase db push --linked --dry-run`. Stop if the project or pending versions differ from expectations. Only after approval, `supabase db push --linked` applies the changes. Recheck the migration list.
5. **Configure server secrets in Supabase Edge Functions.** Set `VOCATECH_APP_ORIGIN` to the exact origin without a path or trailing slash. For a new installation generate `VOCATECH_STUDY_SECRET` from 32 cryptographically random bytes encoded as 64 lowercase hex digits. Back it up securely. Keep the existing secret across releases; losing it can lock learners out of their local copies. After checking the linked project, deploy with `supabase functions deploy study-key` and `supabase functions deploy delete-account`. Both handlers verify credentials themselves. See [function setup](supabase/AUTH.md#deploy-self-deletion).
6. **Connect the client.** For standalone development, set `url` and `publishableKey` in [src/auth-config.js](src/auth-config.js), rebuild and serve the full `dist/` folder. For Pages use the build variables below instead. Only the HTTPS Supabase project origin and `sb_publishable_…` key belong in the browser. Keep server secrets, database credentials and admin keys out of both builds.
7. **Verify before inviting learners.** With disposable accounts, check invitation, reset, sign-in, isolation, sync, offline launch and deletion. Check that public signup fails. See the [security assessment](SECURITY.md) for hosted checks and limitations.

### Database migrations and Row Level Security

The seven [SQL migrations](supabase/migrations/) run in filename order: shared library, learner tables, account operations, catalog seed, sync, existing-data migration and live-session enforcement. Apply each once. Use a new forward migration for later changes.

Row Level Security (RLS) lets PostgreSQL check access for each row. Anyone can read the three shared catalog tables. Ordinary clients cannot write to them. Private access requires a live, matching Auth session and the correct learner ID. The browser requests writes through database functions that use the restricted `vocatech_writer` role. Receipts have no direct client access. Never grant browser roles access to managed Auth tables to resolve a permissions error.

Test with two ordinary sessions: each must see only its own private data, neither may edit the shared catalog, and a revoked session must lose private access. Administrator queries can bypass RLS. See the [access matrix](supabase/README.md#access-model).

## Cloudflare Pages and rollback

**Local preparation:** `node build.mjs --pages` creates `pages-dist/` without uploading it. The [Wrangler configuration](wrangler.jsonc) points to that folder. Both variables below unset produce a guest-only build. Set both in the build environment for accounts, then rebuild. Pages ignores `src/auth-config.js`.

| Build variable | Value |
| --- | --- |
| `VOCATECH_SUPABASE_URL` | Supabase HTTPS project origin, without a trailing slash |
| `VOCATECH_SUPABASE_PUBLISHABLE_KEY` | Public key starting with `sb_publishable_` |

**Local HTTPS preview:** after building, run `npx --yes wrangler@4.176.0 pages dev --ip 127.0.0.1 --port 8794 --local-protocol https` and open `https://127.0.0.1:8794/`. See [local certificate and test instructions](DEPLOYMENT.md#local-verification-without-publishing). Stop the server with `Ctrl+C` before running the Pages tests.

**Manual — release owner, only after approval:** follow the [Direct Upload instructions](DEPLOYMENT.md#manual-release--only-after-approval). Reserve the canonical domain before configuring Auth. Use the repository root, no framework preset, build command `node build.mjs --pages` and output `pages-dist`. Save the previous deployment ID and tested artifact. Publish only `pages-dist/`. Verify HTTPS, security headers, the build mode, account isolation, saved data and offline launch. Leave automatic deployments disabled.

**Manual rollback:** pause releases and export pending learner data. In Cloudflare **Workers & Pages → project → Deployments**, choose the last compatible production deployment and **Rollback to this deployment**. Reopen online on the same origin, allow the worker to update and recheck offline launch. A Pages rollback restores static files only. Check Edge Functions separately. For a failed SQL migration, inspect the recorded versions and prepare a reviewed forward fix. Preserve site data, RLS, the database and the study secret. See [rollback details](DEPLOYMENT.md#rollback).

## Tests

### Local automated checks

Use a clean development copy with blank `src/auth-config.js` and both Pages variables unset. Commands below run from `VocaTech-I/`. The first group needs only Node.js:

```sh
node build.mjs
node build.mjs --pages
node tests/test_book.cjs
node supabase/catalog.mjs
```

The next group targets Linux with Node.js 22, npm, Chrome, Bash, Podman, `unzip` and LibreOffice. Set `CHROME_BIN` if Chrome is outside `/usr/bin/google-chrome`. The first run may download npm packages and container images. `npm ci` installs tools under `tools/auth/`. No hosted credentials are required.

```sh
npm --prefix tools/auth ci
node tools/auth/features-test.mjs
node tools/auth/features-test.mjs --bench
bash supabase/tests/local-postgres.sh
npm --prefix tools/auth test
npm --prefix tools/auth test -- --security
npm --prefix tools/auth test -- --sync
npm --prefix tools/auth test -- --migration
npm --prefix tools/auth test -- --performance
npm --prefix tools/auth audit --audit-level=low
npm exec --yes --package=wrangler@4.176.0 -- node tools/auth/pages-test.mjs
```

The feature suite runs the current reader and six practice modes, checks downloads and uses LibreOffice for DOCX. `--bench` measures startup and typing with desktop and throttled phone emulation. The database harness tests migrations and RLS in disposable PostgreSQL. The npm suites use disposable accounts, local email capture and browser profiles. `--performance` checks sync requests and encrypted checkpoints. Pages tests use port 8794 and check installation, offline access, cache replacement and rollback.

**Manual follow-up:** verify real devices, hosted email, rate limits, gateway behavior and production settings independently. The historical `tests/browser_e2e.js` expects the old 11-word setup and recorded 12 failures in Phase 13. Use `tests/reader_e2e.js` through the current feature suite for the 899-entry edition.

### Windows and optional desktop checks

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\run_tests.ps1
```

This rebuilds `dist/VocaTech I.html`, then runs:

- `tests/test_core.js` under Windows Script Host (`cscript`), covering the 86 quiz slots, Quick Quiz 1 order/IDs, numbering, duplicate checks, editing, bulk paste, prompt/accuracy behaviour, 3-pass mastery with reload persistence, archive/restore, archive grouping/sorting, `.docx` bytes, JSON round-trip and invalid imports, legacy `VocaTech` app-name and VocabType imports/recycle-bin recovery, statistics, calendar matrix, prediction, theme preference defaults/normalization/round-trip (including Sepia), permanent word deletion (including archived words and associated missed data, with IDs preserved), and Clear All Stats (statistics reset; words, mastery, archive, and preferences kept).
- `.NET` ZIP/XML validation of the generated `.docx` files (`tests/out/archive.docx` and `tests/out/archive_after_restore.docx`), including the `VocaTech I - Mastered Archive` document title.
- Static checks on the default guest build for inline application assets, account request boundaries, required UI hooks, and README content (including the VocaTech I name and localhost URL). The separate [Auth test suite](supabase/AUTH.md) exercises the configured build.
- `tests/check_ids.ps1` — verifies every element ID referenced by `src/app.js` (including modal IDs) exists in `src/index.html` or generated modal markup, with no duplicate static IDs.

For a quick cross-platform core check, run `node tests/test_book.cjs`. The responsive layouts, command palette, keyboard shortcuts, text-size control, install flow, service-worker offline reload, deep links, and PWA assets were also exercised in headless Chrome at desktop (1241–1920 px), tablet (768–1024 px), and phone widths (320, 375, 390 px).

An earlier build of the standalone app was exercised end-to-end in the in-app browser at `http://localhost:8765/VocaTech%20I.html`: quick add/bulk paste/edit, all five practice modes, auto-advance and typo highlighting, missed-word review, the three-pass mastery modal (including blocked paste, failed attempts, reload persistence and restore), real `.docx`/JSON downloads, legacy and v2 backup import with confirm/cancel, calendar/date filtering, graphs and prediction. `tests/check_browser_downloads.ps1` validates a downloaded archive `.docx` and JSON backup from the in-app browser's export cache (it is a manual follow-up helper, not part of `run_tests.ps1`).

Two optional real-application checks (they need Office or Chrome/Edge installed, so they are kept outside `run_tests.ps1`):

- **Real Microsoft Word check** — `powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\check_word.ps1` opens `tests/out/archive.docx` through Word COM, verifies it is an unprotected editable document with the `VocaTech I - Mastered Archive` title, expected quiz groups in numeric order and word/meaning/example content (including unescaped special characters, and excluding active words), inserts an edit in memory and undoes it, and confirms closing without saving leaves the generated file byte-identical.
- **Browser reader checks** — Run `tests/check_browser_e2e.ps1` on Windows to exercise the reader, Settings entry, bulk paste, editing and practice in a fresh profile. The earlier interface suite is retained in `tests/browser_e2e.js`. Run `node tests/test_book.cjs` for the index and upgrade checks.

An earlier build passed both optional checks with Microsoft Word 16.0 and headless Chrome 159 / Edge 159 (216 in-page checks per browser, 0 failures). The real Word check opens the generated archive as an unprotected editable document, accepts an in-memory edit, and confirms the generated file on disk is unchanged.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| My progress looks empty | Return to the original profile, URL and account. `localhost`, `127.0.0.1`, different ports and `file://` can have separate storage. Export there before moving. |
| Account controls are missing | Check for a guest-only build, `file://`, missing `auth-sdk.js` or stale cached files. Check the right configuration source for your build, rebuild and reopen online. |
| Invitation or reset code missing | Ask the administrator to check the email, SMTP delivery, token templates, cooldown and expiry. Request a fresh code if needed. Never share the code. |
| Account workspace locked or function returns 403 | Check connectivity, the exact allowed origin, deployed functions and session. Retry with the same account. Have the administrator verify the original study secret. Preserve browser storage. |
| Sync stays pending | Pause practice, close edit dialogs, check local save warnings and reconnect. Review conflicts, then choose **Sync now**. Wait for the server revision. |
| Storage warning or failed import | Keep the tab open, export JSON immediately, free space and retry. Preserve the original backup and inspect the validation message. |
| Old version or offline launch fails | Open online, check **Settings → Install & offline**, verify the full release and allow the worker to update. Disable HTML rewriting on Pages. Avoid clearing site data. |
| Database permission or migration error | Stop. Check the linked project, migration history, session and [required permissions](supabase/README.md#files-and-order). Keep RLS enabled. |

## Project files

- Project folder: `VocaTech-I/`. The app was renamed from `VocaTech` to `VocaTech I`.
- `src/book.js`, `Vocabulary-Index.md` — bundled vocabulary and its source index.
- `src/auth.js`, `src/auth-config.js`, `src/auth-sdk.js`, `src/offline.js`, `src/sync.js`, `src/migration.js` — account, storage and transfer code.
- `supabase/` — database migrations, functions, templates, local configuration, tests and setup guides.
- `tools/auth/` — SDK bundling and browser integration tests. `tools/pages/build.mjs` generates the Pages release in `pages-dist/`.
- `src/index.html`, `src/style.css`, `src/core.js`, `src/app.js` — editable source.
- `src/manifest.webmanifest`, `src/sw.js`, `src/icon.svg`, `src/icons/` — installable PWA manifest, service worker, and app icons (copied to `dist/` by both builds).
- `dist/VocaTech I.html` — standalone built app (usable alone).
- `build.ps1` — Windows PowerShell rebuild of the standalone app and PWA companions.
- `build.mjs` — cross-platform Node.js build with the same output.
- `serve.ps1` — optional local-only static server on `http://localhost:8765` with MIME types for the PWA assets.
- `tests/` — polyfills, core test suite, PowerShell test runner, real-browser E2E (`browser_e2e.js`, `check_browser_e2e.ps1`), real Word DOCX check (`check_word.ps1`), and browser download check (`check_browser_downloads.ps1`).
- `README.md` — this file.
