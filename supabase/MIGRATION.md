# Existing data migration and verification report

## Move a library

1. Use a configured HTTPS or localhost build with [all seven database migrations](README.md) and [invitation-only authentication](AUTH.md). Open **Settings → Move existing study data to the cloud**. Finish active practice and pending synchronization first.
2. Select guest data, a restore point, the signed-in workspace or a backup file. The browser can only detect records from the current origin and profile. For a different origin, browser or `file://` installation, export JSON there and select the file here. Keep downloads private: JSON is plaintext.
3. Choose **Download source JSON**. Sign in to the intended destination and choose **Validate & preview**. Validation runs locally. Preview sends a SHA-256 fingerprint of normalized data and the device identifier to retrieve the account's records and check for an earlier receipt.
4. Check the destination email, counts and any existing values that would change. **Download cloud backup** saves a study JSON snapshot of the current cloud library, including this device's paused session. It excludes internal revisions, receipts and tombstones. Conflicting word identities, duplicate spellings and incompatible session IDs block upload. Correct a separate copy and preview again.
5. Select **Confirm migration** and approve the destination and listed changes. The browser checks the source again. The database checks the reviewed account revision under a lock. If another device committed changes since preview, review the updated data before confirming again.
6. Wait for verification. **Download verification report** saves counts, the source fingerprint, revision, receipt and comparison details. **Sync now** separately enables ongoing sync on a new device. An already enrolled device continues normal synchronization.

## What is preserved

- Guest `vocatech_data_v2`, guest restore points and selected files remain untouched by migration. The signed-in workspace uses its own encryption key. Before uploading it as a source, the app saves an encrypted original under the account and fingerprint. Select **Account before migration** to export that snapshot. Retained copies consume browser storage.
- Current VocaTech I backups, pre-rename VocaTech wrappers, unwrapped study data and legacy vocabulary/recycle-bin lists pass through the existing importer and edition upgrades. Older lists may acquire bundled book entries. Missing session IDs are derived from the record and its occurrence number. Unusable session dates and inconsistent IDs require correction before migration.
- Visible word IDs and book positions are separate. On first migration, absent standard IDs are reserved with tombstones. Existing cloud-only entries survive later imports. Cloud tombstones and deliberate mastery restores take priority. For overlapping progress the larger pass and miss counts are used, clearing misses on archive. No passes are added for replayed data.
- Completed history keeps session identifiers and statistics. Quiz names, theme, default practice mode, selected quiz and parts-of-speech visibility are supported. Missing preferences in legacy files leave existing cloud values in place. Text size remains device-local and paused practice remains device-specific.

## Interruption and recovery

The upload is one transaction, limited to 8,000,000 bytes of PostgreSQL JSON text. Hosting limits, browser quotas or request timeouts may be lower. The server compares every submitted value before committing the receipt. After acknowledgement the browser reads the library again and compares the complete expected result, including previously existing records.

If the connection drops, reopen the same source and preview it again. A matching receipt confirms that the server verified the original transaction. The current revision may have advanced since then. Without a receipt, inspect the new preview before retrying. Keep originals and backups until satisfied. A failed transaction rolls back automatically. A completed transaction has no automatic undo: reimporting a backup uses the same merge protections and cannot erase newly added cloud records or reverse mastery gains.

## Local verification — 2026-12-18

Disposable PostgreSQL 17, GoTrue, PostgREST and Chrome were used with synthetic data. No hosted project or real learner data was involved.

| Check | Result |
| --- | --- |
| Initial migration | 998 values compared, 900 live words, 1 archived, 6 mastery passes, 4 misses, 1 completed session, 4 preferences, 1 paused session |
| Identifier integrity | Custom `QZ87- 42`, quiz name, notes, timing and missing book position verified by SQL and subsequent sync |
| Invalid input and cancellation | Malformed JSON, duplicate session IDs and invalid calendar date blocked; cancellation sent no upload |
| Interrupted before commit | No account initialization or study writes remained |
| Late database failure | Forced receipt constraint failure rolled back vocabulary, progress, quizzes and sync state |
| Interrupted after commit | Fresh preview found the receipt after reload; history stayed unique |
| Existing cloud data | Backup and cancellation checked; approved changes applied while higher mastery and unrelated settings survived |
| Repeat and recovery | Equivalent pre-rename backup skipped; encrypted account original exported and replay checked |
| Authorization | Anonymous access, stale revision, absent consent and cross-account receipt visibility checked in SQL |

Reproduce from the project directory with the [Auth test prerequisites](AUTH.md):

```sh
node build.mjs
bash supabase/tests/local-postgres.sh
npm --prefix tools/auth test -- --migration
npm --prefix tools/auth test -- --sync
npm --prefix tools/auth test
```
