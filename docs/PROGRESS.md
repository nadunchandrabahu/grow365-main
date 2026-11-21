# Progress and evidence log

Newest entry at the top. Claude adds an entry for every task attempt, using the template. Never delete entries; correct them with a new one.

## Entry template
```
### <date> · Task <id> <title> · <DONE | AWAITING DEVICE CHECK | BLOCKED: reason>
Changed: <files/areas, one line each>
Proof:
- `<command>` → <result, e.g. 42 passed, 0 failed>
- Screenshots: artifacts/screens/<name>.png (checked: <what you looked for>)
- DB tests: <file> → <n> passed
Device check (human):
1. <step> → expected <result>   [ ] iPhone  [ ] Android
Not verified / risks: <be honest>
Next: <next task or what is needed from the human>
```

---

### 2026-11-21 · Task 0.3 Development builds on both phones · Android: AWAITING DEVICE CHECK · iOS: BLOCKED: no Apple Developer account
Changed: no source changes since the entry below. Machine: the human set `LongPathsEnabled=1` and restarted (confirmed with `reg query`; Deno 2.9.8 now on PATH). Deleted stale `.cxx` CMake caches left by the failed build in five `node_modules/*/android/` folders (generated build output, recreated by Gradle).
Proof:
- `npm run verify:fast` → typecheck 0 errors, lint 0 problems, Jest 3 suites / 22 tests passed, 0 failed.
- Emulator (`Pixel_10_Pro` AVD, emulator-5554, API 36, x86_64): `npx expo run:android -d emulator-5554 --no-bundler` (log `artifacts/logs/run-android-2.log`) → **BUILD SUCCESSFUL in 5m 31s**, CMake 3.31.6 used, APK installed. `pm list packages` → `net.grow365.app.dev`.
- Pixel 10 Pro phone (`57021FDCH0031G`, API 37, arm64-v8a): `npx expo run:android -d 57021FDCH0031G --no-bundler` (log `artifacts/logs/run-android-phone.log`) → **BUILD SUCCESSFUL in 4m 21s** (arm64-v8a build), installed as `net.grow365.app.dev`. The phone also has an older `net.grow365.app` 1.0.0 (sideloaded 2026-09-13, not from this repo), so the dev app now sits beside a production-ID app as intended.
- Metro: `npx expo start --dev-client` (log `artifacts/logs/metro.log`). First Android bundle 165 s (cold cache). The emulator's first load stuck at "Bundling 22%" during the cold bundle; a force-stop and relaunch loaded it fine. Dev menu shows "Grow365 Dev, Runtime version: exposdk:58.0.0". Phone loaded over Wi-Fi from `192.168.0.90:8081`.
- Hot reload: temporarily changed the heading in `src/app/index.tsx` to "Grow365 hot reload". Both devices updated without a rebuild, then went back to "Grow365" when reverted (`git status` clean for that file).
- Screenshots checked (right app, real heading, no red box or error overlay; light only, because themes arrive in 0.5):
  - `artifacts/screens/0.3-emulator-dev-launch.png`, `0.3-emulator-hot-reload.png`, `0.3-emulator-reverted.png`
  - `artifacts/device/0.3-android-phone-hot-reload.png`, `0.3-android-phone-reverted.png` (taken over adb)
- EAS build IDs: none yet (local Android builds worked; iOS needs EAS and the Apple account).
Device check (human):
1. On the Pixel 10 Pro, open "Grow365 Dev" from the launcher while `npx expo start` runs on the PC → expected "Grow365" heading.   [ ] Android
2. Edit the heading text in `src/app/index.tsx`, save → expected the phone shows the new text within a few seconds; revert it.   [ ] Android
3. iPhone: blocked until the Apple Developer account exists. Then: `eas device:create`, `eas build --profile development --platform ios`, turn on Developer Mode, open the app against `npx expo start`, and repeat steps 1–2.   [ ] iPhone
Not verified / risks:
- iOS half not started: no Apple Developer account (expected date: unknown, so please give one for the phase gate).
- Expo project is on the personal account `nadunchandrabahu`, not the ministry organisation (D14 records the approved deviation and the move before 6.4).
- `preview`, `production` and `e2e-test` profiles are covered only by config tests; none has been built yet (e2e-test is built in 0.4).
- The cold-bundle stall on the emulator's first load may come back for Maestro in 0.4; a warm Metro cache avoids it.
- Nothing committed yet: 0.3 stays unticked until the device check and the iOS half are done.
Next: human runs the Android device check (steps 1–2). 0.4 can start meanwhile; the iOS half waits for the Apple account.

### 2026-11-21 · Task 0.3 Development builds on both phones · BLOCKED: Windows long paths off (human: admin registry change + restart)
Changed:
- `app.config.ts` replaces `app.json`. `APP_VARIANT` picks the identity: `development` (default when unset or empty, so plain `npx expo start` / `npx expo run:android` work on Windows) → "Grow365 Dev", `net.grow365.app.dev`, scheme `grow365-dev`; `preview` → "Grow365 Preview", `net.grow365.app.preview`, `grow365-preview`; `production` → "Grow365", `net.grow365.app`, `grow365`; `e2e` → preview identity + cleartext allowlist. Unknown values throw. Per-variant schemes so side-by-side installs don't fight over the same link (production keeps `grow365`).
- `plugins/with-cleartext-allowlist.js` (+ `.d.ts`): e2e only. Writes `res/xml/network_security_config.xml` (base cleartext off; only `10.0.2.2`, no subdomains) and sets `android:networkSecurityConfig` + `usesCleartextTraffic="false"`. Plain CommonJS because Expo's config loader doesn't compile TS files imported by `app.config.ts`.
- `eas.json`: `development` (dev client, internal), `preview` (internal), `production` (store, autoIncrement, remote app version), `e2e-test` (Android APK, `withoutCredentials`, `APP_VARIANT=e2e`). Every profile sets `APP_VARIANT` and an EAS `environment`.
- `expo-dev-client` ~58.0.21 installed with `npx expo install`; its config plugin added (gives the `exp+grow365://` link Maestro will use in 0.4).
- Expo project created and linked: `@nadunchandrabahu/grow365`, ID `91ca160d-caab-4c9d-a607-6210ff87e3ac` (`eas init --account nadunchandrabahu`; `eas project:info` confirms). `eas init` also set the dashboard icon from the placeholder icon.
- DECISIONS D14: dated change recording the personal Expo account (approved by the human) and how to move it before 6.4.
- Machine (not in repo): installed Android SDK `cmake;3.31.6` (Ninja 1.12.1) with sdkmanager; created `%USERPROFILE%\.gradle\gradle.properties` with `android.cmakeVersion=3.31.6` (per Expo's Windows long-paths guide; EAS builds unaffected). NDK 27.1 and CMake 3.22.1 were auto-installed by the first build.
Proof so far:
- Tests written first: `app-config.test.ts` and `eas-json.test.ts` failed (missing `app.config` / `eas.json`), then passed.
- `npm run verify:fast` → typecheck 0 errors, lint 0 problems, Jest 3 suites / 22 tests passed, 0 failed.
- Mutation check: removing `env` from the production profile → 1 eas-json test failed; restored → 9/9 passed.
- `npx expo config --type introspect`: e2e manifest has `networkSecurityConfig=@xml/network_security_config`, `usesCleartextTraffic=false`; development and production have neither.
- `APP_VARIANT=staging npx expo config` → fails with "Unknown APP_VARIANT".
- `npx expo run:android -d emulator-5554 --no-bundler` (log `artifacts/logs/run-android-1.log`) → **BUILD FAILED in 18m 22s**: `:app:buildCMakeDebug[x86_64]` ninja "Filename longer than 260 characters" (react-native-gesture-handler codegen object). Cause: `LongPathsEnabled=0` and the default CMake 3.22.1 ships Ninja 1.10.2. Project path is already short (`C:\projects\Grow365`).
Human, to unblock:
1. PowerShell **as administrator**: `New-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem" -Name "LongPathsEnabled" -Value 1 -PropertyType DWORD -Force`
2. Restart the PC (this also lets Claude Code see Deno on PATH).
3. Reopen Claude Code in the project and say "continue 0.3".
Remaining after that: build + install on emulator and the Pixel 10 Pro (`57021FDCH0031G`), confirm launch and hot reload, device checklist; iOS half stays BLOCKED (no Apple Developer account).
Not verified / risks: no Android build has succeeded yet; nothing committed (0.3 changes are in the working tree).
Next: rerun the Android build after the restart.

### 2026-11-21 · Task 0.2 Scaffold the app · DONE
Changed:
- Scaffolded with `npx create-expo-app@latest grow365-scaffold --template default@sdk-58 --no-install` in `C:\projects\_scaffold`, then merged in: `package.json`, `app.json`, `tsconfig.json`, `assets/`, `src/`, `.vscode/`. Not copied: the template's `.git`, LICENSE, README, `AGENTS.md` (CLAUDE.md covers it), `scripts/reset-project.js`, `.claude/settings.json` (it only enables the Expo plugin; SETUP §4 installs that).
- Versions: expo ~58.0.26, react-native 0.88.1, react 19.3.0, expo-router ~58.0.32, TypeScript ~6.0.3.
- Example screens, components, hooks, constants and demo images removed. Routes in `src/app/` (`_layout.tsx` = plain Stack; `index.tsx` = "Grow365" placeholder heading). Template icon/splash images kept as placeholders until 0.5.
- `app.json`: name Grow365, slug `grow365`, scheme `grow365` (0.3 moves this to `app.config.ts`).
- `tsconfig.json`: strict, `@/*` → `src/*`, `types: ["jest"]` (TypeScript 6 no longer loads `@types/*` automatically).
- ESLint via `expo lint` (`eslint.config.js`, eslint-config-expo + eslint-config-prettier). Prettier (`.prettierrc.json`, `.prettierignore` excludes Markdown, `.claude/`, `assets/`, `Design/` so hand-written docs aren't reformatted).
- Jest with `jest-expo` preset, React Native Testing Library 14, `src/__tests__/root-layout.test.tsx` (renders the real root layout + home route through `expo-router/testing-library`).
- npm scripts exactly as SPEC §9 (plus `start`, `android`, `ios`). Supabase CLI 3.2.0 as a dev dependency.
- `.gitignore` merged (template + `.env`, `artifacts/`, `secrets/`, `.claude/.state/`, `.claude/settings.local.json`, service-account JSON, Supabase temp dirs). `.gitattributes` forces LF so Prettier passes on Windows checkouts.
- `git init -b main` and first commit.
Proof:
- Smoke test written first: failed against the template layout (suite error in template code), passed after the rewrite. Mutation check: renaming the heading makes it fail ("Unable to find an element with role: header, name: Grow365"); reverted.
- `npm run verify:fast` → typecheck 0 errors, lint 0 problems, Jest 1 suite / 1 test passed, 0 failed.
- `npm run format:check` → all matched files use Prettier style.
- `npm run doctor` → expo-doctor 20/20 checks passed; `expo install --check`: dependencies up to date.
- Stop hook: `node .claude/hooks/verify-gate.mjs` → ran `verify:fast`, exit 0, wrote `.claude/.state/last-green`; second run with no changes → exit 0 (fingerprint skip).
- `git check-ignore` confirms `.env`, `.claude/settings.local.json`, `.claude/.state/`, `node_modules`, `artifacts/`, `secrets/` are ignored. `git ls-files --eol` → 34 text files LF, 13 binaries.
Device check (human): none for this task (first run on devices is 0.3).
Not verified / risks:
- The app has not been run on an emulator or phone yet (no Android SDK; that's 0.3).
- `npm audit`: 3 moderate advisories in template dependencies; not reviewed yet (task 6.2).
- npm 11 left `@parcel/watcher`'s install script unapproved (`npm install-scripts ls`); it ships prebuilt binaries and nothing failed. Revisit if Metro file watching misbehaves.
- The Expo plugin skills/MCP docs weren't available in this session; the template output and installed packages were used as the source of truth instead.
- `Design/` (≈14 MB of source artwork) and `check-these.md` are committed; say if you'd rather keep them out of git.
Next: 0.3 Development builds on both phones (needs Android Studio + SDK 36, JDK 17, `ANDROID_HOME`/`JAVA_HOME`, Android phone with USB debugging; iPhone half needs the Apple account).

### 2026-11-19 · Task 0.1 Accounts and machine setup · BLOCKED: human setup pending (accounts, Android toolchain, Maestro, Deno, phones)
Changed: moved the duplicate `plan/` kit out of the repo to `C:\projects\grow365-plan-kit` (before `git init`). No code.
Human agreed (2026-11-19) to start 0.2 while 0.1 stays open; 0.2 needs nothing below that is missing.
Proof (tool checks, 2026-11-19):
- `node -v` → v24.22.3 ✅
- `git --version` → 2.47.0.windows.2 ✅; `git config --global core.longpaths` → true ✅
- `docker --version` → 29.9.2 ✅ (daemon not running)
- `deno --version` → not found ❌
- `maestro --version` → not found ❌
- `eas --version` → eas-cli/24.1.2 ✅ (27.10.0 available; update recommended)
- `adb devices` → no devices ❌
- `java` → 21.0.5, `JAVA_HOME` unset; no JDK 17 ❌. `ANDROID_HOME` unset, no Android SDK at `%LOCALAPPDATA%\Android\Sdk` ❌

SETUP checklist (target dates: human to fill in)
§1 Accounts
- [ ] D-U-N-S number · target: ____
- [ ] Apple Developer Program (organisation) · target: ____
- [ ] Google Play Console (organisation) · target: ____
- [ ] Expo organisation `grow365` (ministry-owned) · target: ____
- [ ] Supabase organisation + dev project (East US) · target: ____ (needed by 0.6)
- [ ] Ministry Google account · target: ____ (needed by 2.3)
- [ ] Custom SMTP + grow365.net DNS · target: ____ (needed by 1.3)
- [ ] Or: decision to start on personal accounts written into DECISIONS.md (D14)
§2 Windows PC
- [x] Node.js 24 LTS
- [x] Git for Windows + `core.longpaths`
- [x] VS Code + Claude Code
- [ ] Android Studio, SDK Platform 36, Pixel API 36 emulator, `ANDROID_HOME` · target: ____ (needed by 0.3)
- [ ] JDK 17 (Zulu) + `JAVA_HOME` · target: ____ (needed by 0.3)
- [x] Docker Desktop installed (start it before 0.6)
- [ ] Deno · target: ____ (needed by 0.6)
- [ ] Maestro CLI · target: ____ (needed by 0.4)
- [x] EAS CLI installed and logged in (personal account; update to latest)
- [ ] Firewall: allow Node.js on private networks (when prompted in 0.3)
- [x] Project outside OneDrive at `C:\projects\Grow365` (old OneDrive copy still to be removed by human)
§3 Phones
- [ ] Android: USB debugging on, listed by `adb devices` · target: ____
- [ ] iPhone: waits for the Apple account
Not verified / risks: account timelines unknown; the iOS half of 0.3 is blocked until Apple enrolment.
Next: Task 0.2 (scaffold) proceeds now; 0.1 stays open until the items above are done or dated.

### 2026-11-18 · Planning · DONE
Changed: CLAUDE.md, docs/ (PLAN, SPEC, DECISIONS, STORE_COMPLIANCE, SETUP, PROGRESS), .claude/ (settings, Stop hook, verifier agent, /next-task and /phase-gate skills, path rules), .mcp.json.
Proof:
- Stop hook tested outside the app: exits 0 before the app exists, blocks (exit 2) when `verify:fast` fails, passes and records a fingerprint when it succeeds, skips when nothing changed, and allows stopping on the second attempt.
Not verified / risks: no app code yet. Biggest open risk is the reader experience (spike 0.7). The iPhone half of Phase 0 depends on the Apple Developer account.
Next: Task 0.1 (human: accounts and installs, SETUP §1–3), then 0.2.
