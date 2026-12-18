# VocaTech I — pre-cloud baseline

**18 December 2026 · Application v1.3 · Local storage and JSON schema v2**

The version label comes from `src/index.html`. The bundled content uses book edition 2 and Quick Quiz 1 sentence edition 1. The offline cache name is `vocatech-i-shell-v4`. These are independent version numbers.

## Recovery references

| Reference | Value |
|---|---|
| Original commit on `main` | `eb796f7d634f871b2c247127d9f6662acca38f49` |
| Annotated tag | `pre-cloud-v1.3` |
| Working branch | `cloud-migration` |
| Independent Git bundle, next to the project directory | `../VocaTech-I-pre-cloud-v1.3.bundle` |
| Bundle SHA-256 | `596e61bca54fc9cf08123d587c2058ae25c4338c7cada25b07d20b75320da841` |
| `dist/VocaTech I.html` SHA-256 | `59f9d9b863275ec95f460a7330f0d3ecd414580cfcfaa37a1677349f7daf0976` |

There was no previous Git repository or index, so no prior diff was available. The checkpoint includes the existing application, distribution, content, build scripts, documentation and tests plus `.gitignore`. Original tracked contents were checked byte for byte. No remote was configured and nothing was published. A local placeholder commit identity was used because Git had no configured author.

The approved exclusion `tests/check_browser_downloads.ps1` remains on the original machine because it contains a personal profile path. Keep a private copy if that helper is needed on another computer. Generated test output is also excluded. The original Markdown outside the project matches the tracked `Vocabulary-Index.md` byte for byte.

The bundle holds `main` and the baseline tag. This report was added later on `cloud-migration`. Keep copies of the bundle and this report on independent storage; a sibling file shares the project's disk failure risk. The tag is a local recovery reference, without server-enforced protection.

## Baseline test report

Linux, Git 2.56.1, Node.js 22.23.4, Chrome 159.0.8154.107. Builds and tests used isolated copies and fresh browser profiles. Learner storage was not accessed.

| Check | Result | Scope |
|---|---|---|
| `node tests/test_book.cjs` | PASS | 86 stories, 899 rows, 2,697 links, notes, upgrade, ID preservation and backups. Passed again in the recovered clone. |
| `tests/test_core.js` | PASS: 729, failed: 0 | Node VM with the existing polyfills and adapters for WScript output and file writes. The core runner omits `book.js`, as in the Windows runner. |
| `node build.mjs` | PASS | Rebuilt `dist/` matched the original directory byte for byte. |
| `tests/reader_e2e.js` | PASS: 17, failed: 0 | Current suite, standalone HTML on loopback, headless Chrome, no reported browser errors. |
| `tests/browser_e2e.js` | **FAIL: 16 passed, 12 failed; terminated early** | Historical suite, same isolated browser setup. See below. |
| DOCX checks | PASS | Independent Python checks on both core test outputs: ZIP integrity, five XML parts, ordering, escaped text, active-word exclusion and post-restore removal. |
| Static checks | PASS | Independent checks: 164 unique static IDs, 132 resolved literal references, single script and style, selected external-reference and network checks. |
| Git recovery | PASS | `git fsck --full`, bundle verification and fresh clone; restored HEAD and tag resolve to the original commit, and `dist/` matches. |

**Known baseline failure:** The historical browser suite expects 11 initial words and empty QZ2/QZ3; v1.3 starts with 899 entries. Eleven assertions failed around initial count, Quick Add IDs, focus, duplicate handling and numbering. The twelfth failure was an exception at `tests/browser_e2e.js:86`: the expected inline Edit button was absent. Editing now lives in Settings. Later checks did not execute. These mismatches explain several failures; the focus and other assertions still need individual review. No tests or application behavior were changed to obtain a passing result.

**Not run:** Native Windows PowerShell build and `tests/run_tests.ps1`, WSH, .NET/Word COM, Windows browser launcher, Edge and the private download helper. Linux substitutes do not certify the Windows paths. The browser checks do not certify service-worker updates or existing user data.

## Back up learner data before switching origins or versions

Git and the bundle contain no browser `localStorage`. Repeat these steps for every browser profile, device and app address that holds progress.

1. Open the existing app using its original address, browser and profile. If you normally open the HTML file directly, use that same file. Confirm a familiar personal word, category or recent session is present. If only starter data appears, locate the correct profile and address first.
2. Pause active practice. Avoid making changes in another tab. Note the word, archive and session counts.
3. Choose **Settings → Data Management → Export JSON backup**. The archive view also provides export. Save `VocaTech I_Backup_YYYY-MM-DD.json` outside the repository. Give each export a distinct device/date/time name; retain older copies.
4. Keep a second private copy on independent storage. The JSON is plaintext and can include notes and partial answers. Do not commit it or upload it to a public service.
5. Verify a copy in a separate, disposable browser profile using this baseline. Choose **Import backup**, check the validation summary and only confirm replacement in that empty profile. Compare vocabulary, personal edits, archived words, history and any paused practice with the original. Keep the original browser data intact.

The export includes `vocatech_data_v2` state. The single local restore point (`vocatech_restore_v2`) and device text-size preference (`vocatech_ui_v1`) are separate. A restore point shares the browser's storage and can be replaced by an import. If the app reports unreadable data, use **Download unreadable data** before attempting recovery.

## Rollback without replacing current work

1. Pause practice and export a separate current JSON copy first. Preserve any newer application files and pending changes. If synchronization exists in a later release, suspend it before recovery. Do not clear browser storage or import over the original profile.
2. From `VocaTech-I/`, inspect `git status --short --branch` and `git rev-parse "pre-cloud-v1.3^{commit}"`. Compare the commit with the full ID above. Use a **new, unused** destination for recovery:

   ```sh
   git worktree add --detach ../VocaTech-I-recovery pre-cloud-v1.3
   ```

   If the original repository is unavailable, from the directory containing the bundle use this alternative:

   ```sh
   git clone -b main VocaTech-I-pre-cloud-v1.3.bundle VocaTech-I-recovery
   ```

3. In the recovered directory run `git rev-parse HEAD` and `node tests/test_book.cjs`. Compare HEAD and the standalone HTML SHA-256 with the table. The tracked distribution is ready to run without a rebuild.
4. Use an isolated profile and a separate loopback port, for example `python3 -m http.server 8766 --bind 127.0.0.1 --directory dist` from the recovery directory. Open `http://127.0.0.1:8766/VocaTech%20I.html`. This address has separate storage. Check the v1.3 label; import the verified pre-migration v2 backup there and compare the recorded counts and personal records. Test practice and resume.
5. Only after verification, decide whether to promote the recovered version. Keep later backups and both working directories. A future schema may be incompatible with v1.3; do not change a backup's version field to bypass validation. Git recovery cannot undo remote database changes, restore browser data or replace a cached PWA on its own.
