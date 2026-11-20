# Check these: setup before the build

Your to-do list before and during task 0.1 (Accounts and machine setup). Status as checked on 2026-11-19.

## 1. Project location
- [x] Project copied to `C:\projects\Grow365` (outside OneDrive).
- [ ] Open `C:\projects\Grow365` in VS Code, start Claude Code there and run `/next-task`.
- [ ] Once the new session works, delete or rename the old copy at `C:\Users\nadun\OneDrive\Documents\Grow365` so nobody edits the wrong one.
- [ ] Optional: the `plan/` folder is an identical copy of the project kit plus its zip. Keep it outside the repo or delete it.

## 2. Before scaffolding (task 0.2)
- [ ] Install **Node 24 LTS**, for example with `nvm-windows` or `fnm`. You're on v26.13.0, but the plan pins 24 for Expo SDK 58.
- [ ] Run `git config --global core.longpaths true` (not set yet).

## 3. PC setup (needed by later tasks)
| Item | Found | What to do | Needed for |
|---|---|---|---|
| Git | 2.47 ✅ | Set `core.longpaths` (above) | 0.2 |
| Android Studio / SDK | Not installed | Install with SDK Platform 36; create a Pixel emulator on API 36. You only have standalone `adb` in `C:\platform-tools` | 0.3 |
| `ANDROID_HOME` | Not set | Point it at the SDK; add `platform-tools` to PATH | 0.3 |
| JDK | Java 21, `JAVA_HOME` not set | Install JDK 17 (Azul Zulu 17, as Expo recommends); set `JAVA_HOME` to it | 0.3, 0.4 |
| Maestro CLI | Missing | Install from docs.maestro.dev (needs Java 17+) | 0.4 |
| Docker Desktop | Installed, not running | Start it (WSL 2 backend) | 0.6 |
| Deno | Missing | `winget install DenoLand.Deno` | 0.6 |
| EAS CLI | Installed, logged in ✅ | Logged in to your personal Expo accounts; the plan wants a ministry-owned `grow365` organisation. Update eas-cli (a new version is available) | 0.3 |
| Firewall | — | When Windows asks, allow Node.js on private networks | 0.3 |

## 4. Accounts (start now, some take days)
- [ ] **D-U-N-S number** for Grow Ministries International. Apple and Google need it for organisation accounts, and it can take several business days.
- [ ] **Apple Developer Program** as an organisation ($99/yr, or a nonprofit fee waiver). Without it the iPhone half of Phase 0 stays blocked; Android work can go ahead.
- [ ] **Google Play Console** as an organisation ($25 once).
- [ ] **Expo organisation** `grow365`, owned by a ministry email, with you as a member.
- [ ] **Supabase organisation** owned by a ministry email, with a **dev** project in East US on the free plan. Share its publishable key (`sb_publishable_…`) in task 0.6.
- [ ] **Ministry Google account** for the content Form, Sheet and Apps Script (needed in Phase 2).
- [ ] **Custom email sending (SMTP)**, for example Resend or Brevo, with grow365.net verified through DNS (probably in Wix). Not needed until sign-up (task 1.3), but DNS changes take time.

**Decision for you:** if the ministry accounts will be slow, you can start with personal accounts. The plan asks that this choice be written into `docs/DECISIONS.md`. Moving an app between accounts later is extra work, especially with Sign in with Apple.

## 5. Phones
- [ ] **Android:** turn on Developer options and USB debugging, plug the phone in, and check that `adb devices` lists it. Nothing was connected when checked.
- [ ] **iPhone:** nothing to do until the Apple account exists.

## 6. Claude Code setup (SETUP §4)
- [ ] Install the Expo plugin: `/plugin install expo@claude-plugins-official`, then run `/mcp` and sign in to Expo.
- [ ] Optional: connect Maestro with `claude mcp add maestro -- maestro mcp`.
- Note: the `supabase-local` connection only works while `npx supabase start` is running, so a failed connection before then is expected.

## 7. Requests to send to others
- [ ] **Designer:** the files in `Design/` have rounded corners or non-square canvases. Ask for square exports with no rounded corners (sizes in SPEC §8). This isn't blocking; placeholders are used until they arrive.
- [ ] **Ministry:** legal pages (privacy, terms, support contact) for Phase 1, and moderators plus a support email for Phase 4. Start those conversations early.

## Minimum to unblock the build
Sections 1 and 2 are enough for Claude to create the app's starting code (0.2). The rest of section 3 is needed before the app can run on the emulator and your Android phone (0.3) and for the tasks after it. The accounts can keep moving in parallel.
