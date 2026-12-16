# Grow365 build plan

Work top to bottom, one task at a time. Each task lists:
- **Acceptance**: what must be true when it's done.
- **Proof**: the evidence Claude must produce and log in `docs/PROGRESS.md` before ticking the box.
- **Human**: what the person has to do or confirm (accounts, phones, decisions).

Tags: `[plan-first]` means propose a short plan and wait for approval. `[human]` means the task can't finish without the person.

A task is ticked `[x]` only after its proof is logged. Status words used in PROGRESS.md: `DONE`, `AWAITING DEVICE CHECK`, `BLOCKED: <reason>`.

Rule numbers (R1–R12) refer to `docs/SPEC.md`.

UI tasks (2.4, 2.5, 2.6, 3.2, 3.3, 4.2, 4.3, 5.1–5.3, and any screen in other tasks):
- design with the `frontend-design` and `ui-ux-pro-max` skills, inside the brand rules (SPEC §8);
- add smooth, subtle motion where it helps (SPEC §8 Motion, `.claude/rules/app-code.md`);
- put motion feel on the device checklist.

---

## Phase 0: Foundations and de-risking

Goal: an empty app runs on both phones, every test harness works, and the Adobe Express reader approach is proven on real devices before anything depends on it.

- [x] **0.1 Accounts and machine setup** `[human]`
  - Acceptance: everything in `docs/SETUP.md` sections 1–3 is done or has a date. The Apple and Google developer accounts are enrolled as the ministry's organisation (or the decision to start personal is written in DECISIONS.md).
  - Proof: SETUP checklist copied into PROGRESS.md with ticks; `node -v`, `git --version`, `docker --version`, `deno --version`, `maestro --version`, `eas --version`, `adb devices` outputs logged.
  - Human: create the accounts; install the tools; enable USB debugging on the Android phone.
  - Status (2026-12-16): `DONE`. Apple Developer and Google Play Console are the ministry's organisation accounts (D-U-N-S done); Expo, Supabase and the content Google account stay personal (DECISIONS D14, changed 2026-12-16 with the human's OK); every SETUP §2 tool installed and its version logged in PROGRESS; §3 Pixel on USB and the iPhone through TestFlight.

- [x] **0.2 Scaffold the app**
  - Acceptance:
    - Expo SDK 58 TypeScript app created with `npx create-expo-app@latest grow365-scaffold --template default@sdk-58` in a temporary folder, then moved into this repo (this repo already has files, so don't scaffold in place). Merge `.gitignore`; keep this repo's `CLAUDE.md`, `docs/` and `.claude/`.
    - Example screens removed; routes moved to `src/app/`; `tsconfig` strict with `@/*` → `src/*`.
    - ESLint via `npx expo lint`, Prettier, Jest with `jest-expo` and React Native Testing Library.
    - npm scripts exactly: `typecheck`, `lint`, `format:check`, `test`, `test:db`, `test:functions`, `e2e`, `verify:fast`, `verify`, `doctor`, `gen:types` (definitions in SPEC §9).
    - `.gitignore` also covers `artifacts/`, `.env`, `.claude/.state/`, `.claude/settings.local.json`, `secrets/`.
    - `git init` and a first commit.
  - Proof: `npm run verify:fast` passes, including one smoke test that renders the root layout; `npm run doctor` reports no errors; the Stop hook ran once (exit 0) after the scripts existed.

- [x] **0.3 Development builds on both phones** `[human]`
  - Acceptance:
    - `app.config.ts` with name "Grow365", scheme `grow365`, and variants from `APP_VARIANT`: production `net.grow365.app`, `net.grow365.app.preview`, `net.grow365.app.dev` (all three can sit side by side on one phone).
    - `eas.json` profiles: `development` (dev client, internal distribution), `preview` (internal), `production`, `e2e-test` (Android APK without credentials, cleartext allowed to `10.0.2.2` only).
    - Expo project linked under the ministry's Expo organisation.
    - Android: dev build installed on the emulator and the Android phone (`npx expo run:android`, or an EAS build if local builds fail).
    - iPhone: device registered with `eas device:create`, development build made with EAS, Developer Mode on, app connects to `npx expo start`.
  - Proof: commands, install output and EAS build IDs logged.
  - Human: run the iOS EAS build when asked (needs the Apple account); confirm on both phones that the app opens and that a text change hot-reloads. Put phone screenshots in `artifacts/device/`.
  - If the Apple account isn't ready: mark the iOS half `BLOCKED` and continue on Android. Later tasks don't wait for it, but Phase 0 doesn't close without it.
  - Status (2026-11-21): Android `DONE` (built and installed on the emulator and Pixel 10 Pro; human confirmed launch and hot reload on the Pixel); iOS `BLOCKED: Apple Developer account`, expected around 2026-12-05.
  - Status (2026-12-16): iOS `DONE`. The human chose TestFlight as the iPhone route (no dev build with live reload): TestFlight build 12 (2.6.0) installs and opens on the iPhone (6.1e stage D step 1). Task `DONE`.

- [x] **0.4 Maestro and agent tooling**
  - Acceptance: `.maestro/` with a `launch.yaml` flow that opens the dev build connected to Metro (through the dev client's deep link) or the `e2e-test` APK, waits for the first screen and runs `takeScreenshot` into `artifacts/screens/`; `npm run e2e` runs every flow. Optional: Maestro MCP and the Expo plugin connected (SETUP §4).
  - Proof: flow passes on the emulator; the screenshot has been opened and described in PROGRESS.md.

- [x] **0.5 App identity, theme and fonts**
  - Acceptance:
    - Theme tokens and the four theme options (System, Light, Cream, Dark) in `src/theme/` per SPEC R12 and §8. Lexend loaded through `@expo-google-fonts/lexend`.
    - Icons and splash per SPEC §8. The supplied icon files have rounded corners or non-square canvases baked in, so ask the designer for full-bleed exports. Until they arrive, generate clearly named placeholders with a script (`scripts/make-icons.mjs`).
    - `android.blockedPermissions` blocks `READ_MEDIA_IMAGES` and `READ_MEDIA_VIDEO` (the system photo picker is enough).
  - Proof: unit test that checks WCAG contrast for every text/background token pair in every theme (at least 4.5:1 for body text, 3:1 for large text and icons); Maestro screenshots of the placeholder home screen in light and dark.
  - Human: request full-bleed icon exports from the designer (sizes in SPEC §8).

- [x] **0.6 Supabase: local stack, dev project and test harness**
  - Acceptance:
    - `npx supabase init`; local stack runs; `supabase/config.toml` committed.
    - pgTAP plus the Basejump `supabase-test-helpers` SQL vendored into `supabase/tests/` (for `tests.create_supabase_user`, `tests.authenticate_as`, `tests.rls_enabled`).
    - First migration: `private` schema, `app_config` table (keys from SPEC §4) with RLS, and a `public.health()` RPC.
    - A test asserting that RLS is enabled on every table in `public` (it keeps future tables honest).
    - Cloud dev project created in Sydney (decision D3, changed 2026-11-22; prod region decided before 6.5). Publishable URL and key in `.env` (gitignored) and `.env.example` (placeholders).
    - `src/lib/env.ts` (zod validation and an error screen) and `src/lib/supabase.ts` (a plain client for now; task 1.2 adds the encrypted session storage).
  - Proof: `npm run test:db` output; the app calls `health()` on the emulator against local Supabase and on a phone against the dev project (screenshot or log line).
  - Human: create the dev project in the ministry's Supabase organisation and share the publishable key.
  - Status (2026-11-22): `DONE`. Local stack, migration, 34 pgTAP tests, env + client, health() on the emulator; dev project "Grow365-data" (Sydney) linked and migrated; human confirmed "Connected to the dev server" on the Pixel.

- [x] **0.7 SPIKE: Adobe Express reader on real devices** `[plan-first]` `[human]`
  - Why: the study viewer is the core experience and the riskiest part. Adobe offers no native viewer, so the live page has to be drawn by the system web engine inside a native screen (decision D4). Prove it feels good before building on it.
  - Acceptance: a throwaway `src/app/spike-reader.tsx` loads the sample study (`https://new.express.adobe.com/webpage/elcHmRtsp0EJh`) in react-native-webview, in two modes:
    - (a) the normal page;
    - (b) Adobe's screen-reader-friendly mode, `?page-mode=static`, which renders every section as one normally scrolling document.
    For each mode on both phones, record: time to first content, scroll feel, image quality and data used (Android: inspect the WebView with `chrome://inspect`), whether the OneTrust cookie banner appears and stays dismissed, that links open outside the app (SPEC §7), back navigation, rotation, text size, VoiceOver/TalkBack, and behaviour offline and on a slow network.
  - Proof: findings table in PROGRESS.md; Maestro screenshots of both modes (Android); a recommended mode written into DECISIONS.md D4 with the completion-tracking approach (timer only, or timer plus scroll depth in static mode).
  - Human: try both modes on the iPhone and the Android phone and pick one. **Gate:** Phase 2 doesn't start until this is signed off.
  - Status (2026-11-22): Android `DONE`. The human checked the Pixel and chose **page mode** (D4 updated; `reader_mode` is already `"page"`). iOS `BLOCKED: Apple Developer account` (around 2026-12-05): repeat the check on the iPhone, then delete the spike screen and tick this task. The human decided (2026-11-22) that **Android sign-off is enough to open the Phase 2 gate for now**; the iPhone check still happens when the account arrives. Everything must keep working on iOS meanwhile: no Android-only APIs without an iOS path, and the iOS-specific settings from SPEC §7 stay in place.
  - Status (2026-12-13): the spike screen, its Profile link, its Maestro flow and its `scroll`/`metrics` messages were removed at the human's request ("we don't need it anymore"). The iPhone check now uses the real reader (task 2.5) in 6.1e stage D, which ticks this task when it passes.
The iPhone check now uses the real reader (task 2.5) in 6.1e stage D, which ticks this task when it passes.
  - Status (2026-12-16): iOS `DONE`. On the iPhone (TestFlight build 12) yesterday's, today's and tomorrow's studies fit and scroll in page mode, a tap toggles full screen, links stay in the reader and bookmarks stick (6.1e stage D step 4; the human: pass). Task `DONE`.

**Phase 0 gate:** `/phase-gate`. The Android half of 0.3 and the 0.7 sign-off are required; the iOS half of 0.3 may stay BLOCKED only while the Apple account is pending, with an expected date.

---

## Phase 1: Accounts and sign-in

- [x] **1.1 Profiles table** `[plan-first]`
  - Acceptance: `profiles` (SPEC §4) created by a trigger on `auth.users` insert; `display_name` comes from sign-up metadata; `timezone` is validated against `pg_timezone_names` and may change at most once per 24 hours (R1); `terms_accepted_at` is required; RLS lets users read and update only their own row (other users' names and avatars come through group RPCs).
  - Proof: pgTAP covering the trigger, every policy, invalid timezones and the 24-hour limit.

- [x] **1.2 Supabase client and session security**
  - Acceptance: the session is encrypted with a random AES key stored in SecureStore and the ciphertext kept in AsyncStorage (Supabase's "LargeSecureStore" pattern; SecureStore alone is too small for a session). Auto-refresh starts and stops with AppState. An auth provider plus Expo Router guards: signed-out users only see the auth stack.
  - Proof: unit tests for the storage adapter (round trip; data unreadable without the key; corrupt data is cleared) and for the guards.

- [x] **1.3 Sign up, verify, sign in, forgot password**
  - Acceptance: sign up with display name, email, password (≥ 8 characters with letters and numbers) and Terms/Privacy acceptance. Email confirmation uses a 6-digit code (`{{ .Token }}` in the email template, `verifyOtp` in the app), so no deep links are needed. Sign in and sign out. Forgot password: email → code → new password. Friendly error messages for every Supabase error code the flows can hit.
  - Proof: RNTL tests for validation and error states; Maestro flow sign-up → read the code from the local mail catcher (`http://127.0.0.1:54324`, via a small script that passes it to Maestro) → verify → land on Home; same for forgot password.
  - Human: set up custom SMTP on the dev project (SETUP §1). Supabase's built-in email only reaches project team members, two emails an hour. Then do one real sign-up on each phone.
  - Status (2026-11-28): Android `DONE`. Local stack: unit tests and Maestro flows. Cloud dev project: the human did a real sign-up, sign-in and forgot-password with a code on the Pixel, confirmed in the cloud auth logs. iOS `BLOCKED: Apple Developer account` (around 2026-12-05): repeat the real sign-up on the iPhone, then tick this task. Android sign-off is accepted for now, as with 0.3 and 0.7.
  - Status (2026-12-16): iOS `DONE`. A real sign-up on the iPhone (TestFlight build 12, cloud dev): the 6-digit code worked, sign-out and sign-in, still signed in after a full quit, forgot password with a code (6.1e stage D step 2; the human: pass). Task `DONE`.

- [x] **1.4 Change password**
  - Acceptance: Profile → Change password asks for the current password (re-authenticates with it), then the new one twice; on success other sessions are signed out.
  - Proof: unit tests; Maestro flow; pgTAP isn't needed (Supabase Auth owns this).
  - Status (2026-11-28): `DONE`. 381 unit tests; Maestro 8/8 flows on the emulator, including `change-password.yaml`, which also checks that a second session is signed out.

- [x] **1.5 Delete account** `[plan-first]`
  - Acceptance: Profile → Delete account explains what will be deleted, asks for confirmation (type DELETE), and calls the Edge Function `delete-account`, which runs the effects in R10 and deletes the auth user. The user lands on the welcome screen with a confirmation message.
  - Proof: Deno tests (the caller can only delete themselves; group ownership is handed over; every owned row is gone; Storage objects removed); pgTAP checking no rows remain for a deleted test user; Maestro flow.
  - Status (2026-11-28): `DONE` locally (Deno 9 new, pgTAP 11, Maestro `delete-account.yaml`). Group handover, avatar files and Apple revoke move to 4.1, 5.1 and 6.1, where that data is created. Cloud deploy of the function waits for the human's OK.

- [ ] **1.6 Legal and support pages** `[human]`
  - Acceptance: Privacy Policy, Terms of Use (including zero tolerance for objectionable content and abusive users) and a support contact, hosted on grow365.net or a simple static site, linked from sign-up and Profile.
  - Proof: links open and return HTTP 200 (logged); screenshots.
  - Human: the ministry approves the text.
  - Status (2026-11-28): app side `DONE` (Profile and sign-up links, `npm run check:links`, support email). Drafts are in `docs/legal/` for the Wix site. `BLOCKED: ministry approval, the support@grow365.net mailbox, and publishing the five pages`; `check:links` is 5/5 404 until then. **Deferred by the human (2026-11-29): finish before publishing the app (by task 6.4 store readiness).**

---

## Phase 2: Content pipeline, home and reader

- [x] **2.1 Studies, access rules and views** `[plan-first]`
  - Acceptance: `studies` and `study_views` tables; `private.local_date`, `private.can_access_study`, `private.has_interaction`, `private.has_active_entitlement` (returns false until Phase 7); public RPCs `home_studies()`, `record_study_view()`; RLS on `studies` calls `private.can_access_study` (R1, R2, R3).
  - Proof: pgTAP running every row of SPEC §10.1 (access window) and §10.2 (interactions and paywall), including flipping `paywall_enabled` to true to prove the future rule works today.
  - Status (2026-11-29): `DONE`. Decisions: RPC-only reads of `studies`, and a private-schema allowlist with caller checks. §10.2 is proven through `private.access_decision` (all 16 combinations). The rows that need real bookmarks, journal entries, group posts or entitlements move to 3.1, 4.1 and 7.3.

- [x] **2.2 Edge Function `ingest-study`**
  - Acceptance: implements R11: HMAC-SHA256 signature and 5-minute timestamp check; validation; URL normalisation and host allowlist; idempotent upsert on `study_date`; cover image from the uploaded file if present, otherwise from the page's `og:image`, saved to the `study-covers` bucket; a structured result `{status, study_id, warnings[]}`.
  - Proof: Deno tests with saved HTML fixtures of the sample page (both `name=` and `property=` meta forms), bad signatures, replayed timestamps, bad URLs, duplicate dates and missing images.
  - Status (2026-11-29): `DONE` locally (Deno 45 new, pgTAP storage 8, live probe). The cloud deploy and `INGEST_HMAC_SECRET` need the human's OK; 2.3 needs both.

- [x] **2.3 Google Form, Sheet and Apps Script** `[human]`
  - Acceptance: the Form fields from R11; the response Sheet gains `Status` (Published/Unpublished), `Sync status`, `Synced at` and `Error` columns; `apps-script/Code.gs` has an installable on-form-submit trigger and a "Grow365" menu (Sync selected rows, Sync all rows, Check links); the endpoint and secret live in Script Properties. Code is kept in the repo (optionally pushed with `clasp`).
  - Proof: three sample rows (yesterday, today, tomorrow) synced to the dev project with their status written back; a bad URL row shows a readable error in the Sheet.
  - Human: create the Form and Sheet in the ministry's Google account, paste the script, add the Script Properties, and authorise the trigger.
  - Status (2026-11-29): script, tests and setup guide (`apps-script/README.md`) `DONE`. `ingest-study` is deployed with its secret on the cloud dev project. Human setup and test **DONE (2026-11-29)**: three studies synced OK, and the bad link showed the plain ERROR. **Dev note (2026-11-29): the Form, Sheet and script are in the developer's own Google account for now. Migrate to the ministry account before release (DECISIONS D14, task 6.5).**

- [x] **2.4 Home screen**
  - Acceptance: a streak chip in the header and a three-page horizontal pager (Yesterday, Today, Tomorrow) that opens on Today, one page visible at a time. Each page shows the study name at the top and one large cover image (expo-image with placeholder), plus the day label and date. Tapping opens the reader. Missing-study, loading, offline (cached data) and error states. Pull to refresh. Page dots with accessible labels.
  - Proof: RNTL tests (three pages, initial page is Today, missing study state, labels); Maestro flow swiping both ways with screenshots in light and dark.
  - Human: device check on both phones (swipe feel, image quality, text sizes).
  - Status (2026-11-29): built and proven on the emulator (464 unit tests, 15/15 mutants, full Maestro suite). Android `DONE`: the human ran the 7-step Pixel check on the cloud dev project and all passed (2026-11-29). iOS `BLOCKED: Apple Developer account`. The streak chip arrives with 2.6, which builds `get_my_streak`.

- [x] **2.5 Reader screen**
  - Acceptance: built from the mode chosen in spike 0.7. Native header (back, title, bookmark toggle, journal button) and a hardened WebView per `.claude/rules/reader.md`. Loading, error and offline states with retry. Foreground-time tracking with AppState, reported through `record_study_view` (R3).
  - Proof: unit tests for the navigation allowlist and the message parser; pgTAP for `record_study_view` (inaccessible study rejected, seconds capped, completion threshold); Maestro flow open → wait → back.
  - From 2.1: `record_study_view` and its pgTAP already exist. Add `get_study(p_study_id)` as an allowlisted RPC (rejecting inaccessible studies) for the reader.
  - Status (2026-11-29): Android `DONE`. The proof passed: 210 pgTAP, 532 unit tests, 21/21 mutants, the Reader, Home and smoke flows, and 82 s recorded as completed. The human's Pixel check passed on the cloud dev project. iOS `BLOCKED: Apple Developer account`.
  - Header buttons (decided 2026-11-29 while building 2.5): the bookmark toggle comes with 3.3 and the journal button with 3.2, when the tables behind them exist. No buttons that do nothing in the meantime.
  - Human: device check on both phones.

- [x] **2.6 Streak**
  - Acceptance: `get_my_streak()` returns `{current, longest, today_completed}` per R4; the Home chip updates after a completed view, with a small celebration and haptic when it grows.
  - Proof: pgTAP running every row of SPEC §10.3; RNTL test for the chip states.
  - Status (2026-11-29): Android `DONE`. Proof: 247 pgTAP (`streak.test.sql` runs every §10.3 row plus timezone, DST and edge cases), 552 unit tests, 18/18 app and 9/9 SQL mutants, and the Streak, Home, Reader and smoke flows. Deployed to cloud dev, and the human's 5-step Pixel check passed. `expo-haptics` added with the human's approval. iOS `BLOCKED: Apple Developer account`.

**Phase 2 gate:** `/phase-gate`, plus a content-team trial: someone at the ministry adds a study through the Form and sees it appear in the app. **Passed 2026-11-29 (Android):** verifier PASS, full checks green, the human confirmed the device checklist and the trial. iOS waits for the Apple account.

---

## Phase 3: Journal, bookmarks and My Studies

- [x] **3.1 Tables and rules** `[plan-first]`
  - Acceptance: `journal_entries` and `bookmarks` with owner-only RLS; a study link can only be created for a study the user can currently access (R2, R7).
  - Proof: pgTAP: owner-only access, other users get zero rows, linking to an inaccessible study fails.
  - From 2.1: replace `private.has_interaction` so bookmarks and linked journal entries count. Add the §10.2 rows "U bookmarked S, paywall off", "journal entry linked to S", "another user bookmarked S", "bookmark S without access → rejected" and "delete the only bookmark → not accessible again" to `access.test.sql`, with real tables.
  - Status (2026-11-29): `DONE` locally. Decided with the human: writes through allowlisted RPCs (`add_bookmark`, `create_journal_entry`, `update_journal_entry`); reads and deletes are direct, owner-only RLS. pgTAP 332 (journal_bookmarks 75, access 32, account_deletion 13), 8/8 SQL mutants. Pushed to cloud dev 2026-11-29.

- [x] **3.2 Journal**
  - Acceptance: Journal tab with entries newest first; create, edit and delete; optional link to an accessible study (picker); local draft autosave; 10,000-character limit with a counter; empty state.
  - From 2.5: add the reader's journal button (header), opening a new entry linked to that study.
  - Proof: RNTL tests; Maestro create/edit/delete flow with screenshots.
  - Status (2026-11-30): Android `DONE`. Native tabs (Home, Journal, Profile; decided with the human), the Journal list and editor, encrypted on-device drafts, the reader's Journal button, and `list_journal_entries` (on cloud dev). Proof: 602 unit tests, 349 pgTAP, 12/12 app mutants, full Maestro 14/14 incl. the new Journal flow, and the human's 8-step Pixel check. iOS `BLOCKED: Apple Developer account`.

- [x] **3.3 Bookmarks and My Studies**
  - Acceptance: bookmark toggle in the reader; a "My Studies" view (segment in the Journal tab) listing every study the user has interacted with, via `my_library()`, each opening in the reader when `accessible` is true and showing a lock otherwise (the lock appears only after Phase 7).
  - Proof: pgTAP proving an old study opens with an interaction and doesn't without one; with `paywall_enabled = true` and no entitlement it is locked. Maestro flow: bookmark today's study, shift the local study dates back 10 days with the script in SPEC §11, confirm it's still listed and opens.
  - Status (2026-11-30): Android `DONE`. The reader's bookmark toggle, an Entries | My Studies segment in the Journal tab, `my_library()` (on cloud dev) and the SPEC §11 date-shift script. Proof: 651 unit tests, 373 pgTAP (library 24), 7/7 SQL and 10/10 app mutants, Maestro library + journal + smoke 5/5 incl. the 10-day shift, and the human's 6-step Pixel check. iOS `BLOCKED: Apple Developer account`.

---

## Phase 4: Groups

- [x] **4.1 Group tables, RPCs and moderation** `[plan-first]`
  - Acceptance: `groups`, `group_secrets`, `group_members`, `group_posts`, `group_join_attempts`, `reports`, `user_blocks`, `blocked_terms`; RPCs from SPEC §6; RLS from SPEC §5. Password hashes are bcrypt (`extensions.crypt` with `gen_salt('bf')`) and no client role can read them. Join rate limit per R5. A blocked-terms trigger rejects posts (R6). Realtime enabled on `group_posts`.
  - Proof: pgTAP running every row of SPEC §10.4, including password hash unreadable, wrong password, rate limit, non-member can't read posts, blocked author hidden, owner and moderator delete rights.
  - From 2.1: extend `private.has_interaction` with group messages and questions the user authored and linked to the study.
  - From 3.3: extend `private.my_library` to list studies with the caller's linked group posts and fill `post_count` (0 until then), with pgTAP rows. Add the §10.2 row "U authored a group question linked to S, paywall off → accessible" with real tables.
  - Account deletion (R10, from 1.5): `groups.owner_id` has no cascading foreign key, so extend `delete-account` (before the auth user is deleted) to hand each owned group to its longest-standing member, or delete it if empty. Add Deno and pgTAP tests for the handover, and confirm `account_deletion.test.sql` still finds no rows left.
  - Status (2026-11-30): `DONE` locally (database only, no device check). Decided with the human: every group, post and report write goes through allowlisted RPCs, and members and posts are read under RLS, which Realtime uses too. `join_group` returns `WRONG_PASSWORD` and `RATE_LIMITED` as results so the failed attempt is kept. Account deletion hands groups over in a trigger on auth.users rather than in `delete-account`, so the Deno part became an end-to-end check through the local function. Proof: pgTAP 673 (groups 147, group_posts 76, moderation 61, plus access, library and account_deletion rows), 27/27 SQL mutants, Jest 651, Deno 62. Pushed to cloud dev 2026-11-30 (pg_cron job, Realtime and the handover trigger checked there).

- [x] **4.2 Discover, join and create**
  - Acceptance: Groups tab with "My groups" and "Discover" segments; search; lock icon on password groups; password sheet; create-group form (name, description, optional password with confirmation); limits from R5.
  - Proof: RNTL tests; Maestro flows for create, join an open group, join a locked group with wrong then right password.
  - Status (2026-11-30): Android `DONE` (the human's Pixel check on cloud dev: "everything works"). iOS `BLOCKED: Apple Developer account`. Built: a Groups tab (Home, Journal, Groups, Profile, every label shown), My groups and Discover with a server-side search, a group screen with Join, a native password sheet and Report group, and New group with an optional confirmed password. No migration: reads go through the 4.1 RLS and writes through the 4.1 RPCs; the local seed gained the open and locked groups from SPEC §11. Also fixed the shared form frame so the keyboard no longer covers lower fields on Android (edge to edge). Proof: Jest 703 (groups 52), pgTAP 673, Deno 62, Maestro groups 2/2 and the full suite (15/17, then the 3 flows fixed for ordering and timing 3/3), 11/12 app mutants (the 12th can't happen through the UI).

- [x] **4.3 Group home and discussion**
  - Acceptance: today's study card, "N of M members read today" (R5), discussion feed with live updates, composer (message or question, optional link to an accessible study), one level of replies, edit within 15 minutes, delete, Report and Block on every post and profile, owner tools (edit, password, remove member, delete group), leave group.
  - Proof: RNTL tests; Maestro flow with two seeded users (`alice`, `bob`) posting and seeing each other's messages; screenshots.
  - Human: device check with two accounts on two phones.
  - Status (2026-11-30): Android `DONE` (the human's two-phone check on cloud dev: "it works well"). iOS: `BLOCKED: Apple Developer account`.

- [x] **4.4 Moderation operations** `[human]`
  - Acceptance: new reports notify moderators (`profiles.is_moderator`) by email or push; moderators can hide posts and resolve reports from a simple in-app screen; the target response time (24 hours) and the moderator list are written in SPEC.
  - Proof: Deno or pgTAP tests for moderator-only actions; a report raised in Maestro reaches the moderator queue.
  - Human: the ministry names moderators and a support email.
  - Status (2026-11-30): Android `DONE` (the human's Pixel check on cloud dev: "it works as intended"). Email through Brevo (DECISIONS D16); cloud dev has the migration, the function and its secrets. Still open: the ministry's moderators (§12 Q7), deferred to before launch by the human (2026-11-30) and noted in SPEC §12. iOS: `BLOCKED: Apple Developer account`.

---

## Phase 5: Profile, themes and notifications

- [x] **5.1 Profile and avatar**
  - Acceptance: avatar from the system photo picker, cropped square, resized to 512 px and compressed (≤ 1 MB), uploaded to `avatars/{user_id}/…`; edit display name; shows email, member since, timezone, current and longest streak.
  - Proof: pgTAP on Storage policies (users write only their own folder; size and type limits); RNTL tests; Maestro flow using a seeded image on the emulator.
  - Account deletion (R10, from 1.5): extend `delete-account` to remove every object under `avatars/{user_id}/` before deleting the auth user. Deno test with a mocked Storage client; extend the Maestro flow to delete an account that has an avatar.
  - Status (2026-12-01): Android `DONE` (the human ran the Phase 5 combined checklist on the Pixel and the emulator: "everything is checked and works"). Cloud dev has the avatars migration and the `delete-account` redeploy; the Pixel has a current dev build (rebuilt 2026-12-01 for 5.3). Single-account steps 1, 2, 4, 5, 6 and 7 (all but sign-out) were run on the Pixel by Claude on 2026-12-01. Local proof done: pgTAP 717 (storage 29, 8/8 SQL mutants), Deno 84, Jest 801, Maestro Profile and Delete account with a seeded photo, full suite 21/21, 7/7 app and function mutants. iOS: `BLOCKED: Apple Developer account`.

- [x] **5.2 Appearance**
  - Acceptance: theme picker (System, Light, Cream, Dark) applied instantly, remembered locally and in `profiles.theme`; the reader keeps the study's own styling.
  - Proof: contrast test from 0.5 passes for all themes; Maestro screenshots of Home, Journal and Groups in every theme.
  - Status (2026-12-01): Android `DONE` (the human's Phase 5 combined checklist, incl. the second phone and motion). Light, Cream, Dark, System and reopening in Cream were checked on the Pixel by Claude on 2026-12-01). Local proof done: contrast tests pass, Themes flow screenshots in Light, Cream, Dark and System (light and dark), Jest for persistence and sign-in sync. iOS: `BLOCKED: Apple Developer account`.

- [x] **5.3 Notification settings and the daily reminder**
  - Acceptance: `notification_prefs` table; settings screen with a daily reminder toggle and time picker, group messages and group questions toggles, and per-group mute in group info. The reminder is a local daily notification rescheduled whenever settings change. Notification permission is asked in context (when the user turns on the reminder or first finishes a study), never at first launch. Android notification channels are set up.
  - Proof: unit tests with a mocked `expo-notifications` (schedule, reschedule, cancel); pgTAP for prefs RLS.
  - Human: device check that the reminder fires at the chosen time on both phones.
  - Status (2026-12-01): Android `DONE` (the human's Phase 5 combined checklist: the reminder fired on the Pixel and opened today's study). Local proof done: Jest 862, pgTAP 752 (10/10 SQL mutants), 8/8 app mutants, the reminder fired and opened today's study on the emulator, tagged e2e 14/14. Migration on cloud dev. Android delivery is best-effort (exact alarms blocked); iOS: `BLOCKED: Apple Developer account`.

- [x] **5.4 Push for group messages and questions** `[plan-first]` `[human]`
  - Acceptance: `push_tokens` table; token registered after sign-in on physical devices; a database webhook on new `group_posts` calls `notify-group-post`, which picks recipients per R9 and sends through the Expo Push API in batches, then removes tokens reported as `DeviceNotRegistered`. Tapping a notification opens the group.
  - Proof: Deno tests for recipient selection (author excluded, prefs, mutes, blocks) and receipt handling.
  - Human: iOS needs the APNs key set up through EAS credentials and Android needs FCM credentials uploaded to EAS; then confirm a push arrives on both phones and opens the right group.
  - Status (2026-12-01): Android `DONE` (Firebase and the FCM key in EAS set up by the human; a real push arrived on the Pixel and opened the group; the no-push cases passed in the combined checklist). Built and proven locally: pgTAP 793, Deno 119, Jest 875, 13/13 mutants, local end to end through the trigger and function. On cloud dev: migration, function, secret, Vault values. iOS: `BLOCKED: Apple Developer account`.

---

## Phase 6: Hardening and beta

- [x] **6.1 Sign in with Apple, Google and Facebook** `[plan-first]` `[human]`
  - Facebook added by the human (2026-12-01), through Facebook's web login in a browser sheet (Supabase OAuth with PKCE; no Facebook SDK, which needs a live Play Store listing and brings tracking disclosures on iOS). Plan approved 2026-12-01, including `react-native-nitro-google-signin` (+ `react-native-nitro-modules`) and `expo-apple-authentication`, and removing `react-native-pager-view` in the same rebuild.
  - Acceptance: both ship in the same release (Apple guideline 4.8). Apple through `expo-apple-authentication` and `signInWithIdToken`; Google through the library Expo's Google auth guide recommends at the time (it currently lists `react-native-nitro-google-signin`, which supports Android Credential Manager). Apple tokens must be revoked when an account is deleted, so at first Apple sign-in an Edge Function exchanges Apple's authorization code for a refresh token and stores it server-side, and `delete-account` uses it to revoke.
  - Proof: unit tests; Deno tests for the revoke call (mocked); device check on both phones.
  - Status (2026-12-02): Android `DONE` (the human's Pixel check on cloud dev: Google, Facebook, the Android Apple button showing Apple isn't set up yet, the same email opening the existing account, deleting a social account, email sign-in and Forgot password). Local proof: Jest 978, pgTAP 837, Deno 142, every Maestro flow passed since the changes (Social sign-in 1/1 on 2026-12-02). Migration and functions on cloud dev. Apple (iPhone, and the Android browser flow): `BLOCKED: Apple Developer account` (entitlement, Services ID, keys and the device check; Apple tokens for accounts made on Android are a follow-up, D7).
  - Status (2026-12-10, 6.1e stage C): Apple set up on cloud dev (App IDs, key, Services ID, provider, function secrets); **Apple sign-in on Android works** (the human's Pixel). Android Apple accounts now store Apple's refresh token (from Supabase) so deletion revokes them too; the human's Pixel check passed (D7 gap closed on Android). iPhone (native Apple, Google with the iOS client IDs) waits for 6.1e stages B and D.
  - Account deletion (R10, from 1.5): add the Apple revoke step to `delete-account` (its handler already has the slot), and hide or replace Change password for accounts without a password.

- [x] **6.1a Group tabs and prayer requests** `[human]` (added by the human, 2026-12-02; plan approved the same day)
  - Acceptance: the group home splits the conversation into three tabs, Discussion (messages), Questions and Prayer (prayer requests), each with its own feed and write prompt; the composer writes the open tab's kind (prayer requests have no study link and are never replies). Prayer requests have "I prayed" with a count (members see how many, never who; one per person, can be taken back). Notification settings get a "New prayer requests" switch (default on) and Android a Group prayer requests channel; a push opens the group on its thread's tab. Existing messages stay on Discussion and questions on Questions.
  - Proof: pgTAP for the prayer kind, `prayer_marks` (server only), `prayer_counts` and `set_prayed` (member, non-member, blocked, hidden, deleted, left, account deletion, direct access refused) and the new switch; Deno tests for prayer pushes and the tab in the push; Jest for tabs, "I prayed", the composer and the switch; Maestro Groups discussion (all three tabs, "I prayed" by two people) and Notifications, screenshots light and dark; device check on the Pixel.
  - Status (2026-12-02): Android `DONE` (the human's Pixel check: "it works well"). Local proof: Jest 992, pgTAP 885, Deno 147, Maestro 7/7 (discussion, moderation, notifications, smoke). Migration and function on cloud dev. iOS: `BLOCKED: Apple Developer account`.

- [x] **6.1b Group admins** `[human]` (asked for by the human on 2026-12-02, with 6.1c Group picture and 6.1d Invites with QR and app-only links; the plan was approved on 2026-12-02)
  - Acceptance:
    - A third role, `admin`. Only the owner makes or removes admins (`set_group_admin`), from a member's sheet ("Make admin" / "Remove as admin"). Group info shows an Admin badge, and lists the owner, then admins, then members.
    - Admins can:
      - edit the name and description
      - set, change or remove the password
      - remove regular members, but not admins or the owner
      - delete any post
    - Owner only: delete the group, transfer ownership (the old owner becomes an admin), and manage admins.
    - Members see the password row disabled, with "Only the owner and admins can change the password."
    - When the owner's account is deleted, the group passes to the longest-standing admin, then to the longest-standing member.
    - When the owner, an admin or a moderator deletes someone else's post, "This message was deleted by an admin." stays in its place, and its replies stay under it.
      - The original text and study link move to `group_post_removals`, which no client can read. Moderators still see the text in reports.
      - A removed post can't be edited, replied to, or marked "I prayed".
    - When authors delete their own post, it disappears with its replies, as before.
  - Proof:
    - pgTAP for the role, `set_group_admin`, each admin power and each refused case (member, admin against an admin or the owner, non-member), the placeholder and `group_post_removals` (no client access), the handover order on account deletion, and the `security.test.sql` allowlist.
    - Jest for the new role, badge, sheets and placeholder.
    - Maestro Groups flows, with screenshots in light and dark.
    - The `verifier` (this touches account deletion).
    - A device check on the Pixel.
  - Status (2026-12-02): Android `DONE` (the human's Pixel check, steps 1–7: "yes 6.1b passed").
    - Local proof: pgTAP 990, Jest 1004, Maestro groups 5/5 (admins re-run 1/1) and smoke 3/3.
    - The migration is on cloud dev.
    - The `verifier` said FAIL on the older-apps note (corrected) and listed test gaps (filled); its re-check found only a docs wording point (fixed).
    - Older builds (APK 1.0.0, Appetize) break when the user holds an admin role in any group; testers need APK 1.2.0.
    - iOS: `BLOCKED: Apple Developer account`.

- [x] **6.1c Group picture** `[human]` (asked for by the human on 2026-12-02 with 6.1b and 6.1d; the choices were settled with 6.1b's plan: one picture, shown as a cover and as thumbnails; started 2026-12-02 at the human's request, while 6.1b waits for its device check)
  - Acceptance:
    - A group may have one picture. It's the cover (16:9) on the group home, Group info and a group's screen before joining, and a rounded-square thumbnail in My groups, Discover and the moderation queue. Without one, the group's first letter shows, as before.
    - The owner and admins add, change or remove it in Group info, through the system photo picker (16:9 crop). It's saved as a 1280 × 720 JPEG of at most 1 MB, under a new path each time, and the old file is removed. Members see it but can't change it.
    - Moderators see the picture with a group report and can remove it ("Remove picture", confirmed), which actions the report.
    - Files go with the group: the app clears the picture before the owner deletes the group or leaves it as the last member, and `delete-account` removes the pictures of groups that are deleted with the account (R10).
  - Proof:
    - pgTAP for the `group-images` bucket and its policies (owner, admin, member, non-member, moderator, anon; another group's folder; no updates), `set_group_image` (each allowed and refused case), `resolve_report 'remove_group_image'`, and the `security.test.sql` allowlist (`set_group_image` and the policy helper `manages_group_folder`).
    - Deno tests for the new `delete-account` step.
    - Jest for preparing the picture, the thumbnails and covers, adding, changing and removing it, the delete and leave order, and the moderation action.
    - Maestro Groups picture (owner adds, member sees and reports, moderator removes), with the Groups and Moderation flows and smoke; screenshots in light and dark.
    - The `verifier` (this touches account deletion and Storage policies).
    - A device check on the Pixel.
  - Status (2026-12-02): Android `DONE` (the human's Pixel check, steps 1–6: "6.1c checklist passed").
    - Local proof: pgTAP 1056, Deno 154, Jest 1034, Maestro Groups picture 1/1 and groups + moderation 7/7 (with smoke, Profile and Delete account in the first run).
    - The `verifier` said PASS; its gaps are filled (see PROGRESS).
    - The migration and `delete-account` are on cloud dev.
    - iOS: `BLOCKED: Apple Developer account`.

- [x] **6.1d Invites with a QR code and app-only links** `[human]` (asked for by the human on 2026-12-02 with 6.1b and 6.1c; the choices were settled with 6.1b's plan: app-only `grow365://` links for now, an in-app scanner with `expo-camera`, the QR drawn with the plain-JavaScript `qrcode-generator`; started 2026-12-02 at the human's request)
  - Acceptance:
    - The owner and admins open **Invite people** in Group info: a large QR code and **Share invite link** (the phone's share sheet). Both carry `<scheme>://invite/<group id>` (`grow365://` in store builds; the dev and preview builds use their own scheme). Members don't see it.
    - **Scan a QR code** on the Groups tab opens the camera. Permission is asked only there; if it's refused, the screen explains why and offers the phone's Settings. A Grow365 invite opens the group; anything else says it isn't a Grow365 group invite and keeps scanning.
    - An invite never joins anyone by itself: it opens the group's page, with Join (and the password on locked groups), or the group home for members. A link opened while signed out is remembered and opened after sign-in, in the same app session. Malformed links do nothing.
    - No database change: any signed-in user can already see a group's page (R5).
    - Camera: the CAMERA permission and an iOS camera text, used only for scanning. No microphone. STORE_COMPLIANCE and DECISIONS updated.
  - Proof:
    - Jest for parsing links and QR text (each scheme, malformed and foreign links), the deep-link handler and the remembered invite, the invite screen (owner, admin, member refused), the scanner (permission asked, refused, a foreign code, an invite), and the config (camera text, no microphone).
    - Maestro: the owner's invite screen, and the invite link opened signed in and signed out (opened after sign-in), with screenshots in light and dark; the full suite (this touches app-wide link handling).
    - A device check on the Pixel with a second phone (scan, share).
  - Status (2026-12-03): Android `DONE` (the human's Pixel check, steps 1–7: "everything works").
    - Local proof: Jest 1094; Maestro Groups invites 1/1 and the full suite (25/26 on a fresh emulator, the 26th, Group push offer, passed on a re-run after a slow start).
    - No database or function change. The Pixel has the new dev build with the camera.
    - iOS: `BLOCKED: Apple Developer account`.

- [x] **6.1e iOS catch-up** `[human]` (added 2026-12-10, when the human's Apple Developer account arrived: enrolled as the ministry organisation, matching D14; the Expo project stays on the personal account, the human's choice; for good since 2026-12-16, D14)
  - Why: every task since 0.3 has an iOS half marked `BLOCKED: Apple Developer account`. This task clears them in order, then hands the store-only parts to 6.4 and 6.5.
  - Stages (each one logged in PROGRESS.md as it finishes):
    - A. Account basics (human): Team ID, your role (Admin or Account Holder), the iPhone's iOS version; register the iPhone (`eas device:create`), Developer Mode on.
    - B. iPhone dev build (closes 0.3 iOS): `eas build --profile development --platform ios` run by the human (Apple sign-in and 2FA are interactive); EAS registers `net.grow365.app.dev` with Sign in with Apple and push, and makes the APNs key. Proof: build ID; app opens and hot-reloads on the iPhone.
    - C. Apple-dependent setup (SETUP §4b): Sign in with Apple key, Services ID for Android, Supabase Apple provider, `apple-token`/`delete-account` secrets (needs the human's OK), client-secret renewal reminder; Google iOS client ID in `.env.cloud` and EAS environments.
    - D. iPhone checks on cloud dev: 0.7 reader (page mode in WKWebView, tap-to-toggle full screen), 1.3 real sign-up, then one combined regression of every task since 2.4 (push via APNs, daily reminder, photo picker, camera scanner, invite links, Apple/Google/Facebook sign-in, deleting an Apple account revokes its token). Each task's iOS status updated as it passes.
    - Status (2026-12-10): A partly done (ministry organisation account; no iPhone at hand, a friend's can be borrowed); **C DONE** (Apple sign-in and Google iOS IDs set up; Apple on Android works, including revoke at deletion). **Paused by the human (2026-12-10) for UI work.** When resumed, in this order:
      1. TestFlight setup: the human checks appstoreconnect.apple.com access (Admin or App Manager); App Store Connect app record for `net.grow365.app.preview`; an EAS profile for store distribution of the preview identity; the first iOS cloud build run by the human (Apple sign-in, 2FA; EAS makes the distribution certificate and the push key); upload to TestFlight; the export-compliance answer (stage E).
         Step 1 DONE (2026-12-11): `testflight` profile; ASC app "Grow365 Preview" (6845868042); build 8 (1.4.0) in TestFlight, export compliance answered for this build (standard algorithms; not in France); installed on the borrowed iPhone through internal testing and opens.
         Step 2 DEFERRED (2026-12-11): no iPhone at hand. The owner's account and an open group created on the iPhone show on cloud dev, and the human joined that group from the Pixel; the 12-step checklist in PROGRESS (2026-12-11) is still to run.
      2. The borrowed-iPhone session through TestFlight (stage D): push, camera QR, native Apple and Google sign-in, reader feel, haptics, and an Apple ID used on both an iPhone and Android (one stored token per person).
      3. Security follow-up (for 6.2): browser sign-ins use PKCE `plain` because supabase-js finds no WebCrypto on the phone; give it a `crypto.subtle.digest` (e.g. via expo-crypto) so it uses S256. DONE (2026-12-11): `src/lib/auth/webCrypto.ts`; Jest and full Maestro (see PROGRESS); a sign-in check on a real phone is still to do.
      4. DECISIONS D7 "Known gap" sentence: update to "closed on Android (2026-12-10)" once the human OKs editing DECISIONS. DONE (2026-12-11, the human's OK).
    - Status (2026-12-16): stage D steps 1 (install), 2 (sign-up) and 4 (reader) PASSED on the iPhone with TestFlight build 12, closing the iOS halves of 0.3, 1.3 and 0.7 (0.1 closed too). Steps 3 and 5–14 of the checklist in PROGRESS (2026-12-16) wait for a longer iPhone session; 6.1e stays open until then.
    - Status (2026-12-16, later): the human: "i can say 6.1e checks pass on both devices too". Every step of the iPhone checklist passed, on the iPhone (TestFlight build 12) and the Pixel. Stage D `DONE`; stage E stays a handover to 6.4/6.5. Task `DONE`.
    - E. Handover to 6.4/6.5 (recorded, not done here): export-compliance answer (the session store uses the app's own AES-256-GCM, not only Apple's HTTPS, so `ios.config.usesNonExemptEncryption` is a legal statement for the ministry to make, not a default; unset, App Store Connect asks on each build); real app icon, App Store Connect app record, privacy manifest check, App Privacy labels, age rating, screenshots, legal pages (1.6), demo account, Expo project to the ministry organisation, prod build, TestFlight.
  - Proof: per stage, as above.

- [x] **6.1f "I did it"** `[plan-first]` `[human]` (asked for by the human on 2026-12-13; plan shown and approved the same day, decisions below)
  - Why: lets people say they put a study's Practice section into practice, share it with their groups, and see their own count grow.
  - The human's decisions (2026-12-13): shared to all the person's groups by default, any of which they can untick in the sheet; **unlimited** per study (the counter counts every share); on any study the person can open (R1/R2); with no group, it still counts and the note is kept privately.
  - Acceptance:
    - Reader: a third bar button, "I did it", with a head, heart and hands mark (expo-symbols, no new dependency). Dimmed until the study's "Practice" section is on screen, detected by a read-only injected script that watches the page's `Practice` `<h2>` (the template's sections: PRAY, Read, Process, Peek, Practice, Ponder) and sends a zod-checked `section` message; the page is never changed. A tap while dimmed explains how to unlock it. Enabling animates once with a light haptic; Reduce Motion respected. A study without a Practice heading keeps it dimmed.
    - Sheet: "You did it!", the study's day, a required note ("How did you put this into practice?", length-limited, blocked terms), group chips all selected, Share. A short celebration on success; offline and error states.
    - Groups: a `practice` post per chosen group, shown in Discussion as its own card ("<name> put <day>'s study into practice", the note, the mark), with replies, Report, Block, the 15-minute edit and Delete like other posts. Deleting an "I did it" removes it from every group and the count.
    - Home: a chip left of the streak with the mark and the count; the Profile header shows it too.
    - Notifications: `notification_prefs.group_practice` (Profile → Notifications) and a per-group switch (Group info), both default on; `notify-group-post` handles the new kind with both switches, mute and block rules.
    - Server: new migration (`practice_reports`, post kind `practice`, the two switches, RPCs to record, count and delete, and the per-group switch); access, membership and length checked in Postgres; a rate limit (proposed: 10 per person per hour, `I_DID_IT_LIMIT`), since shares are unlimited. The on-screen gate is client-side only (the server can't see the screen). SPEC: new rule R13, §6 codes, RLS matrix and test rows.
  - Steps: (1) check the Practice detection on the emulator with the sample study in page mode, and stop and report if it can't be made reliable; (2) migration and pgTAP; (3) push function and Deno tests; (4) reader button and sheet; (5) group card; (6) Home and Profile count; (7) the two switches; (8) Maestro flow `practice`, the full suite, light and dark screenshots, then the Pixel check (detection feel, haptic, a real push).
  - Proof: pgTAP for every policy and function with negative cases, Deno tests, Jest, the Maestro flow plus the full suite, screenshots checked in light and dark, and the human's device check.
  - Status (2026-12-14): `DONE`. Jest 1348, pgTAP 1245, Deno 175, all 27 Maestro flows, and the human's Pixel check (all five steps passed). Evidence: PROGRESS 2026-12-14.

- [x] **6.1g Special studies** `[plan-first]` `[human]` (asked for by the human on 2026-12-14: "a new card to the right of the Tomorrow card called Special … on special weeks like Christmas, Easter … 2 weeks before and 2 weeks after the given date … a new [Form] field called Special … No by default … Christmas, Easter, Other")
  - Why: the ministry publishes extra studies for Christmas, Easter and other events; people should find them on Home for the month around the event, apart from the daily studies.
  - The human's decisions (2026-12-14): an empty Special card shows when none is open (with the next one, if it has been added); specials don't count towards the streak; open from 14 days before to 14 days after the event date, set on the server; when specials overlap, a card for each.
  - Acceptance:
    - Form and Sheet: a new optional dropdown question "Special" (No, Christmas, Easter, Other; the human can add more). Optional, not required: Google Forms can't preselect an answer, so a required question would make the team pick "No" for every daily study; left blank it means "No" (changed 2026-12-14 while building). "No", blank or a missing column means a daily study, so older rows and today's Sheet keep working. The question's other answers make the row a special; "Study date" is the event's date.
    - Ingest: the Apps Script sends `special` (the answer's text); `ingest-study` stores it as `studies.special_label` (null for a daily study; 1–30 characters). A daily study stays one per date; a special is one per date and label, so a Christmas special and the daily study can share 25 December.
    - Rule R14 (SPEC): a published special is open to everyone signed in while their local today is within `app_config.special_window_days` (14) of its date, either side; outside that, R2 applies as for any study (a bookmark, journal entry or post keeps it). Specials are left out of the streak (R4), the groups' "today's study" and "read today" (R5), and the daily reminder.
    - Home: after Tomorrow, one card per open special, nearest date first: the label as the badge ("Christmas"; "Special" for Other), cover, title, reference, summary and "Open until 8 January". With none open, one quiet card, "No special study right now", plus "Next: Easter, from 22 March" when a later special is already in. The dots follow the cards.
    - Reader, Library, "I did it" and group study links name a special by its label ("the Christmas special"), not by its day.
    - Server: new migration (column, the two uniques, `special_window_days`, access through `can_access_study`, `home_specials()` for the open ones and the next one, specials left out of `home_studies`, the streak and `group_today`, the label in `get_study`, `my_library` and `practice_post_studies`). pgTAP for every changed function with negative cases (outside the window by a day each side, unpublished, anon, someone else, UTC+14, UTC−10, a DST change).
  - Steps: (1) migration and pgTAP; (2) `ingest-study` and the Apps Script, Deno tests; (3) Home cards and the empty card; (4) labels in the reader, Library and posts; (5) Maestro flow `specials`, light and dark screenshots, then the full suite; (6) with the human's OK, push the migration and the function to cloud dev; the human adds the Form question and pastes the new Apps Script; then the Pixel check.
  - Proof: pgTAP, Deno tests, Jest, the Maestro flow plus the full suite, screenshots checked in light and dark, and the human's check (Form → Sheet → app on the Pixel).
  - Not in this task: a push when a special opens; whether specials sit behind the paywall (Phase 7).

- [x] **6.1h "I did it": one a day, the thunder icon and Home buttons** `[plan-first]` `[human]` (asked for by the human on 2026-12-14: "change the icon on the home screen on the top right to a thunder icon that animates and explodes when its count increases … the reader screen (bottom left) … the same thunder icon … on each card on the home screen (special also but only if it is not empty), have a button to the left of the "read more" button … a hard rule where a user can only do one I did it's per day … once one is done per day, every other button of the same sort is dimmed/marked as complete … only get enabled if each bible study for the respective card button was viewed in the "Practice" section for atleast 20 seconds … even on the home screen, the user should be able to share how they put it into practice among their groups")
  - Why: one "I did it" a day makes the count mean days lived out, and the Home buttons let people say so without reopening the study.
  - The human's decisions (2026-12-14): one per person per local day, enforced on the server; deleting that day's "I did it" frees the day; the 20 seconds in Practice add up across scrolls and visits; which studies have had their 20 seconds is kept on this phone only; existing counts stay as they are (several on one day included). Replaces 6.1f's "unlimited per study".
  - Acceptance:
    - Server: new migration. `record_practice` refuses a second share on the person's local day (`private.local_date`, profile timezone, `p_now`) with `I_DID_IT_TODAY`; a deleted share doesn't count. The 10-an-hour limit stays: since deleting frees the day, it still stops delete-and-share-again from flooding pushes. New RPC `practice_status() → (practice_count, done_today)`. pgTAP with UTC+14, UTC-10, a DST change, delete frees the day, another person's share doesn't block, anon refused.
    - Icon: a thunder bolt (expo-symbols `bolt.fill` / Material `bolt`, no new dependency) replaces the head, heart and hands mark everywhere "I did it" shows (Home chip, reader tile, sheet, group card, Profile).
    - Home chip (top right): the bolt and the count; when the count goes up it bursts (sparks fly out and fade, about 500 ms, one success haptic); Reduce Motion: a colour flash only.
    - The 20 seconds: the reader adds up the time the Practice section is on screen with the app in front; at 20 s the study is marked read on this phone (kept with AsyncStorage, oldest trimmed).
    - Reader tile: asleep until 20 s in Practice (with a quiet progress fill), then awake; "Done today" and disabled once today's is done.
    - Home cards (Yesterday, Today, Tomorrow and each open special; not the empty card): an "I did it" button with the bolt left of Read more. Dimmed until that study's Practice has had its 20 s (a tap explains how); opens the same sheet (note, group chips, Share) when ready; "Done today" and disabled on every card once today's is done.
    - SPEC R13 and §6 updated; `I_DID_IT_TODAY` gets a plain message.
  - Steps: (1) migration and pgTAP; (2) app API (`practice_status`, the error); (3) the 20-second tracker; (4) bolt icon, chip burst; (5) reader tile; (6) Home buttons; (7) Maestro flow `practice` updated, the full suite, light and dark screenshots; (8) the Pixel check. Cloud: the migration needs the human's OK for `db push`.
  - Proof: pgTAP with negative cases, Jest, the Maestro flow plus the full suite, screenshots checked in light and dark, and the human's device check.

- [x] **6.1i Unread counts on groups** `[plan-first]` `[human]` (asked for by the human on 2026-12-14: "per group, i want there to be a red icon on top right of each group icon/tile showing the number of unread notifications/messages/questions/prayers (just one total number is enough). figure out how to best keep a track of the messages read per user and implement!"; plan shown and approved the same day: "yes go ahead, add it to the groups tab too")
  - Decisions (from the approved plan): read marks per member, group and tab on the server; a tab is read when looked at (loaded, refreshed, left); one total on the tile, each tab's own count inside the group; new posts and replies by others since the last look, after joining, that the person can see; "I did it" in Discussion; never their own posts, edits or "I prayed"; existing members start at zero; muted groups count in grey and stay out of the Groups tab's total; "99+" past 99; the lock moves to the picture's top left.
  - Acceptance:
    - The server counts unread posts per tab exactly as SPEC R15 says, and only for the caller; marks only move forward and go with the membership.
    - My groups tiles show the red total on their top-right corner (grey when muted), the group's tabs show their own counts, and the Groups tab shows the total of groups that aren't muted.
    - Opening a tab clears its count; new posts while away bring it back; counts refresh on focus, pull, Realtime, the app coming to the front and a group push.
  - Steps: 1 pgTAP first (`group_unread.test.sql`). 2 Migration (`group_reads`, `mark_group_read`, `group_unread_counts`, backfill), allowlist, types. 3 Badge colours (themes with contrast rules). 4 App: unread API, tile badge, tab counts, marking in the group, Groups tab badge, refreshers. 5 Jest. 6 Maestro flow with a second member posting; light and dark screenshots. 7 Cloud dev push (ask). 8 Pixel check.
  - Proof: pgTAP (every R15 matrix row, negative cases); Jest (tiles, tab counts, marking, the tab total, helpers); `npm run verify:fast`; Maestro flow + smoke, full suite (app-wide navigation changed: the tab bar); screenshots light and dark; device check on the Pixel.
- [x] **6.1j "Save" instead of "Bookmark"** (asked for by the human on 2026-12-14: "all throughout the app, can we change the concept & wording of "Bookmark" - i.e. bookmarking a study to "Save" or "Saved" depending on where its used"; plan shown and approved the same day)
  - Acceptance: no screen, screen reader label, dialog or error says "bookmark"; the reader's tile reads Save / Saved, My Studies says Saved, the delete-account list says saved studies. The icon stays. Database names (`bookmarks`, `add_bookmark`) stay; only words people see change.
  - Proof: Jest (reader tile, dialog, errors, My Studies, delete account); a search of `src/` for user-facing "bookmark"; `npm run verify:fast`; Maestro flows that read the old words updated (reader, library) and run with smoke.
- [x] **6.1k "Done today" on the study it was for** (asked for by the human on 2026-12-14: "when the I did it is completed for one study - it can be "Done today" with a tick mark showing its completed - for that card only, for the other cards keep it as its original "I did it" but greyed out"; approved the same day)
  - Acceptance: the server says which study today's share was for (`practice_status` gains `today_study_id`, a new migration); that study's Home card and its reader show "Done today" with a tick; every other card and reader shows "I did it", greyed out and unusable. A share with no study left (deleted) greys every button.
  - Proof: pgTAP (the new column, own share only, local day, null cases); Jest (cards and reader tiles in each state); `npm run verify:fast`; Maestro practice + smoke, light and dark screenshots; cloud dev push (ask); Pixel check.
- [x] **6.1l "Lou's updates": the group everyone is in** `[plan-first]` `[human]` (asked for by the human on 2026-12-14: "i also want to have a single group that by default every user is joined into. name it as "Lou's updates" - and set its description to "Updates by Lucien Fortier". - make this a group where no one can post in except for the users i tell you later on who can - so make a note about that. by default this will be the first group in the "My Groups" section and make it have a border around its outline"; plan shown and decisions taken the same day: read only, can't leave but can mute, managed on the server only)
  - Decisions: one group marked as everyone's, created by a migration with that name and description; every existing account joins, and every new one at sign-up; no 200-member cap for it; no owner in the app (no rename, picture, invite, password, delete or leave from the app; changes are made on the server when the human asks); read only: one feed with no tabs and no replies, posting only by accounts on a server-side posters list; Report and Block stay on every post; mute works; its member list and "who read today" avatars stay hidden (it holds every user); not offered when sharing "I did it" (unless the person may post); first in My groups with a brand-blue border; unread counts and pushes as for any group.
  - **Open: the posters.** The human will name who may post later. The list starts empty; they are added with a new migration and a cloud push (ask). Until then the group says "No updates yet" (its header already says "Updates by Lucien Fortier").
  - Proof: pgTAP (everyone joined, new accounts join, posting refused for members and allowed for posters, can't leave or be managed from the app, member list hidden, no cap, account deletion still works); Jest (first and outlined tile, read-only group home, Group info without member list or leave, share sheet without it); `npm run verify:fast`; Maestro groups + smoke, light and dark screenshots; cloud dev push (ask); Pixel check.
- [x] **6.1m Studies repeat every year** `[plan-first]` `[human]` (asked for by the human on 2026-12-15: "if a study is added through the google form for a specific date, for e.g. 15/12/2026 - then that same study should load in the home screen when the date is 15/12/2027 - so the bible studys/cards get reused yearly - it's the same bible studies yearly! maybe its easier if you make this change through the code rather than the form"; plan shown and approved the same day)
  - Decisions: the study for a day is the one published for that exact date, else the most recent earlier year's for the same day and month (the Form and Apps Script don't change; a study sent for a later year replaces the earlier one from that year on). Specials repeat yearly too, with the same window around their day (human, 2026-12-15). 29 February shows only a 29 February study: the human added one through the Form on 2026-12-15 (dated 29/02/2028 on cloud dev). Home and the reader show this year's date. A read counts once per year (streaks, group "read today", My Studies); saves and journal entries stay with the study across years; reads made before stay counted for their own year.
  - Acceptance:
    - The server picks each day's study as above, for the person's local day (UTC+14, UTC-10, DST), across the year boundary and in leap years.
    - Home's three cards, the reader and specials use it and show this year's date; R1/R2 access follows it.
    - Reading a study again a year later is a new read: streaks, group "read today" and My Studies count it; last year's read doesn't make this year's done.
  - Proof: pgTAP first (day mapping, access, reads per year, streak across years, specials, leap years, time zones); Jest where the app's date handling changes; `npm run verify:fast` and `npm run test:db`; full Maestro run (core date logic and Home); cloud dev push (ask); Pixel check.
- [x] **6.1n "I did it" unlocks with a padlock** (asked for by the human on 2026-12-15: "while the i did it's are still locked / being unlocked, the symbol can be a padlock symbol - and when it gets unlocked it can explode and turn into the existing thunderbolt symbol (or use a better symbol or icon if its better) - so kind of like a power up in a video game - but don't make it too video game like")
  - Decisions (Claude's, within the request): keep the bolt (it's "I did it"'s mark everywhere: posts, the count chip, the sheet); the padlock shows while locked (asleep and counting), on Home's cards and in the reader's bar; the greyed "used" state keeps the bolt; a small burst (padlock swells and goes, bolt strikes, six short sparks, under half a second), no glow, shake or extra haptic; on Home an unlock that happened while the reader was on top plays when Home is back in sight; Reduce Motion cross-fades.
  - Proof: Jest (padlock while locked, burst on unlock, waits until in sight, Reduce Motion, used keeps the bolt; Home and reader tests check the padlock); `npm run verify:fast`; Maestro practice + smoke with light and dark screenshots; motion feel on the Pixel.
- [x] **6.1o "I did it" in the journal** (asked for by the human on 2026-12-15: "when a user opens the i did it sheet, by default have none of the groups selected, the user can select which groups they'd wish to share their "i did it"'s with. also make it so that saving a i did it will add that entry into their Entries in their journal section. feel free to imagine and expand this idea ... keep everything modern ui and cool looking. if the user chooses to share with a group, it still gets added to their entries in the journal page - have a different styling to regular entries for the i did it entries. implement!")
  - Acceptance: the sheet starts with no group chosen (a tap chooses one; "Save to journal" / "Save and share with N groups"); every "I did it", shared or not, is listed in Journal → Entries with the notes, newest first, in its own style (a bolt disc on the margin rule, a card saying where it's showing: "Shared with …" or "Just for you"); chips filter All / Notes / I did it; tapping one opens its page (the day, the study (opens it), the words, the groups it's in (each opens the group), the person's total) with Delete (off the count, out of every group, out of the journal, after a confirmation); the sheet's success view offers "See it in your journal"; groups' edits and deletes show in the journal. Loading, empty (per filter), error and offline states.
  - Decisions (Claude's, within the request): no copy of the note in `journal_entries`: `practice_reports` stays the one record, and `journal_feed` lists both kinds, so the count, the groups and the journal can't disagree; an "I did it" isn't edited from the journal (a group's copy keeps its 15-minute edit, R6); "where it's showing" lists groups whose copy wasn't deleted, hidden or removed and that the person is still in.
  - Proof: pgTAP `journal_practice.test.sql` (both kinds in order, filters, one by id, the cursor across kinds, groups listed and dropped when removed or left, delete, caller and anon checks); Jest (sheet defaults and copy, the journal link; Entries rows, filters, empty states; the page, its links and Delete; parsing); `npm run verify:fast`; `npm run test:db`; Maestro practice (now also tagged journal) + journal + smoke with light and dark screenshots; the Pixel.
- [x] **6.1p Lou's updates: posters, links, YouTube and previews** `[human]` (asked for by the human on 2026-12-15: "make it so that only the users logged in with the email addresses: "nadun.c.97@gmail.com" and "lou@grow365.net" can post in the Lou's updates group. These users should be able to post external links including youtube video links which can be viewed through the app. if it's a link to an external website, you can also show a preview of that page, make it neat but also use modern ui features"; choices the same day: the addresses live in the migration, YouTube plays inline with a switch to a full-screen player, links tappable in every group)
  - Acceptance: the two named accounts post in Lou's updates once their address is confirmed (now and at sign-up), and stop if they change it; links in any group's posts are tappable and open in the in-app browser; in Lou's updates a YouTube link plays in the update (one at a time, stops when leaving), goes full screen from the same moment, and offers YouTube when it can't play; a web page link shows a preview card (picture, site, title, description) that opens it; a poster sees how the link will look while writing; the server reads pages (posters only, public https only, limits) and nobody's phone fetches them.
  - Proof: pgTAP `everyone_posters_links.test.sql`; Deno tests for `link-preview` (links, page tags, handler: auth, posters only, private addresses and redirects, limits, cache, YouTube); Jest (link finding, YouTube ids, player page and messages, navigation rules, the feed cards, full screen, Compose preview, ordinary groups); `npm run verify`; Maestro groups-lou + smoke with screenshots; the Pixel after the cloud push and deploy.
- [x] **6.1q "Did its today" on Lou's updates** `[human]` (asked for by the human on 2026-12-15: "on the lou's updates group page. on the top of the group include modern cool, statistic that shows the total did its globally for that day, each time any user completes a Did it this value gets updated. understand the idea i want you to implement, work on it for as long as you need. expand the idea, and implement everything .. you have my permission")
  - Acceptance: a card at the top of Lou's updates with today's total of everyone's "Did it"s (each on its sayer's own date, the reader's today shown); it moves live when anyone says or deletes one; the last seven days as bars and the week's total; "You're one of them" or "Add yours" (opens today's study); loading, offline and error states; numbers only; nothing on other groups.
  - Proof: pgTAP `practice_day_totals.test.sql` (the day in UTC+14 and UTC-10, totals up and down, account deletion, never below 0, the seven days incl. a DST change, caller checks, read-only for signed-in, anon refused, Realtime publication); Jest (parsing, live changes, words, the card: number, week, Live, live moves, "+N", Add yours, one of them, offline and error, not in other groups); `npm run verify`; Maestro groups-lou + smoke (a Did it from the PC moves the number live; light and dark screenshots); the Pixel after the cloud push.
- [x] **6.1r Seams between posts and entries** `[human]` (asked for by the human on 2026-12-15: "between journal entries, and between posts in groups, build or introduce a way to differentiate between successive posts - i'm talking something purely visual. this can be extremely minimalistic, but make it modern, cool, aesthetically pleasing, and relevant to the app's design so far. understand the idea i'm trying to implement, expand on it, and implement.")
  - Acceptance: SPEC §8 "Seams between posts". Group feeds: a bead under the avatars between threads; the line for a new person, the day for an older day (a heading for screen readers), the bead alone for the same person again that day; replies on a rail with elbows, nothing between a post and its replies. Journal: same-day entries share an unbroken rule with the day written once; a bead and fading line between days. Light and dark; no hex; no new dependencies.
  - Proof: Jest (`feedSeams.test.ts`; `daySeamLabel` in `dates.test.ts` with UTC+14, UTC-10 and a DST change; same-day flags in `journalLogic.test.ts`; seams in `GroupDiscussion.test.tsx` and `JournalScreens.test.tsx`); `npm run verify:fast`; Maestro `discussion,journal,lou,smoke` with `group-thread-rail-*` and `journal-same-day-*` screenshots checked in light and dark; device check on the Pixel.

- [x] **6.1s Facebook videos and reels inline in Lou's updates** `[human]` (asked for by the human on 2026-12-15: "especially within updates by lou's group - can we make facebook reels/videos/clips also viewable inline?"; sample links from the human: a regular video and a reel, both `/share/r/` links)
  - Acceptance: SPEC R16 (the Facebook bullet), §4 `link_previews`, §6 `link-preview`. A public Facebook video or reel link in Lou's updates (also share and fb.watch links) shows a card and plays inline with one tap, with sound; reels stand tall and centred; "Watch on Facebook"; one video at a time; a video Facebook won't embed gets a page card; posters see it while writing.
  - Proof: pgTAP `facebook_video_previews.test.sql`; Deno link and handler tests (share link redirects, direct links, unreadable page, not embeddable, off-Facebook redirects, bad shapes) plus a live run on the human's two links; Jest (`facebook.test.ts`, GroupDiscussion Facebook tests); `npm run verify`; Maestro `lou,smoke` with `groups-lou-facebook-*` screenshots; migration pushed and `link-preview` deployed to cloud dev (with the human's OK); device check on the Pixel.

- [x] **6.1t Clapper videos inline in Lou's updates** `[human]` (asked for by the human on 2026-12-15: "for the Lou's updates group, i also want links from the platform: "ClapperApp" … i want these links to play natively through the app as well"; sample: Dr Lou's Genesis 41 video, a `clapperapp.com/video/<id>` link with sharing extras)
  - Acceptance: SPEC R16 (the Clapper bullet), §4 `link_previews`, §6 `link-preview`. A Clapper video link in Lou's updates (with or without sharing extras) shows a card with Clapper's poster and title and plays inline with one tap, with sound and the phone's own controls; it stands tall and centred; "Watch on Clapper"; one video at a time; only an https .mp4 on myclapper.com is ever saved or played; a page with no usable file gets a page card; posters see it while writing. Clapper refuses the server (403), so the poster's phone reads Clapper's page and the server checks what it sends (the human's decision, 2026-12-15). No new native dependency.
  - Proof: pgTAP `clapper_video_previews.test.sql`; Deno link and handler tests (sharing extras dropped, no shape, bad files, unreadable page, titles) plus a live run on the human's link; Jest (`clapper.test.ts`, GroupDiscussion Clapper tests); `npm run verify`; Maestro `lou,smoke` with `groups-lou-clapper-*` screenshots; migration pushed and `link-preview` deployed to cloud dev (with the human's OK); device check on the Pixel.

- [x] **6.1u Instagram videos inline in Lou's updates** `[human]` (asked for by the human on 2026-12-15: "now in Lou's updates group i also want Instagram reels links to videos to also be played inline"; sample: grow365net's Acts 28 study, an `instagram.com/share/<x>` link)
  - Acceptance: SPEC R16 (the Instagram bullet), §4 `link_previews`, §6 `link-preview`. An Instagram share, reel, post or tv link to a video in Lou's updates shows a card with Instagram's poster and the caption's first line and plays inline with one tap, with sound and the phone's own controls, in Instagram's own embed page; it stands tall and centred; "Instagram · Reel"; "Watch on Instagram"; one video at a time; only a post code (letters, digits, _ and -) is ever saved or put in the player's address; a photo, carousel, removed or private post gets a page card; posters see it while writing; a page card saved before for an Instagram link is read again. No new native dependency.
  - Proof: pgTAP `instagram_video_previews.test.sql`; Deno link and handler tests (share links, post links, photos and carousels, another post's data, bad shapes, refused embed, sign-in redirect, off-site redirect, posters, re-reading saved cards) plus a live run on the human's link; Jest (`instagram.test.ts`, GroupDiscussion Instagram tests); `npm run verify`; Maestro `lou,smoke` with `groups-lou-instagram-*` screenshots; migration pushed and `link-preview` deployed to cloud dev (with the human's OK); device check on the Pixel; Lou's phone needs the next test build.

- [x] **6.1v Videos start as they scroll into view in Lou's updates** `[human]` (asked for by the human on 2026-12-15: "can we make it so that the videos start playing automatically as the user scrolls"; Wi-Fi and mobile data; first muted with tap for sound, then "videos autoplay with sound ON")
  - Acceptance: SPEC R16 (videos start as they scroll into view). In Lou's updates the topmost post in view with a video plays it, with sound; scrolling on stops it and starts the next; one at a time; a tapped video carries on while in view; a stopped video waits for a tap until it has left the view; nothing starts on its own with Reduce Motion; other groups and the composer are unchanged. No new dependency.
  - Proof: Jest (`videoStore.test.ts`, the YouTube page never muted, GroupDiscussion autoplay tests); `npm run verify:fast`; the full Maestro suite (the human asked for it) with the autoplay screenshots (`groups-lou-video-light`, `groups-lou-autoplay-next-light`); device check on the Pixel (feel, sound, Reduce Motion); Lou's phone needs the next test build.

- [x] **6.1w The fading line between every post** `[human]` (asked for by the human on 2026-12-16: "there needs to be a seperator between posts in Lou's updates group - i think we did this for the other groups but i don't see it here. i'm talking about something purely visual", then "make sure the fading line is in between every single post")
  - Acceptance: SPEC §8 "Seams between posts". In every group feed, every two posts (threads) have 6.1r's bead and fading line, the same person's included (a day label when the day changes); no bead-only seam is left; in group feeds the bead is the line's colour, not orange (the journal's stays orange); Lou's updates' seams have more air above and below; replies stay on their rail; the journal is unchanged.
  - Proof: Jest (`feedSeams.test.ts`, GroupDiscussion); `npm run verify:fast`; Maestro `lou` + smoke with screenshots in light and dark; device check on the Pixel.
  - Status: DONE 2026-12-16. Jest and `verify:fast` passed; Maestro full run 2026-12-16 (`2026-12-16_081812`): Lou's updates and Groups discussion passed, screenshots light and dark; Pixel device check passed (the human: "6.1w and 6.1x can be marked as sucessful").

- [x] **6.1x "I did it" starts locked again when a study comes round next year** `[human]` (asked for by the human on 2026-12-16: "i want it to be so that next year when these cards come around they are locked and have to be started over")
  - Acceptance: SPEC §8 "I did it" (the 20 seconds belong to the study on the day it's for, R1a). Within a study's three days on Home its Practice time adds up and stays (Home and the reader agree); the same study a year later starts locked with no time; time saved under the study alone is dropped. No server change.
  - Proof: Jest (`practiceReads.test.ts`, `HomeDidIt.test.tsx`, `StudyReaderScreen.test.tsx`: last year's time and old-format time don't wake it; this year's is kept for this year's day); `npm run verify:fast`; Maestro `practice` + smoke; device check on the Pixel.
  - Status: DONE 2026-12-16. Jest and `verify:fast` passed; Maestro full run 2026-12-16 (`2026-12-16_081812`): I did it passed, screenshots light and dark; Pixel device check passed (the human: "6.1w and 6.1x can be marked as sucessful").

- [ ] **6.1y The seam's dot is orange only for new posts** `[human]` (asked for by the human on 2026-12-16: "i want it to be so that the dot is orange only if the message is unread, if it has been read/viewed previously then it is the same color as the fading line"; answers the same day: the dot follows the post below it, "also make sure there is a orange dot above the newest (or top-most) post", orange until you leave, new replies count)
  - Acceptance: SPEC §8 "Seams between posts" and R15. In group feeds each seam's dot follows the post (thread) below it: orange (Warm Orange) when that post or a reply under it is new to you, the line's colour otherwise; a seam (dot and line, no day) now also sits above the newest post. "New" is written by someone else after your read mark on that tab when you opened the group (your joining time if you never looked); the marks are taken once per visit, before the tab is marked read, so new posts stay orange until you leave and are grey next time; posts arriving while you're there are orange. Offline or if the marks can't load: all grey. The journal is unchanged.
  - Server: `group_read_marks(p_group_id)` (SECURITY INVOKER) → `private.group_read_marks(p_user, p_group)` (assert_caller; NOT_MEMBER), each tab's read mark or the joining time; allowlisted in `security.test.sql`.
  - Proof: pgTAP (`group_read_marks.test.sql`: own marks, joining time before any, a mark moves it, another member's marks unchanged, non-member NOT_MEMBER, anon can't execute); Jest (the "new" rule incl. replies, own posts, blocked/hidden not shown; GroupDiscussion: orange and grey dots, the top seam, marks fetched before the tab is marked read); `npm run verify`; Maestro `discussion`, `lou` + smoke with screenshots in light and dark; device check on the Pixel (needs the migration on cloud dev: the human's OK for `supabase db push`).

- [ ] **6.1z Five groups a person can own** `[human]` (asked for by the human on 2026-12-16: "Change the max number of groups a user can create to 5. Create the appropriate UI features so the user knows his limit especially when he's about to create one")
  - Acceptance: R5. A person can own up to 5 groups (was 10); the server refuses a 6th with `GROUP_LIMIT`. Groups they own count, however they came to own them (started, or made owner); Lou's updates has no owner and never counts. Nobody on cloud dev owned more than 5 on 2026-12-16 (the most was 3); someone above it keeps their groups and can't start another. New group shows how many groups the person owns of 5 and how many they can start after this one, and says when this one is the last. At 5 (or more) New group shows, instead of the form, that they're at the limit, how to make room (delete a group, or make another member its owner) and the groups they own, each opening it. If their groups haven't loaded, the form shows with "You can own up to 5 groups" and the server still decides. A `GROUP_LIMIT` refusal says the same and refreshes My groups, so the screen turns to the limit view.
  - Server: a new migration replaces `private.create_group` with the limit 5 (no new function).
  - Proof: pgTAP (`groups.test.sql`: 5 owned → a 6th is `GROUP_LIMIT`, deleting one frees a place; a transferred group counts for its new owner); Jest (the allowance wording for 0–5 and above, the form vs the limit view, loading and error fallbacks, the refusal refresh); `npm run verify`; Maestro `groups-create` (the meter at 0 of 5) and a new `limit` flow (the last-one note on the 5th, then the limit view and a group opening from it), light and dark, + smoke; device check on the Pixel (needs the migration on cloud dev: the human's OK for `supabase db push`).

- [ ] **6.1aa Close an account, deleted after 30 days, restorable until then** `[plan-first]` `[human]` (asked for by the human on 2026-12-16: "a user if aware their data only gets deleted in 3 months. If they delete an account and come back within 3 months they should be able to continue from where they left off they probably wouldn't be the owner of a group anymore but atleast they'd be a member and see their previous posts/replies restored"; their answers the same day after the store feasibility check: 30 days, not 90; keep both options; OK to look at an email service; the ministry has confirmed)
  - Acceptance: R10 rewritten. Profile → Delete account offers **Close my account** (everything is deleted 30 days later; sign in before then to restore it) and **Delete everything now** (today's flow). Closing: groups they owned pass on as today, but a group with nobody else in it is kept, hidden, for them; the person disappears from groups (memberships set aside; posts, replies, "I did it" shares and prayers hidden from everyone, counts and unread counts leave them out); push tokens removed; every session signed out; every RPC refuses them (`ACCOUNT_CLOSED`) except the account-status and restore calls. Signing in while closed shows only "Your account is closed and will be deleted on <date>" with Restore my account / Keep it closed. Restoring puts back every membership that still has a group (as a member; as owner of a group kept for them, keeping the original joining time), unhides their posts and replies, and leaves journal, bookmarks, reading history and streak as they were (days away count as missed). After 30 days a daily job deletes the account exactly as Delete everything now does (pictures, Apple token revoked, auth user). Emails through Brevo (D16), with dates and nothing else: when an account is closed, 7 days before deletion, and when it has been deleted (also after Delete everything now), as Apple asks for a confirmation when deletion is complete.
  - Server: migration (`profiles.closed_at`, `profiles.delete_after`; a server-only table of set-aside memberships; a closed-author check in the group_posts, members and counting paths; `assert_caller` refuses closed callers; `account_status`, `close_account`, `restore_account`; Discover and join leave out groups with no members; a pg_cron job calling a new `purge-closed-accounts` function through Vault, as for D16). `delete-account` takes a mode (close or now). New error code `ACCOUNT_CLOSED` in SPEC §6.
  - App: the Delete account screen with the two choices; Welcome's notice after closing (with the date); the closed-account screen after any sign-in (email, Apple, Google, Facebook) with Restore and Keep it closed; the route guard keeps a closed account on it.
  - Docs: SPEC R10, §6, §10 rows; STORE_COMPLIANCE (Apple 5.1.1(v): timing and the delete-now option; Google: the retention window in the privacy policy and Data safety); a new DECISIONS entry; the privacy-policy wording for 1.6 (30 days, what's kept meanwhile).
  - Proof: pgTAP (close, restore, purge selection, hidden posts and counts, the guarded RPCs, negative cases: another user, anon, after the 30 days); Deno (both modes, purge auth and batches, emails without content, failures); Jest (both choices, the closed screen, restore, errors); `npm run verify`; Maestro: delete-account (now), a new close → sign in → restore flow, then the full suite (auth, session and route-guard changes); cloud dev (migration, functions, secrets, Vault, cron) only with the human's OK; device check on the Pixel.
  - Status (2026-12-16): `AWAITING DEVICE CHECK`. Built and proven locally (PROGRESS 2026-12-16). On cloud dev since 2026-12-16 (migration, both functions, secret, Vault; the daily call answered 200). Waiting on: the device check on the Pixel.

- [ ] **6.2 Security review**
  - Acceptance: every table and function covered by pgTAP; Supabase Security Advisor clean; leaked-password protection and auth rate limits configured on prod; `npm audit` reviewed; secrets audit (no `sb_secret_`, `service_role` or private keys in the repo or app bundle); reader rules re-checked.
  - Proof: the `verifier` subagent's report; grep results logged.
  - Status (2026-12-12): local parts `DONE` (pgTAP covers every table, function and bucket, enforced by `check:db-coverage` in `test:db`; local Security Advisor clean for our schemas; npm audit reviewed, the critical fixed; secrets audit of the repo, history and both bundles clean; reader rules re-checked). `BLOCKED: prod project (6.5)` for leaked-password protection and auth rate limits on prod (moved to the 6.5 checklist). Waiting on the human: OK to run the read-only Security Advisor on cloud dev, and a decision on secure password change (PROGRESS 2026-12-12).

- [ ] **6.3 Accessibility, performance and resilience**
  - Acceptance: VoiceOver and TalkBack pass on every screen; dynamic text sizes don't break layouts; cold start measured; offline and error states everywhere; optional crash reporting (Sentry free tier) if the human agrees.
  - Proof: checklist in PROGRESS.md; Maestro screenshots at the largest text size.
  - Status (2026-12-12): `AWAITING DEVICE CHECK`. Done on the emulator: label scan, offline and error states, large-text fixes with screenshots (light and dark, `npm run e2e:large-text`), full e2e 27/27, cold start median 1.10 s on the 1.4.0 Preview. Waiting on: TalkBack and cold start on the Pixel (VoiceOver when the iPhone exists), and the human's Sentry account and DSN (PROGRESS 2026-12-12).

- [ ] **6.4 Store readiness** `[human]`
  - Acceptance: everything in `docs/STORE_COMPLIANCE.md` ticked: privacy policy, support URL, web page for account deletion requests (Google Play), App Privacy and Data safety answers, age rating, screenshots, a demo account with seeded content for reviewers, review notes explaining the reader and group moderation.
  - Proof: compliance checklist with links.

- [ ] **6.5 Production and beta testing** `[human]`
  - Acceptance: prod Supabase project on the Pro plan in US East, migrations applied, secrets set, custom SMTP; EAS production builds; TestFlight and Google Play testing tracks live; a feedback channel for testers.
  - EAS production environment (found 2026-12-10, 6.1e): rename `EXPO_PUBLIC_SUPABASE_ANON_KEY` to `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, add `EXPO_PUBLIC_APP_ENV=prod`, the Google Web and production iOS client IDs (a third iOS client for `net.grow365.app`), all pointing at the prod project.
  - Prod auth settings (from 6.2): leaked-password protection on (Pro plan), auth rate limits reviewed (sign-ins and sign-ups, token verifications, emails sent; local values in `supabase/config.toml`), email code expiry well under the local 1 hour (6-digit codes; e.g. 15 minutes) with token-verification limits to match, custom SMTP, secure password change on (Auth → Email; chosen in 6.2, as in `supabase/config.toml`); then `npx supabase db advisors --remote` on prod shows no ERROR or WARN for our schemas.
  - Accounts (DECISIONS D14, changed 2026-12-16): Expo, Supabase and the content Google account stay on the developer's personal accounts; no migration. Still: the prod content pipeline with a **new** prod `INGEST_HMAC_SECRET`, and give the ministry a way into Expo and Supabase (a second owner or member) before release.
  - Proof: build IDs, migration list, smoke test against prod logged.

**Phase 6 gate:** `/phase-gate` plus a full regression on both phones.

---

## Phase 7: Subscriptions (later)

Only start when the ministry asks.
- [ ] **7.1 Offer** `[human]`: what the subscription unlocks (default: access to past studies you've saved, journaled or asked about), price, monthly/annual, trial.
- [ ] **7.2 Store products and RevenueCat**: products in App Store Connect and Play Console; RevenueCat entitlement `library`; `react-native-purchases`; paywall with the required disclosures; restore purchases; manage-subscription link.
- [ ] **7.3 Server entitlements**: `entitlements` table; `revenuecat-webhook` Edge Function (checks the Authorization header) writes it; `private.has_active_entitlement` reads it; flip `paywall_enabled` on the dev project and run the full test matrix, then prod with approval. From 2.1: add the §10.2 rows "paywall on, active entitlement → accessible" and "expired entitlement → not accessible" with real `entitlements` rows.
- [ ] **7.4 Compliance**: Apple 3.1.1/3.1.2 and Google Play subscription rules from STORE_COMPLIANCE; account deletion warns about active subscriptions. If the ministry used Apple's nonprofit fee waiver, it ends once in-app purchases ship.
