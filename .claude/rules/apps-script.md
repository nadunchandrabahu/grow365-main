---
paths:
  - "apps-script/**"
---

# Apps Script rules (content pipeline)

- The script runs in the ministry's Google account. Keep it in `apps-script/` (`Code.gs`, `appsscript.json`); push with `clasp` only if the human set it up.
- Endpoint URL and HMAC secret come from Script Properties (`INGEST_URL`, `INGEST_HMAC_SECRET`). Never hard-code them, and never put a Supabase key in Apps Script.
- Sign each request: header `X-Grow365-Timestamp` (unix seconds) and `X-Grow365-Signature` = hex HMAC-SHA256 of `timestamp + "." + body` (`Utilities.computeHmacSha256Signature`). Must match `ingest-study` exactly; keep a shared test vector in both test suites.
- Sending is idempotent: the server upserts on `study_date`, so re-syncing a row is always safe.
- Write results back to the row: `Sync status` (OK or ERROR), `Synced at`, `Error` in plain words the content team understands.
- Cover uploads: ask the function for a signed upload URL, upload the Drive file bytes with `UrlFetchApp`, then call the function to finalise (SPEC R11). Reject files over 5 MB before uploading (same limit as `ingest-study` and the `study-covers` bucket).
- Menu "Grow365": Sync selected rows, Sync all rows, Check links (a GET on each Adobe URL, reporting dead links; `UrlFetchApp` has no HEAD method), and Set up (adds the columns and the form-submit trigger).
- Respect Apps Script quotas: batch "Sync all" with a short pause between rows and stop cleanly near the 6-minute execution limit, resuming where it left off.
- Test the pure parts (payload building, signing, URL checks) with a small Node test that loads the same functions, or document manual test steps in PROGRESS.md if that isn't practical.
