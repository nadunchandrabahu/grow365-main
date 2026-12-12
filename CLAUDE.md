# Grow365 — instructions for Claude Code

Grow365 is an iOS + Android app for Grow Ministries International's daily Bible study series. There are 365 studies, each published as an Adobe Express web page. The app shows yesterday's, today's and tomorrow's study, tracks reading streaks, and adds a private journal, study groups, profiles and notifications. Subscriptions come later: design for them now, don't build them.

## Read before working
Paths are in backticks so they are not auto-imported. Open them when you need them.
- `docs/PLAN.md`: phased tasks with acceptance criteria and required proof. Work on one task at a time.
- `docs/PROGRESS.md`: evidence log. Read the latest entry at the start of every session.
- `docs/SPEC.md`: product rules R1–R12, data model, RLS matrix, API contracts, test matrices. These rules win over your assumptions.
- `docs/DECISIONS.md`: why the stack is what it is. Don't change a decision without asking.
- `docs/STORE_COMPLIANCE.md`: Apple and Google rules that shape features.
- `docs/SETUP.md`: human-facing machine, account and phone setup.
- `.claude/rules/`: path-scoped rules for Supabase, app code, the reader and Apps Script.

## Stack (pinned; ask before swapping anything)
- Expo SDK 58 (React Native 0.88, React 19.3), TypeScript strict, Expo Router with routes in `src/app/`. Run on phones with development builds, not Expo Go.
- Supabase: Postgres + RLS, Auth (email + password, 6-digit email codes), Storage, Realtime, Edge Functions (Deno), pg_cron.
- App data: `@supabase/supabase-js`, TanStack Query (server state), Zustand (small client state), react-hook-form + zod.
- UI: StyleSheet + design tokens in `src/theme/` (no hard-coded colours), Lexend font, expo-image, react-native-webview (study reader). The home carousel is a Reanimated ScrollView (D12).
- Device: expo-secure-store (session encryption key), expo-notifications, expo-image-picker + expo-image-manipulator, expo-localization.
- Tests: Jest (jest-expo) + React Native Testing Library, pgTAP through the Supabase CLI, Deno tests for Edge Functions, Maestro E2E on the Android emulator.
- Content pipeline: Google Form → Google Sheet → Apps Script (`apps-script/`) → Edge Function `ingest-study`.
- Install packages with `npx expo install <pkg>` so versions match SDK 58. Never hand-pick versions of Expo or React Native packages.

## Commands
| Purpose | Command |
|---|---|
| Metro for development builds | `npx expo start` (add `--tunnel` if a phone can't reach the PC) |
| Build and install the Android dev build | `npx expo run:android` |
| Fast checks (the Stop hook runs this) | `npm run verify:fast` (typecheck + lint + unit tests) |
| Full checks | `npm run verify` (fast checks + `test:db` + `test:functions`) |
| Database tests | `npm run test:db` (needs Docker Desktop and `npx supabase start`) |
| Reset local database and seed | `npx supabase db reset` |
| New migration | `npx supabase migration new <name>`, then `npm run gen:types` |
| E2E tests and screenshots | `npm run e2e` (Android emulator running) |
| Dependency health | `npm run doctor` |

## How you work: prove it, then move on
1. Start by reading the latest `docs/PROGRESS.md` entry and the current task in `docs/PLAN.md`. `/next-task` runs this loop.
2. Restate the task's acceptance criteria. For tasks tagged `[plan-first]`, show a short plan and wait for approval.
3. Write tests first where practical (they should fail before the change), then implement in small steps.
4. Prove it with the proof listed on the task. Minimums:
   - Code: `npm run verify:fast` passes and new logic has unit tests.
   - Database: a pgTAP test for every policy and function, including negative cases (another user, anon, non-member). `npm run test:db` passes.
   - Edge Functions: Deno tests for validation and auth failures.
   - UI: a Maestro flow reaches the screen and saves screenshots to `artifacts/screens/`. Open the PNGs and check them in light and dark themes before saying the UI is right.
   - Which Maestro flows to run (decided by the human, 2026-11-29): normally only the flows tagged for the feature you changed (`npm run e2e -- --include-tags <tag>`) plus `npm run e2e:smoke` (Launch, Auth session, Health). Run the **full** `npm run e2e` when you change `.maestro/subflows/`, auth or session code, route guards or app-wide navigation, and always at a phase gate. Give every new flow a feature tag.
   - Anything that needs a real phone (iPhone, push, WebView feel, photo picker): write a short numbered device checklist in `docs/PROGRESS.md` and ask the human. The task stays `AWAITING DEVICE CHECK` until they confirm.
5. Log evidence in `docs/PROGRESS.md`: what changed, commands with pass/fail counts, screenshot paths, device results, follow-ups.
6. Only when every proof has passed, including any device check, tick the task in `docs/PLAN.md` and make a local commit (`feat(scope): …`). Never push.
7. Stop and summarise in plain language. Don't start the next task unless asked.

At the end of a phase, run `/phase-gate`: full checks, the `verifier` subagent, and the human's device sign-off.

Never:
- Say something works because it should. If you couldn't run it, say so and mark the task `BLOCKED: <what is needed>`.
- Skip, `.only`, delete or weaken a test, lower a threshold, or mock away the logic under test to get a green run.
- Edit a migration that has been applied anywhere. Add a new migration instead.
- Disable or bypass the Stop hook. Only the human may set `GROW365_SKIP_VERIFY=1`, for exploratory sessions.

## Hard rules
Security
- The app only holds the Supabase publishable key (`sb_publishable_…`). Secret keys (`sb_secret_…`), Apple and Google keys, and RevenueCat secrets live only in Supabase function secrets or EAS secrets; the Apps Script HMAC secret also lives in Apps Script's Script Properties. Never in code, `app.config.ts` or `EXPO_PUBLIC_*` variables.
- Every table has RLS enabled, explicit policies and pgTAP tests. Access decisions (study window, paywall, group membership) are made in Postgres, never only in the client.
- SECURITY DEFINER functions live in the `private` schema (not exposed by the API), with `set search_path = ''` and schema-qualified names. Public RPCs are thin SECURITY INVOKER wrappers that pass `auth.uid()` and `now()`. Signed-in users may execute only allowlisted private RPC bodies, each starting with `private.assert_caller(p_user)` (SPEC §4; `security.test.sql` holds the allowlist).
- The auth session is encrypted at rest with a key kept in SecureStore. Never log tokens, passwords, emails or journal text.
- The study reader is a sandboxed WebView. Follow `.claude/rules/reader.md` and never pass tokens or app data into it.

Product
- A user can open their local yesterday, today and tomorrow studies (SPEC R1), plus studies they have interacted with (R2). The paywall is a server flag (`app_config.paywall_enabled = false` until Phase 7). Write no purchase code before Phase 7.
- All date logic goes through `src/lib/dates.ts` (client) or `private.*` functions that take `p_now` (server). Feature code never calls `new Date()` directly. Tests use fixed clocks and cover UTC+14, UTC-10 and a DST change.
- Wherever group content appears, Report and Block must be available. Account deletion must keep working end to end.
- Brand tokens: Deep Blue `#004080`, Warm Orange `#F7971C`, Cream `#F5F0E6`, Light Gray `#C8C8C8`, White. Orange is never text on a light background (2.2:1 contrast). Font: Lexend.

Ask the human before
- Anything that touches a cloud project: `supabase db push`, `functions deploy`, `secrets set`, `link`. Any `eas build`, `submit`, `update` or `env` command. `git push`.
- Adding a dependency with native code or a paid service, or changing anything in `docs/DECISIONS.md`.

## Environment and known pitfalls (Windows PC)
- The repo lives outside OneDrive at a short path, such as `C:\Users\<you>\projects\grow365`. OneDrive syncing node_modules breaks builds, and long paths break Android builds.
- Three backends: local Supabase in Docker for automated tests and the Android emulator (`http://10.0.2.2:54321`), the cloud dev project for physical phones, and the cloud prod project for store builds only.
- `src/lib/env.ts` validates every `EXPO_PUBLIC_*` variable with zod at startup and shows an error screen instead of crashing. EAS builds read EAS environment variables per environment (development, preview, production); a variable missing from one environment crashes that build at launch.
- SDK 58 sets `NODE_ENV` from the command you run, which changes which `.env` files load.
- Supabase's new keys are not JWTs. Send them as the `apikey` header, never as `Authorization: Bearer`. Functions called by Apps Script set `verify_jwt = false` in `supabase/config.toml` and check the HMAC signature themselves.
- RLS failures usually show up as empty results, not errors. Tests must assert row counts, not just the absence of an error.
- There is no iOS simulator on Windows. iOS runs only on the physical iPhone through an EAS development build, which needs the Apple Developer account. Maestro runs on Android here.
- Android release and e2e builds block plain http. Only the e2e variant may allow cleartext, and only to `10.0.2.2`.
- Docker Desktop must be running before `npx supabase start`.
- Look up library docs before writing code against them, not from memory. Expo and EAS: the Expo plugin's skills and the Expo MCP docs tools (SDK 58 changed the iOS app lifecycle and Expo Router internals). Everything else (Supabase JS/CLI/Edge Functions, TanStack Query, Zustand, Reanimated, react-hook-form, zod, Jest/RNTL, pgTAP, Deno, Maestro): Context7, passing the version from `package.json`. Never put project code, keys, user data or names in a Context7 query; it goes to an outside service.

## Code conventions
- Feature folders: `src/features/<feature>/{components,hooks,api,__tests__}`. Route files in `src/app/` stay thin.
- Every interactive element has a `testID` and an accessibility label. Every screen handles loading, empty, error and offline states.
- Designing or building UI: first load the `frontend-design` and `ui-ux-pro-max` skills (plus `expo:expo-animation` for motion). Use their design thinking, but build with StyleSheet and `src/theme/` tokens; brand colours, Lexend and contrast rules win. Smooth, subtle motion where it helps (SPEC §8 Motion); never overdone; respect Reduce Motion.
- Server state lives in TanStack Query hooks under `src/features/*/api`, with one query-key factory per feature.
- Generated database types live in `src/types/database.types.ts`. Regenerate them after every migration.

## Talking to the human
The human is the developer; the ministry owns the content and the store accounts. Report in plain language: what changed, what you verified, what you could not verify, and what they need to check on their phones (short, numbered).
