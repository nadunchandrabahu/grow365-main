# Setup guide (for the human)

Everything Claude can't do for you: accounts, installs on your Windows PC, and getting the app onto your iPhone and Android phone. Do section 1 first; some steps take days.

## 1. Accounts (start now)
- [ ] **D-U-N-S number for Grow Ministries International.** Needed for the organisation accounts below. Free to request through Apple's D-U-N-S lookup; it can take several business days.
- [ ] **Apple Developer Program** as an organisation (Grow Ministries International), using the grow365.net domain and someone with authority to sign for the ministry. Add yourself as Admin. $99 a year; US nonprofits that publish only free apps can request a fee waiver, which ends once in-app purchases ship.
  Needed for: installing development builds on the iPhone, TestFlight, push notifications, Sign in with Apple, in-app purchases.
- [ ] **Google Play Console** as an organisation ($25 once). Organisation accounts skip the "12 testers for 14 days" rule that new personal accounts have. Add yourself as Admin.
- [ ] **Expo**: create a free account and an organisation called `grow365`, owned by a ministry email, with you as a member.
- [ ] **Supabase**: an organisation owned by a ministry email, with you as a member. Create the **dev** project in Sydney (`ap-southeast-2`) on the free plan (D3, changed 2026-11-22). Keep the future **prod** project in a separate organisation that moves to Pro at beta.
- [ ] **Google (ministry account)**: owns the content Form, response Sheet, Apps Script and the Drive folder for uploaded covers. For now (2026-11-29, the human's choice) these live in the developer's own Google account while developing. Migrate before release (DECISIONS D14, task 6.5).
- [x] **Email sending (custom SMTP)** (dev project: Brevo, done 2026-11-28; prod still to do in 6.5): pick a provider with a free tier (Resend or Brevo, for example), verify grow365.net by adding the DNS records it gives you wherever the domain's DNS is managed (the site is built on Wix, so probably Wix's Domains page), then enter the SMTP details in Supabase → Authentication → SMTP. Until this is done, sign-up emails only reach people on the Supabase team, at two emails an hour.
  - In Brevo, turn **off** the authorised-IP restriction (Security → Authorised IPs). Supabase sends from changing IP addresses, so with it on, Brevo rejects emails at random (`525 5.7.1 Unauthorized IP address`).
- [ ] **Auth settings on each cloud project** (task 1.3; local already has them in `supabase/config.toml`). In the Supabase dashboard for the dev project (and prod later):
  1. Authentication → Sign In / Providers → Email: **Confirm email** on; **Email OTP length** 6; **Email OTP expiration** 3600 seconds.
  2. Authentication → Policies (password security): **Minimum password length** 8; **Password requirements** "Letters and digits".
  3. Authentication → Email Templates: paste `supabase/templates/confirmation.html` into **Confirm signup** (subject "Your Grow365 code") and `supabase/templates/recovery.html` into **Reset password** (subject "Reset your Grow365 password"). Both show a 6-digit code (`{{ .Token }}`) and no link.
  4. Leave **Site URL** as is: no email contains a link, so it isn't used.
  Claude can do 1–3 with `npx supabase config push` instead, but only with your OK, because it changes the cloud project.

## 2. Windows PC
- [ ] **Node.js 24 LTS** (Expo SDK 58 needs 22.13+ or 24.3+; odd-numbered versions like 25 aren't supported).
- [ ] **Git for Windows** (Claude Code uses Git Bash), then: `git config --global core.longpaths true`
- [ ] **VS Code** with the **Claude Code** extension.
- [ ] **Android Studio**: install the Android SDK (Platform 36), create an emulator (a Pixel with API 36), set `ANDROID_HOME` and add `platform-tools` to PATH.
- [ ] **JDK 17** (Expo's Android setup guide for Windows recommends Azul Zulu 17); set `JAVA_HOME`. Maestro needs Java 17+ too.
- [ ] **Docker Desktop** (WSL 2 backend), needed for local Supabase.
- [ ] **Deno**, for Edge Function tests: `winget install DenoLand.Deno`
- [ ] **Maestro CLI**, Windows install from https://docs.maestro.dev (needs Java 17+).
- [ ] **EAS CLI**: `npm install -g eas-cli`, then `eas login`
- [ ] **Firewall**: when Windows asks, allow Node.js on private networks so phones can reach the dev server.
- [ ] Put the project at a short path **outside OneDrive**, for example `C:\Users\<you>\projects\grow365`. OneDrive syncing node_modules slows everything down and can lock files; very long paths break Android builds.

## 3. Phones
**Android phone**
1. Settings → About phone → tap Build number seven times → Developer options → turn on USB debugging.
2. Plug in, accept the prompt, and check `adb devices` lists it.
3. Claude builds and installs the dev build with `npx expo run:android` (or gives you an EAS link).

**iPhone** (needs the Apple Developer account)
1. `eas device:create`, then open the link on the iPhone and install the profile it offers.
2. Claude runs (with your OK) `eas build --profile development --platform ios`; open the install link on the iPhone.
3. Turn on Settings → Privacy & Security → Developer Mode and restart when asked.
4. On the PC run `npx expo start`; open the Grow365 dev app on the iPhone and pick the server. Same Wi-Fi as the PC, or use `npx expo start --tunnel`.

Before the Apple account is ready: the App Store's Expo Go app can preview early screens only if its SDK version matches the project. In 2026 Expo Go has lagged behind new SDKs, so don't rely on it.

**Daily loop:** `npx expo start` on the PC; open the dev app on each phone; edits appear in seconds. Native changes (new native packages, app.config changes) need a new development build.

## 4. Claude Code setup (in VS Code)
1. Open the project folder and start Claude Code there (hooks and rules expect the project root).
2. Install Expo's official plugin, which adds Expo's skills and registers the Expo MCP server:
   `/plugin install expo@claude-plugins-official`, then run `/mcp` and sign in to Expo.
3. Optional, recommended: let Claude drive the Android emulator through Maestro MCP:
   `claude mcp add maestro -- maestro mcp` (if Windows can't start it, try `claude mcp add maestro -- cmd /c maestro mcp`).
4. Local Supabase MCP is already set in `.mcp.json` (`http://localhost:54321/mcp`, works while `npx supabase start` is running). Never connect Claude to the prod project with write access. If you connect the cloud dev project, scope and lock it: `https://mcp.supabase.com/mcp?project_ref=<dev-ref>&read_only=true`.
5. The Stop hook (`.claude/settings.json`) runs `node .claude/hooks/verify-gate.mjs` whenever Claude finishes a turn. It does nothing until the app is scaffolded; after that it runs `npm run verify:fast` whenever watched files changed, and sends Claude back to fix failures. Check it with `/hooks`. To pause it for an exploratory session, start VS Code with `GROW365_SKIP_VERIFY=1` set (PowerShell: `$env:GROW365_SKIP_VERIFY=1; code .`).
6. Start each working session with `/next-task`. At the end of a phase, `/phase-gate`.

## 4b. Sign in with Google, Facebook and Apple (task 6.1)
Do these for the **dev** project now (with your own Google and Meta developer accounts while developing, like the content pipeline) and again for **prod** in 6.5 under the ministry's accounts. Never paste a secret into chat or a file in the repo: put each straight into the Supabase dashboard.

**Google** (Google Cloud console, one project for Grow365):
1. Consent screen (the console now calls it **Google Auth Platform**; menu ☰ → Google Auth Platform, or search "Google Auth Platform"):
   - Overview → **Get started**. App information: App name `Grow365`, User support email (yours) → Next. Audience: **External** (not Personal, which lets only you sign in; Internal needs a Workspace organisation) → Next. Contact information: your email → Next. Finish: tick "I agree to the Google API Services: User Data Policy" → Continue → Create.
   - Data Access → **Add or remove scopes**: tick only `.../auth/userinfo.email`, `.../auth/userinfo.profile` and `openid` → Update → Save. Nothing sensitive, so no scope verification.
   - Branding: optional while developing. App logo (square 120×120 PNG, ≤ 1 MB), home page, privacy policy and terms links, and `grow365.net` under Authorized domains only once those pages are live (task 1.6); they're required before going to production.
   - Audience: leave **Testing** for dev. Because the app asks only for name, email and profile, any Google account can sign in without being a test user and sign-ins don't expire after 7 days; adding yourself under Test users → Add users does no harm. For prod (6.5): Publish app, and submit branding for verification so Google's sheet shows the Grow365 name and logo.
2. Google Auth Platform → Clients → Create client (same as APIs & Services → Credentials → Create OAuth client ID) → **Web application** (name "Grow365 Supabase"). No redirect URIs needed (the app sends Supabase an ID token). Copy its **Client ID** and **Client secret**.
3. Credentials → Create OAuth client ID → **Android**: package `net.grow365.app.dev`, SHA-1 of the key that signs your dev build (Claude gets it with `cd android && ./gradlew signingReport`, debug variant). A second Android client for `net.grow365.app.preview` (the local test APK, same debug SHA-1) was added 2026-12-02. Add more Android clients later for the EAS upload key and Google Play's app-signing key (Play Console → App integrity).
4. Credentials → Create OAuth client ID → **iOS**: bundle ID `net.grow365.app.dev` (when the Apple account exists).
5. Supabase dashboard (dev) → Authentication → Sign In / Providers → **Google**: enable; **Client IDs**: the Web client ID (and later the iOS one), comma-separated; **Client secret**: the Web client secret. Leave "Skip nonce check" off.
6. Tell Claude the **Web client ID** (and later the iOS client ID). They're public (they're inside every Google sign-in token), so they go in `.env.cloud` as `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` / `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and in the EAS environments. Without them the app hides the Google button.

**Facebook** (developers.facebook.com, a "Consumer" app, or the use case "Authenticate and request data from users with Facebook Login"):
1. Create the app (developers.facebook.com → My Apps → Create app): App details (name `Grow365 Dev`, your email) → Use cases: **Authenticate and request data from users with Facebook Login** → Business: "I don't want to connect a business portfolio yet" → Requirements → Overview → create. For Live (6.5): App settings → Basic: privacy policy URL, terms URL, **User data deletion** → "Data deletion instructions URL" (the account-deletion page from task 6.4), app icon, category.
2. Use cases → the Facebook Login use case → Customize: Permissions → **Add** next to `email` (`public_profile` is always on); nothing else. Then Facebook Login → Settings: **Valid OAuth Redirect URIs** = the Callback URL shown in Supabase's Facebook provider panel (`https://<dev-project-ref>.supabase.co/auth/v1/callback`), Save changes.
3. Supabase dashboard (dev) → Authentication → Sign In / Providers → **Facebook**: enable; paste the **App ID** and **App secret** (App settings → Basic).
4. Supabase dashboard (dev) → Authentication → URL Configuration → **Redirect URLs**: add `grow365-dev://auth/callback` and `grow365-preview://auth/callback` (the test APK; added 2026-12-02), and later `grow365://auth/callback` for store builds. While the Meta app is in Development mode, only people with an app role (App roles → Testers) can sign in with Facebook.
5. While the Meta app is in **Development** mode only people with a role on it (you, testers you add under App roles) can sign in. Switching it to **Live** needs the privacy policy and data deletion URL above, and may ask for business verification.
The app itself needs nothing from Facebook (no SDK, no App ID in the app).

**Apple** (`BLOCKED: Apple Developer account`):
1. Certificates, Identifiers & Profiles → the App ID `net.grow365.app.dev` (and `.preview`, the production one): tick **Sign in with Apple** (EAS can sync this capability when it builds).
2. Keys → new key with **Sign in with Apple**, linked to the primary App ID. Download the `.p8` file once; note the **Key ID** and your **Team ID**.
3. For Android (Apple's web page in the browser sheet): Identifiers → **Services IDs** → new, e.g. `net.grow365.app.dev.signin`; tick **Sign in with Apple** → Configure: primary App ID as above, **Domains** = `<dev-project-ref>.supabase.co`, **Return URLs** = the Callback URL shown in Supabase's Apple provider panel (`https://<dev-project-ref>.supabase.co/auth/v1/callback`).
4. Supabase dashboard → Authentication → Sign In / Providers → **Apple**: enable; **Client IDs**: the Services ID first, then `net.grow365.app.dev` (comma-separate the other bundle IDs); **Secret Key (for OAuth)**: the client-secret JWT made from the `.p8` key, Team ID, Key ID and the Services ID (Supabase's Apple guide has a generator). The iPhone's native sign-in doesn't use the secret; Android's browser sign-in does. **That secret expires after at most 6 months**: put a calendar reminder to make a new one, or Apple sign-in on Android stops working.
5. Supabase dashboard → Edge Functions → Secrets: `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` (the whole `.p8` text), `APPLE_CLIENT_IDS` (the same bundle IDs, comma-separated). `apple-token` stores the refresh token at first Apple sign-in and `delete-account` revokes it (Apple 5.1.1(v)); with an Apple token stored and these secrets missing, deleting that account fails safe (kept, "try again").

## 5. Environment variables and secrets
App variables (public by design, safe in the app bundle):
| Name | Where |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | `.env` locally; EAS environment variables for development, preview and production |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | same (the `sb_publishable_…` key) |
| `EXPO_PUBLIC_APP_ENV` | `local`, `dev` or `prod` |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (task 6.1, optional) | the Google **Web** OAuth client ID (`…apps.googleusercontent.com`). Missing: no Google button |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` (task 6.1, optional) | the Google **iOS** client ID; also gives the iOS URL scheme at build time. Missing: no Google button on iPhones |

Local files (both gitignored; `.env.example` shows the shape):
- `.env`: the local Supabase stack as the Android emulator sees it (`http://10.0.2.2:54321`, the publishable key from `npx supabase status`, `local`). Used by `npx expo start` and `npm run e2e`.
- `.env.cloud`: the cloud dev project (Sydney): `https://<project-ref>.supabase.co`, its publishable key from Project Settings → API Keys, `dev`. Used by `npm run start:cloud`, which starts Metro with these values for physical phones. Values already set in the shell win over `.env`, which is how this works.
- If a variable is missing or wrong, the app shows "This build is missing its settings" with the variable's name instead of crashing (`src/lib/env.ts`).

Secrets (never in the repo or the app):
| Name | Where |
|---|---|
| Supabase secret key (`sb_secret_…`) | available to Edge Functions automatically; nowhere else |
| `INGEST_HMAC_SECRET` | Supabase function secrets and Apps Script → Project Settings → Script Properties |
| `WEBHOOK_SHARED_SECRET` (database webhooks → notify functions) | Supabase function secrets |
| `NOTIFY_REPORT_SECRET` (task 4.4: the database → `notify-report`) | Supabase function secrets, and the same value in Supabase Vault as `notify_report_secret` |
| `BREVO_API_KEY` (task 4.4: moderator emails) | Supabase function secrets only. Create it in Brevo → SMTP & API → API keys, then paste it in Supabase → Edge Functions → Secrets yourself (never into chat or a file) |
| `NOTIFY_REPORT_SENDER` (task 4.4) | Supabase function secrets: `Grow365 <an address on the verified Brevo domain>` |
| `EXPO_ACCESS_TOKEN` (if Expo's enhanced push security is on) | Supabase function secrets |
| Apple Sign in with Apple key (`APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `APPLE_CLIENT_IDS`; task 6.1) | Supabase function secrets (used by `apple-token` and `delete-account`) |
| Google Web client secret, Facebook App secret (task 6.1) | Supabase dashboard → Authentication → Providers only |
| APNs key, FCM credentials | EAS credentials (Phase 5) |
| RevenueCat webhook auth (Phase 7) | Supabase function secrets |

Moderator emails on a cloud project (task 4.4), once per project:
1. Set the three function secrets above. Pick `NOTIFY_REPORT_SECRET` as a long random value (for example `openssl rand -hex 32`).
2. In the SQL editor, store where the function is and the same secret in Vault: `select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/notify-report', 'notify_report_url');` and `select vault.create_secret('<the same NOTIFY_REPORT_SECRET>', 'notify_report_secret');`.
3. Make each moderator: `update public.profiles set is_moderator = true where id = '<their user id>';` (Authentication → Users shows the id).
Without step 2 nothing is sent; reports still work.

When a build crashes on launch, check first that every `EXPO_PUBLIC_*` variable exists in the EAS environment that build used.

## 6. For the content team (once Phase 2 ships)
1. Open the Grow365 study Form and fill in the date, study name and the Adobe Express link (the "Share → Copy link" URL of the published page). A cover image is optional: without one the app uses the page's own preview image.
2. Within a minute the Sheet shows `Sync status`: OK, or an error in plain words in the `Error` column.
3. To fix a study, edit its row and choose Grow365 → Sync selected rows. To take one down, set `Status` to Unpublished and sync.
