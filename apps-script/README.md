# Grow365 content pipeline: Google Form → Sheet → Apps Script → Grow365

The content team adds each day's study by filling in a Google Form. The answers land in a Google Sheet. This script sends each row to the Grow365 server (`ingest-study`) and writes the result back into the row. Do this once, in the **ministry's Google account**.

## Current Form (development)
- **Responder link:** https://docs.google.com/forms/d/e/1FAIpQLSemJblswjD6vZReUGE2HbyLrzLHjjtlRa3lzZkIaS2KJ9J8kQ/viewform?usp=dialog
- It's in the **developer's own Google account** and sends to the **cloud dev project** (added 2026-11-29). Before release it moves to the ministry's account, with a new Form and link (DECISIONS D14, PLAN 6.5).
- Anyone with this link can submit a study that goes into the app. Share it only with the content team.

## 1. Create the Form
Google Forms → Blank form, titled **Grow365 daily study**. Add these questions, **with exactly these titles**, because the script finds the columns by title:

| Question title | Type | Settings |
|---|---|---|
| Study date | Date | Required |
| Study name | Short answer | Required. Response validation → Length → Maximum character count 120 |
| Adobe Express link | Short answer | Required. Response validation → Text → Contains `express.adobe.com` |
| Cover image | File upload | Optional. Allow only specific file types → Image. Maximum 1 file, maximum size 10 MB (the script rejects anything over 5 MB with a clear message) |
| Scripture reference | Short answer | Optional |
| Short summary | Paragraph | Optional. Response validation → Length → Maximum character count 300 |
| Special | Dropdown | Optional (added 2026-12-14, task 6.1g). Options: **No** (first, so it's the usual answer), **Christmas**, **Easter**, **Other**. You can add more options later (for example *Pentecost*); keep each to 30 characters |

**Special studies.** Leave Special on **No** for the daily study. Pick another answer for a special (Christmas, Easter or another event): it gets its own card on Home, to the right of Tomorrow, from 14 days before the **Study date** to 14 days after it, and it isn't counted as that day's daily study. So for Christmas, submit the daily study for 25 December as usual (Special: No), then a second answer for 25 December with Special: Christmas. "Other" shows as "Special" in the app; give an event its own option to show its name. A Sheet made before this question existed still works; its rows are daily studies.

File-upload questions make people sign in to Google to answer. That's fine for the content team.

## 2. Link the Sheet
In the Form: **Responses → Link to Sheets → Create a new spreadsheet**.

## 3. Add the script
1. In the Sheet: **Extensions → Apps Script**.
2. Replace everything in `Code.gs` with this repo's `apps-script/Code.gs`, then save.
3. **Project Settings** (gear icon) → tick **Show "appsscript.json" manifest file in editor**. Back in the editor, replace `appsscript.json` with this repo's `apps-script/appsscript.json`, then save. If the ministry isn't in Sydney, change `timeZone` to its own zone.
4. **Project Settings → Script Properties → Add script property**, twice:
   - `INGEST_URL`: the project URL from the developer's `.env.cloud` (`EXPO_PUBLIC_SUPABASE_URL`) followed by `/functions/v1/ingest-study`.
   - `INGEST_HMAC_SECRET`: the value in the developer's `secrets/ingest-study.env`. Copy and paste it exactly; never put it anywhere else.

## 4. Set up and authorise
1. Reload the Sheet. A **Grow365** menu appears (it can take a few seconds).
2. **Grow365 → Set up (columns and form trigger)**. Google asks for permission:
   - choose the ministry account;
   - you may see "Google hasn't verified this app", because it's the ministry's own script: **Advanced → Go to … (unsafe)**;
   - then **Allow**.
3. Run **Set up** again if it stopped for the permission screen. It adds the **Status**, **Sync status**, **Synced at** and **Error** columns, makes Status a Published/Unpublished dropdown, and turns on automatic syncing for new answers.

## 5. Test (task 2.3 proof)
Submit four answers through the Form, using the sample link `https://new.express.adobe.com/webpage/elcHmRtsp0EJh`:
1. **Yesterday's** date, any name, no cover image.
2. **Today's** date, with a cover image (a JPEG or PNG under 5 MB).
3. **Tomorrow's** date, no cover image.
4. Any other date with a bad link, for example `https://example.com/study`.

Within a minute, rows 1–3 should show **Sync status: OK** (Error empty), and row 4 should show **ERROR** with *"The Adobe Express link must look like https://new.express.adobe.com/webpage/… (copy it from Share → Publish)."*

## Everyday use
- New Form answers sync on their own.
- To fix a study, edit its row and use **Grow365 → Sync selected rows**. Re-syncing is always safe: the date identifies the study (the date and the Special answer, for a special).
- To hide a study, set **Status** to Unpublished and sync the row. To move a study to another date, or change its Special answer, mark the old row Unpublished and submit a new answer.
- **Sync all rows** re-sends everything. With many rows it stops before Google's time limit; run it again to continue.
- **Check links** opens each Adobe link and lists any that don't load.
- The **Error** column explains problems in plain words, including notes like "The study page has no preview image" (the study is still saved).
