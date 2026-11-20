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
