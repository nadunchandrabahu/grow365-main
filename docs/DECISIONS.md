# Decisions

Each entry: the decision, why, what else was considered, and when to revisit. Researched November 2026. Changing any of these needs the human's approval; record the change here with a date.

---

## D1. Expo (React Native) for iOS and Android
**Decision:** one TypeScript codebase on Expo SDK 58 (React Native 0.88, React 19.3) with Expo Router.
**Why:** one codebase for both stores; EAS builds iOS in the cloud, which matters because development happens on Windows; over-the-air updates for JavaScript fixes; mature libraries for everything Grow365 needs (WebView, pager, notifications, secure storage, image picking, in-app purchases through RevenueCat).
**Considered:** Flutter (good, but a second language and weaker fit with the existing Expo and Supabase experience); native Swift and Kotlin (two codebases, needs a Mac for iOS).
**Revisit:** not for the first release.

## D2. Development builds instead of Expo Go
**Decision:** phones run development builds (`expo-dev-client`): Android built locally or with EAS, iPhone built with EAS and installed through internal distribution.
**Why:** through 2026 the store versions of Expo Go have lagged behind SDK releases while waiting on App Store approval, and Expo now recommends development builds for real apps. Expo Go also can't run some libraries the app will need (Google Sign-In needs custom native code; real in-app purchases need a development build), and remote push doesn't work in Expo Go on Android. A development build behaves like the shipped app.
**Cost:** installing anything other than Expo Go on an iPhone needs the paid Apple Developer Program ($99 a year), and there's no iOS simulator on Windows. Until the Apple account exists, Expo Go from the App Store can preview early screens only if its SDK matches the project.
**Revisit:** never for the iPhone build itself; Expo Go is a convenience at most.

## D3. Supabase as the backend, in a US East region
**Decision:** Supabase (Postgres, Auth, Storage, Realtime, Edge Functions, pg_cron). Projects: local (Docker) for tests, cloud dev on the free plan, cloud prod on Pro ($25 a month) from the beta onward. Region: East US.
**Why:**
- The data is relational (users, groups, memberships, studies, interactions) and the access rules are subtle (time windows by timezone, interaction-based access, a future paywall). Postgres row-level security puts those rules next to the data, and pgTAP lets them be proven with tests.
- One service covers auth, file storage, realtime group feeds, server functions and scheduled jobs.
- The free plan (500 MB database, 1 GB files, 50,000 monthly active users) is plenty for building and testing. Free projects pause after a week of inactivity, so production goes on Pro.
- Grow Ministries International is based in Kansas and focused on the US; East US keeps most users close, and global users still get acceptable latency (images come from a CDN).
- Keep the dev project in a separate free organisation so it doesn't add compute charges once prod is on Pro.
**Change (2026-11-22, approved by the human):** the **dev** project goes in **Sydney** (`ap-southeast-2`), because the developer and the testers are in Australia and only they use it. **Prod** stays East US until the human confirms where most users are; that is decided before prod is created (task 6.5). A region can't be changed after a project is created, but dev can be recreated from the migrations at any time. Cost of the split: dev doesn't show the latency far-away users will feel; Phase 6 testing covers that against prod.
**Considered:** Firebase (document database, so access rules like R1/R2 are awkward, and read-based pricing is hard to predict); Convex (great developer experience, but access logic lives in application code rather than tested database policies, and the team already knows Supabase).
**Watch:** Supabase is retiring the old `anon` and `service_role` keys by the end of 2026. Use only publishable (`sb_publishable_…`) and secret (`sb_secret_…`) keys from day one.

## D4. Study reader: the live Adobe Express page in a native screen
**Decision:** a native reader screen hosting the live, published Adobe Express page in the system web engine (WKWebView on iOS, Android System WebView) through `react-native-webview`, with native header controls and no browser interface. The display mode (Adobe's normal page or its screen-reader-friendly `?page-mode=static` mode) is chosen in spike 0.7 and stored in `app_config.reader_mode`.
**Facts behind it:**
- Adobe offers no native SDK for viewing Express pages. Its Embed SDK brings Express *editing* tools into web applications (JavaScript only, business approval required); it doesn't render published pages in mobile apps.
- A published Express page is a JavaScript web page. The sample study uses Adobe's own scrolling engine, loads an Adobe analytics frame and a OneTrust cookie banner, and carries `og:title` (the date) and a 1024×512 `og:image`.
- Only a web engine can show the live page. Anything else (PDF export, copying the text into the app) is a snapshot that has to be re-made whenever the page changes.
**What "not a browser" means here:** no Safari or Chrome sheet, no address bar, no leaving the app. The user sees a native screen; links that point elsewhere open outside the app.
**Options considered:**
| Option | Live page | Feels native | Verdict |
|---|---|---|---|
| Native screen + WebView (normal mode) | yes | good, but Adobe's custom scrolling may feel non-native | candidate |
| Native screen + WebView (static mode) | yes | normal document scrolling, accessible, easy progress tracking; but it's an undocumented URL option and loads full-size images | candidate, needs a fallback |
| SFSafariViewController / Chrome Custom Tabs | yes | no, it's visibly a browser | rejected |
| Export to PDF or structured content rendered natively | no | yes | rejected for now; possible plan B if WebView fails review or UX |
| Adobe's webpage embed code | no, a preview card that links out | no | rejected |
**App Store risk:** guideline 4.2 rejects apps that are little more than a website. Grow365's streaks, journal, groups, reminders and profile make the reader one feature among many; keep it that way.
**Mode chosen (2026-11-22, by the human after spike 0.7 on the Pixel): page mode** (`app_config.reader_mode = "page"`, already the seeded default; no migration needed).
- Why: it works as Adobe publishes it, with no change to Adobe's page (no dependency on SPEC §12 Q9). It loaded quickly enough on the phone, and the human liked Adobe's scrolling effects. The Instagram link opened outside the app, the study text grew with Android's font size, and TalkBack read it fine. It uses about 40% less data than static mode on a new study (11.5 vs 18.4 MB, first open).
- Static mode was ruled out for now: as published it **doesn't scroll by touch** (Adobe sets `body { touch-action: pinch-zoom }`); it only scrolls with an injected style fix, which changes Adobe's page and needs the ministry's OK. It also loads full-size images.
- Completion tracking: **foreground timer only** (R3). Page mode exposes no usable scroll position, so there's no scroll-depth progress bar.
- Fallback: static mode plus the touch-action fix, if page mode breaks on iOS or with a future Adobe runtime (needs Q9 answered yes).
- Still open: the iPhone check (Apple account, around 2026-12-05) can still overturn this.
- Cost to accept: about 10–12 MB of mobile data per new study on first open (about 2 MB when revisited, thanks to Adobe's cache).
**Revisit:** if the iPhone check fails, if Adobe changes its page runtime, or if data use becomes a complaint.

## D5. Supabase Storage for app files; Google Drive only as the form's upload inbox
**Decision:** avatars and study covers live in Supabase Storage (CDN, RLS on writes). Google Drive is used only where Google Forms puts uploaded cover images; the ingest step copies them into Storage.
**Why not Drive for app files:** it isn't a CDN; serving files would need Google credentials on the server; a sharing-permission mistake would expose personal files such as avatars; and Drive's API quotas aren't designed for app traffic.

## D6. Content pipeline: Form → Sheet → Apps Script → Edge Function
**Decision:** the content team fills in a Google Form; the response Sheet is the editable source of truth; Apps Script signs each row with an HMAC and posts it to the `ingest-study` Edge Function, which validates it, upserts by date, stores the cover, and reports back into the Sheet.
**Why:** free, familiar to the ministry, easy to correct (edit the row and re-sync), auditable. The Supabase secret key never leaves Supabase; Google only holds a narrow shared secret that can be rotated.
**Considered:** the server reading the Sheet on a schedule with a Google service account (more moving parts, credentials in Supabase); an admin screen in the app (more to build and secure; maybe later).

## D7. Authentication
**Decision:** Supabase Auth with email and password first, using 6-digit email codes for verification and password reset (no deep links to configure). Sign in with Apple and Google arrive together in Phase 6, because Apple guideline 4.8 requires an Apple-equivalent option whenever a third-party login like Google is offered. The session is encrypted at rest with a key in SecureStore (Keychain/Keystore).
**Changed (2026-12-01, the human's request, task 6.1):** Facebook is added alongside Apple and Google. It uses Supabase's Facebook OAuth in a browser sheet with PKCE, not the Facebook SDK: the SDK needs a live Play Store listing before Meta accepts the Android app, and on iOS brings tracking concerns; the web flow needs no native code. Google uses `react-native-nitro-google-signin` (Android Credential Manager) and Apple `expo-apple-authentication`, both with ID tokens and a nonce. New social accounts accept the Terms in the app after their first sign-in (`accept_terms`), because there is no Terms box before the account exists.
**Changed (2026-12-01, the human's request, task 6.1):** Apple is offered on Android too, as the first button, drawn to Apple's rules (black on light themes, white on dark). It uses Supabase's Apple OAuth in the same browser sheet as Facebook (Apple has no Android SDK), which needs a Services ID and a client-secret JWT that expires every 6 months (SETUP §4b). Before opening the browser for Facebook or Apple the app reads the backend's public auth settings, so a switched-off provider shows "isn't available right now" instead of a raw error page in the sheet. Known gap, closed on Android (2026-12-10): the browser flow doesn't give the app Apple's authorization code, so at first an Apple account made on Android had no stored token to revoke at deletion. Supabase's PKCE exchange returns Apple's refresh token (issued to the Services ID), which the app now hands to the server at sign-in, so deleting such an account revokes Apple's access (checked on the human's Pixel, c39b436). Since 2026-12-11 the browser flows use PKCE S256 (WebCrypto shim backed by expo-crypto). The iPhone side is checked in 6.1e stage D.
**Must do:** custom SMTP before anyone outside the Supabase team signs up; Supabase's built-in email only reaches team members and is limited to two emails an hour. Enable leaked-password protection and review auth rate limits on prod.

## D8. Subscriptions later, through RevenueCat
**Decision:** when payments come, use in-app purchase through RevenueCat (`react-native-purchases`). RevenueCat's webhook updates an `entitlements` table, and Postgres enforces access. Until then `app_config.paywall_enabled = false` and the paywall rule is already tested both ways.
**Why:** Apple guideline 3.1.1 and Google Play require their billing for digital content; RevenueCat handles receipts, renewals, both stores and webhooks, and is free up to $2,500 of monthly tracked revenue (then 1%). Ongoing access to a growing library fits Apple's "ongoing value" rule for subscriptions (3.1.2).
**Note:** the US storefront now allows links to outside purchases, but other countries don't, so in-app purchase everywhere keeps one simple flow.

## D9. Notifications
**Decision:** the daily reminder is a local scheduled notification (no server, free, works offline). Group activity uses the Expo Push Service, triggered by a database webhook calling `notify-group-post`.
**Why:** cheapest reliable setup; one API for APNs and FCM. Remote push on iPhone needs the paid Apple account and an APNs key; Android needs FCM credentials uploaded to EAS.

## D10. Testing and verification
**Decision:** Jest with React Native Testing Library; pgTAP for database rules; Deno tests for Edge Functions; Maestro flows with screenshots on the Android emulator; human device checks for anything needing a real phone. Enforced by the Stop hook (`.claude/hooks/verify-gate.mjs`), the `verifier` subagent at phase gates, and the evidence log.
**Why:** each layer catches what the others can't. Maestro screenshots give Claude a way to look at the UI. Maestro can't drive iPhones from Windows, so iOS relies on device checks and TestFlight; iOS E2E on EAS Workflows (macOS runners) is an option later.

## D11. Styling with StyleSheet and design tokens
**Decision:** React Native StyleSheet with typed tokens and a ThemeProvider; no NativeWind or Tamagui.
**Why:** fewer build-configuration parts to break across SDK upgrades, easy multi-theme support, nothing that only works in some environments.

## D12. Home carousel with react-native-pager-view
**Decision:** a native pager with three pages and `initialPage` set to Today.
**Why:** native paging feel on both platforms, one page visible at a time. Fallback: a horizontal FlatList with `pagingEnabled`.
**Changed (2026-12-01, the human's Home redesign):** the days became cards with the neighbours peeking in, which a one-page-at-a-time pager can't show. Home now uses a horizontal Reanimated ScrollView with three cards that snaps one card per swipe. `react-native-pager-view` was removed in the next native rebuild (task 6.1), as agreed with the human.

## D13. Bundle identifiers and app variants
**Decision:** `net.grow365.app` for production, `net.grow365.app.preview` and `net.grow365.app.dev` selected by `APP_VARIANT`, so all three can be installed on one phone. Store listings and certificates belong to the ministry's developer accounts.

## D14. Who owns the accounts
**Decision:** the ministry enrols as an organisation with Apple and Google (needs a D-U-N-S number) and adds the developer as an admin. Expo and Supabase organisations are owned by a ministry email, with the developer as a member.
**Why:** the app is published under the ministry's name; new personal Google Play accounts must run a closed test with 12 testers for 14 days before going to production, while organisation accounts don't; moving an app between accounts later is extra work, especially with Sign in with Apple.
**Money:** Apple $99 a year (US nonprofits that publish only free apps can request a fee waiver; it ends once in-app purchases ship); Google $25 once.
**Change (2026-11-21, approved by the human):** the Expo project starts on the developer's personal Expo account, `@nadunchandrabahu/grow365` (EAS project ID `91ca160d-caab-4c9d-a607-6210ff87e3ac`), instead of a ministry-owned `grow365` organisation. Apple, Google and Supabase ownership is unchanged by this. To move later: create the ministry organisation, transfer the project in the Expo dashboard (project settings → transfer), update `owner` in `app.config.ts`, and re-create EAS environment variables and credentials there. Do this before the first store submission (task 6.4) so store credentials are never tied to the personal account.
**Change (2026-11-29, the human's choice):** while developing, the content pipeline (Google Form, response Sheet and Apps Script, task 2.3) runs in the **developer's own Google account**, not the ministry's. Migrate it before release (task 6.5):
1. Create the Form and Sheet again in the ministry account (`apps-script/README.md` steps 1–4), with a **new** `INGEST_HMAC_SECRET` for the production project.
2. Copy over any real study rows and run Sync all.
3. Delete the developer-account Form, Sheet and script, or remove its Script Properties.
**Change (2026-12-16, the human's choice: "we can leave as is without any issues"):** the Expo project, the Supabase organisation (dev and the future prod project) and the content Google account (Form, Sheet, Apps Script, covers folder) **stay on the developer's personal accounts**, release included. The moves planned above (Expo before 6.4, Google before 6.5) are dropped. Unchanged: Apple Developer and Google Play Console are the ministry's organisation accounts (both done), so the app is still published under the ministry's name. Still needed for prod (6.5), on the personal accounts: a prod content Form and Sheet (or the same pipeline pointed at prod) with a **new** prod `INGEST_HMAC_SECRET`. Trade-off accepted: the ministry depends on the developer's accounts for the backend, builds and content, so the developer should give the ministry a way in (for example a second owner or member on Expo and Supabase) before release.

## D15. Data access: RPC-only study reads and a private-schema allowlist
Decided 2026-11-29 (task 2.1, approved by the human).
- **Studies are read only through RPCs** (`home_studies`, later `get_study` and `my_library`). The `studies` table has RLS on, no policies and no client grants. The access rule (R1, R2) lives in one place, `private.can_access_study`, tested with fixed clocks. This replaces the SPEC §5 policy that would have called the private function.
- **Private schema:** public RPCs are SECURITY INVOKER wrappers (CLAUDE.md), and Postgres needs the caller to hold USAGE on `private` and EXECUTE on what the wrapper calls. So signed-in users get USAGE plus EXECUTE on an explicit allowlist of RPC bodies, and nothing else in `private`. Each body starts with `private.assert_caller(p_user)` (`NOT_ALLOWED` unless `p_user = auth.uid()`). The API never exposes `private` (checked: PGRST106 "Invalid schema"). `security.test.sql` enforces the allowlist.
- Rejected: SECURITY DEFINER wrappers in `public` (would break the hard rule that definer functions live only in `private`).

## D16. Moderator alerts by email through Brevo
Decided 2026-11-30 (task 4.4, chosen by the human).
- **Decision:** a new report makes the database (trigger `reports_notify_moderators`, through `pg_net`) call the `notify-report` Edge Function with only the report's id; the function emails each moderator through Brevo's transactional API. The email names the kind of report and where to look (Profile → Moderation) and nothing else: no reported words, names, reason or addresses.
- **Why Brevo:** it already sends the dev project's auth emails with grow365.net verified, so there's no new account or DNS work; the free tier (300 emails a day) is far above the expected report volume. Email works before Phase 5's push notifications and reaches moderators who aren't in the app.
- **Secrets:** the Brevo API key and the shared secret live only in the function secrets (`BREVO_API_KEY`, `NOTIFY_REPORT_SECRET`); the database keeps the function's address and the same shared secret in Supabase Vault (`notify_report_url`, `notify_report_secret`). A project without them sends nothing.
- Rejected for now: Resend (a second provider and a second domain verification); push only (waits for Phase 5 and misses moderators without the app open).
- **Changed 2026-12-17 (6.1ad, the human's request: "Stop emailing moderators on every report"; answers: twice a day, nothing when nothing is open):** the per-report trigger is gone. A pg_cron job sends `notify-report` counts only for each moderator due a summary at 08:00 or 18:00 in their own timezone; the function emails each a summary. Brevo, the secrets and Vault entries are unchanged. Trade-off accepted: a report can wait up to about 10 hours (overnight, 14) for an email; the Moderation count on Profile shows it at once, and twice a day keeps the 24-hour review target.

## D17. Group invites: app-only links, an in-app QR scanner, a plain-JavaScript QR code
Decided 2026-12-02 (task 6.1d; the human's choices with 6.1b's plan, and the go-ahead for `expo-camera` on 2026-12-02).
- **Links:** `<scheme>://invite/<group id>` (`grow365://` in store builds), opened only by the app. They don't open in a web browser or show a preview in social apps; universal links / App Links on grow365.net can replace them later (they need the site to host `apple-app-site-association` and `assetlinks.json`).
- **An invite only opens the group's page.** Joining still goes through Join and the password, so a leaked link or code gives nothing a search in Discover doesn't, and no database change was needed.
- **Scanner:** `expo-camera` (native; needs a new development build), QR codes only, camera permission asked in context, no microphone.
- **QR code:** `qrcode-generator` (MIT, plain JavaScript, no native code), drawn with views; no `react-native-svg`.
- Rejected for now: universal links (no web setup yet); the phone's own camera app (can't open `grow365://` reliably everywhere, so the in-app scanner is the dependable path).

## D18. Crash reporting with Sentry
Decided 2026-12-12 (task 6.3; the human chose to include it).
- **Decision:** `@sentry/react-native` (native; needs a new development build) on Sentry's free Developer plan (5,000 errors a month). Set up in `src/lib/crashReporting.ts`, started by the root layout.
- **What a report holds:** the error, the stack (symbolicated with source maps uploaded at build time), app version, OS and device model, the environment (`dev`, `prod`, `-debug` for development builds) and up to 30 breadcrumbs (screen changes and request URLs). **Never:** the user or IP address (`sendDefaultPii: false`), screenshots, the view hierarchy, accessibility identifiers, taps (their labels can name people), console lines, request or response bodies, URL query strings or fragments, performance traces or replays. Every string passes through `scrubText` (emails, JWTs, Supabase keys, bearer tokens).
- **Off** on the local stack (`EXPO_PUBLIC_APP_ENV=local`) and on any build without `EXPO_PUBLIC_SENTRY_DSN`, so automated tests and the emulator never send anything.
- **Secrets:** the DSN is public by design. `SENTRY_AUTH_TOKEN` (source map upload) is an EAS secret only; builds without it skip the upload (`disableAutoUpload`). In Sentry's project settings: Security & Privacy → turn on Data Scrubber and "Prevent Storing of IP Addresses".
- **Store forms:** Apple App Privacy "Crash Data" and Google Data safety "Crash logs" and "Diagnostics", not linked to the user, not used for tracking or ads; the privacy policy (task 1.6) names Sentry as a processor.
- Rejected for now: EAS Observe (app metrics, not crash reports); no crash reporting (testers' crashes would go unseen).

## D19. Closing an account: deleted after 30 days, restorable until then
Decided 2026-12-16 (task 6.1aa; the human chose 30 days, the two choices and replies hidden; the ministry confirmed).
- **Decision:** Delete account offers *Close my account* (the default) and *Delete everything now*. Closing hides the person and their posts at once, signs them out everywhere and emails the date; signing in within 30 days offers *Restore my account*, which brings back their groups (as a member where a group passed on), posts and replies. A daily job deletes the account after 30 days exactly as an immediate deletion does, with a reminder email 7 days before and a confirmation after.
- **Store rules (checked 2026-12-16):** Apple 5.1.1(v) allows a delayed deletion if the person is told how long it takes, gets a confirmation when it's done, and can also delete straight away; offering only deactivation isn't enough, so *Delete everything now* stays. Google Play asks that data be deleted within a reasonable time and that what's kept, and for how long, is disclosed (the privacy policy and the Data safety form say 30 days).
- **How:** memberships are set aside in a private table, not filtered, so every group query, count and push stays as it is; posts are hidden by one policy helper (`post_shown`). Signed-in RPCs refuse a closed account (`ACCOUNT_CLOSED`) except `restore_account`. Emails go through Brevo (D16); the job is pg_cron → `pg_net` → Edge Function with a shared secret, like D16.
- Rejected: 90 days (longer than people expect for a deletion request); deactivation only (Apple refuses it); restoring ownership of groups that passed to someone else (the new owner may have changed them).

## Cost summary while building and testing
| Service | Testing | At launch |
|---|---|---|
| Supabase | Free | Pro, $25/month |
| Expo EAS | Free (30 builds a month, up to 15 iOS; 1,000 users of over-the-air updates) | Free, or Starter $19/month if needed |
| Apple Developer Program | $99/year (or fee waiver while free) | same |
| Google Play Console | $25 once | – |
| Email (custom SMTP, e.g. Resend or Brevo free tier) | $0 | $0 at small volume |
| Expo Push, Maestro, Google Forms/Sheets/Apps Script | $0 | $0 |
| Sentry crash reporting (D18) | Free (Developer plan, 5,000 errors/month) | Free; Team $26/month only if volume needs it |
| RevenueCat (Phase 7) | – | free to $2,500 monthly tracked revenue, then 1% |
