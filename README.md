# VocaTech I

VocaTech I is a local-first vocabulary typing app for **Word Smart I**. It helps you improve typing speed and accuracy while studying vocabulary. It is plain HTML, CSS, and JavaScript — no CDN, no account, no analytics, no backend, and no network calls at runtime.

The standalone app is **`dist/VocaTech I.html`**. Everything needed to run is inside that one file. The editable app also runs directly from `src/index.html`. Keep using the same browser and app address to access your saved progress. If Quick Quiz 1 is empty, choose **Settings → Manual vocabulary management → Quick Quiz 1 → Restore Quick Quiz 1 starter words** to add its 11 starter entries.

VocaTech I is built for **phones, tablets, and desktop computers** from the same file. It shows a single-row header on wide screens, a two-row header on tablets, and a fixed bottom tab bar with bottom-sheet dialogs and stacked cards on phones. When served over `http://localhost` or HTTPS it also installs as a standalone app and launches offline; the single HTML file still works on its own (including `file://`).

> **Renamed from VocaTech:** The project folder, website branding, built app, download names, and documentation now use **VocaTech I**. Existing browser progress is preserved because the local storage key stays `vocatech_data_v2`, and backups exported by the earlier `VocaTech` app name still import normally.

## Run locally

Recommended everyday address (stable origin for browser storage):

**http://localhost:8765/VocaTech%20I.html**

From this project folder (`VocaTech I`), start the tiny local-only server included with the project:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\serve.ps1
```

Then open **http://localhost:8765/VocaTech%20I.html** in your browser (or run `start http://localhost:8765/VocaTech%20I.html`). Opening `http://localhost:8765/` also loads the app. Press `Ctrl+C` in the server window to stop it.

Alternatives:

- If you have Python: `python -m http.server 8765 --directory dist`, then open `http://localhost:8765/VocaTech%20I.html`.
- Direct file fallback: `start "" "dist\VocaTech I.html"`. This works offline, but browsers can treat `file://` storage less consistently than a fixed `localhost` origin — use the localhost address for everyday use.

Rebuild the standalone file and copy the optional install/offline assets after editing anything in `src/`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\build.ps1
```

or, on any platform with Node.js 18+:

```bash
node build.mjs
```

Both builds produce `dist/VocaTech I.html` plus the PWA companions in `dist/` (`manifest.webmanifest`, `sw.js`, `icon.svg`, and `icons/`). The HTML file remains fully usable if you copy it by itself; the companions only add install and offline support over `http://localhost` or HTTPS.

For the full app experience — install prompt, standalone window, and offline launch — serve the `dist` folder over localhost (for example with `serve.ps1` or `python -m http.server 8765 --directory dist`) and open `http://localhost:8765/VocaTech%20I.html`. Double-clicking the HTML file works offline too, but browsers only allow service workers and install prompts on localhost or HTTPS.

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
- **Text size control** — **Settings → Appearance → Text size** offers **A−**, **A** (reset), and **A+** to scale the whole interface from 92% to 116%. The choice is saved on this device under the separate `vocatech_ui_v1` key and never changes your quiz data or JSON backups.
- **Installable app & offline shell** — when the browser offers installation, an **Install app** button appears in the header and in **Settings → Install & offline**; iPhone/iPad users get **How to install** guidance (Share → Add to Home Screen). The service worker (`sw.js`) caches the app shell and icons so the app opens and works offline after the first localhost/HTTPS visit. The status badge shows **Local only**, **Offline ready**, or **Installed app**. No study data leaves your device, and the cache contains no personal vocabulary data.
- **Deep-linkable views** — every view has a direct link such as `VocaTech I.html#progress`, `#settings`, `#archive`, `#search`, `#practice`, or `#vocabulary`, and `?view=progress` works too. The address hash updates as you navigate so links can be shared or bookmarked, and Back/Forward move between views. Installed app shortcuts jump straight to Practice, Vocabulary, or Progress.
- **Screen wake lock during sessions** — while a practice session is active or paused, VocaTech I asks the Wake Lock API (where supported) to keep the screen awake. The lock is released when you finish, discard, leave practice, or close the tab, and re-acquired when the tab becomes visible again.
- **Themes everywhere** — Light, Dark, Sepia, and System Default recolor the interface, cards, calendar, graphs, bottom navigation, command palette, and modals; the browser theme-color also follows the active theme.

## Where data is stored

Your current vocabulary and progress use the existing browser `localStorage` key **`vocatech_data_v2`**. Use the same browser profile and address to keep accessing your data. The app saves word IDs, quiz assignments, study details, parts of speech, accepted spellings, mastery, archive status, missed counts, paused practice, preferences and history. All of these travel with a JSON export. Device-only display preferences such as text size are kept separately in `vocatech_ui_v1` and are not part of backups.

**Settings → Data Management → Local restore point** can hold one previous copy under **`vocatech_restore_v2`**. Use **Save restore point** to create one manually. A successful import or restore puts your previous data in that slot. To reverse the replacement, choose **Restore previous data**. If validation or saving fails, your current data stays in place. **Download unreadable data** lets you keep a copy of damaged data when available. Clearing browser storage removes both copies, so keep a separate JSON export.

If browser storage is blocked or full, a clear warning banner appears. The app keeps working in memory, but changes will not survive a reload — use **Export JSON backup** right away.

## Move data to another browser or computer

1. In **Settings → Data Management** (or **Mastered Archive**), choose **Export JSON backup**. A file like `VocaTech I_Backup_YYYY-MM-DD.json` downloads.
2. Open VocaTech I in the other browser or on the other computer (use the same stable URL, or copy `dist/VocaTech I.html` and `serve.ps1`).
3. In **Settings → Data Management** (or **Mastered Archive**), choose **Import backup**, pick the JSON file, review the validation summary, and confirm. VocaTech I validates the whole backup before changing anything and asks before replacing existing data. The imported theme and preferences apply immediately.

To move the app itself, copy `dist/VocaTech I.html` (standalone) and optionally `serve.ps1`. Your study data travels through the JSON backup, not the HTML file.

`.docx` archive downloads are named `VocaTech I_Mastered_Archive.docx`.

## Backup formats verified

- **VocaTech I v2 backup** — `{ "app": "VocaTech I", "format": "vocatech-backup", "version": 2, "exportedAt": "...", "data": { ... } }`. Round-trip preserves quizzes, IDs, archive, mastery passes, missed words, settings, and history. Backups exported before the rename with `"app": "VocaTech"` are still accepted and restore identically.
- **Raw VocaTech I v2 state** — an object with `version: 2` and `quizzes` (all 86 slots + `OTHER` are recreated if missing).
- **Legacy VocabType flat backups** — objects with `words`, `vocabulary`, `items`, or `entries` arrays (also plain arrays of words). Words without a valid quiz ID go to **Other words**. Alternate field names (`term`/`text`, `definition`/`def`, `sentence`/`exampleSentence`) are mapped.
- **Legacy recycle-bin data** — entries still in `recycleBin`, `recycle_bin`, `trash`, `deleted`, `deletedWords`, or `bin` (array or `{ items: [...] }`) are recovered as **active** words with 0/3 passes in their original quiz, or in Other words if unassigned.
- **Quick Quiz 1 protection** — when a legacy backup contains no Quick Quiz 1 entries, the current Quick Quiz 1 stays intact. If the legacy backup carries its own Quick Quiz 1 entries, those are kept.
- Rejected without changing data: invalid JSON, non-objects, unrecognised objects, current backups without quiz data, and backups claiming a newer version than 2.

## Tests

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\run_tests.ps1
```

This rebuilds `dist/VocaTech I.html`, then runs:

- `tests/test_core.js` under Windows Script Host (`cscript`), covering the 86 quiz slots, Quick Quiz 1 order/IDs, numbering, duplicate checks, editing, bulk paste, prompt/accuracy behaviour, 3-pass mastery with reload persistence, archive/restore, archive grouping/sorting, `.docx` bytes, JSON round-trip and invalid imports, legacy `VocaTech` app-name and VocabType imports/recycle-bin recovery, statistics, calendar matrix, prediction, theme preference defaults/normalization/round-trip (including Sepia), permanent word deletion (including archived words and associated missed data, with IDs preserved), and Clear All Stats (statistics reset; words, mastery, archive, and preferences kept).
- `.NET` ZIP/XML validation of the generated `.docx` files (`tests/out/archive.docx` and `tests/out/archive_after_restore.docx`), including the `VocaTech I - Mastered Archive` document title.
- Static checks on `dist/VocaTech I.html` for inlined assets, no runtime network APIs, required UI hooks, and README content (including the VocaTech I name and localhost URL).
- `tests/check_ids.ps1` — verifies every element ID referenced by `src/app.js` (including modal IDs) exists in `src/index.html` or generated modal markup, with no duplicate static IDs.

For a quick cross-platform core check, run `node tests/test_book.cjs`. The responsive layouts, command palette, keyboard shortcuts, text-size control, install flow, service-worker offline reload, deep links, and PWA assets were also exercised in headless Chrome at desktop (1241–1920 px), tablet (768–1024 px), and phone widths (320, 375, 390 px).

An earlier build of the standalone app was exercised end-to-end in the in-app browser at `http://localhost:8765/VocaTech%20I.html`: quick add/bulk paste/edit, all five practice modes, auto-advance and typo highlighting, missed-word review, the three-pass mastery modal (including blocked paste, failed attempts, reload persistence and restore), real `.docx`/JSON downloads, legacy and v2 backup import with confirm/cancel, calendar/date filtering, graphs and prediction. `tests/check_browser_downloads.ps1` validates a downloaded archive `.docx` and JSON backup from the in-app browser's export cache (it is a manual follow-up helper, not part of `run_tests.ps1`).

Two optional real-application checks (they need Office or Chrome/Edge installed, so they are kept outside `run_tests.ps1`):

- **Real Microsoft Word check** — `powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\check_word.ps1` opens `tests/out/archive.docx` through Word COM, verifies it is an unprotected editable document with the `VocaTech I - Mastered Archive` title, expected quiz groups in numeric order and word/meaning/example content (including unescaped special characters, and excluding active words), inserts an edit in memory and undoes it, and confirms closing without saving leaves the generated file byte-identical.
- **Browser reader checks** — Run `tests/check_browser_e2e.ps1` on Windows to exercise the reader, Settings entry, bulk paste, editing and practice in a fresh profile. The earlier interface suite is retained in `tests/browser_e2e.js`. Run `node tests/test_book.cjs` for the index and upgrade checks.

An earlier build passed both optional checks with Microsoft Word 16.0 and headless Chrome 159 / Edge 159 (216 in-page checks per browser, 0 failures). The real Word check opens the generated archive as an unprotected editable document, accepts an in-memory edit, and confirms the generated file on disk is unchanged.

## Project files

- Project folder: `VocaTech I` (renamed from `VocaTech`).
- `src/index.html`, `src/style.css`, `src/core.js`, `src/app.js` — editable source.
- `src/manifest.webmanifest`, `src/sw.js`, `src/icon.svg`, `src/icons/` — installable PWA manifest, service worker, and app icons (copied to `dist/` by both builds).
- `dist/VocaTech I.html` — standalone built app (usable alone).
- `build.ps1` — Windows PowerShell rebuild of the standalone app and PWA companions.
- `build.mjs` — cross-platform Node.js build with the same output.
- `serve.ps1` — optional local-only static server on `http://localhost:8765` with MIME types for the PWA assets.
- `tests/` — polyfills, core test suite, PowerShell test runner, real-browser E2E (`browser_e2e.js`, `check_browser_e2e.ps1`), real Word DOCX check (`check_word.ps1`), and browser download check (`check_browser_downloads.ps1`).
- `README.md` — this file.
