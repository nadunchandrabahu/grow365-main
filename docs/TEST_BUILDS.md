# Test APKs (Android, sideloaded)

Android APKs we share with friends and testers (installed straight from the file, not through Google Play). Started 2026-12-02 at the human's request. Store builds (EAS, Google Play, App Store) are separate and come in Phase 6/7.

## Version numbers (the human's rule, 2026-12-02)

Every new test APK gets the next version. The middle number goes up in steps of 2, from 0 to 8. After `x.8.0`, the next version is the next whole number:

```
1.0.0 → 1.2.0 → 1.4.0 → 1.6.0 → 1.8.0 → 2.0.0 → 2.2.0 → … → 2.8.0 → 3.0.0 → …
```

The last number stays 0.

Android also needs a whole number (`versionCode`) that goes up by 1 with each build, so a new APK installs over the old one and keeps the tester's sign-in and data. It follows from the version:

`versionCode = (major − 1) × 5 + minor ÷ 2 + 1`

| Version | versionCode |
|---|---|
| 1.0.0 | 1 |
| 1.2.0 | 2 |
| 1.4.0 | 3 |
| 1.6.0 | 4 |
| 1.8.0 | 5 |
| 2.0.0 | 6 |
| 2.2.0 | 7 |
| 2.4.0 | 8 |
| 2.6.0 | 9 |
| 2.8.0 | 10 |

**Next version: 4.0.0 (versionCode 16).** Update this line after each build.

## How to build one

1. Set the version in `app.config.ts`: `version` (e.g. `'1.2.0'`) and `android.versionCode` (e.g. `2`). These are shared by every variant. EAS builds take `versionCode` from EAS (`appVersionSource: "remote"`), so this only matters for local APKs.
2. Make sure there's enough memory: stop our own emulator and local Metro (port 8082). The build needs about 4 GB.
3. Regenerate the native project for the Preview identity:
   ```
   APP_VARIANT=preview npx expo prebuild -p android --clean --no-install
   ```
4. Build with the cloud dev values in the environment. Load `.env.cloud` without printing it, then set `APP_VARIANT=preview` and `NODE_ENV=production`. Then run:
   ```
   cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a,x86_64 --no-daemon
   ```
   A build from a clean start takes about 20 minutes.
   Crash reporting (task 6.3, D18): builds include the Sentry module. It reports only when `.env.cloud` has `EXPO_PUBLIC_SENTRY_DSN`; without it nothing is sent. Source maps upload only when `SENTRY_AUTH_TOKEN` (with `SENTRY_ORG` and `SENTRY_PROJECT`) is set; without it the build skips the upload by itself, so nothing else needs setting.
5. Check it:
   - `aapt dump badging`: the package is `net.grow365.app.preview` and the version is the new one.
   - `apksigner verify --print-certs`: it verifies, and the SHA-1 is `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`. Google sign-in only works with this key.
   - The JS bundle contains the cloud dev URL, and no `10.0.2.2` or `:54321`.
   - Install it on the emulator and launch it.
6. Copy it to `artifacts/apk/Grow365-Preview-<version>.apk` (gitignored), and add a row to the log below.
7. Put `android/` back for development: `npx expo prebuild -p android --clean --no-install`.

What testers get:
- **App:** "Grow365 Preview", which installs beside the dev build.
- **Backend:** cloud dev.
- **Sign-in:** email and Google work. Facebook works only for people with a role on the Meta app while it's in Development mode. Apple is blocked until the Apple Developer account exists.

## iPhone viewers (Appetize)

Until the Apple Developer account exists, iPhone users can't install the app; TestFlight is the route after that. Until then they use it in the browser through Appetize, which runs an iOS simulator build:

1. `npx eas build --profile ios-simulator --platform ios` (ask the human first; it needs no Apple credentials).
2. Download the `.tar.gz` to `artifacts/ios/grow365-preview-ios-simulator-<version>.tar.gz` (1.0.0's file has no version in its name). Check Info.plist and the bundle, as for the APK.
3. The human uploads it on Appetize as a new version of the existing app, so the shared link stays the same.

It uses the same version as the APK built from the same code. In the log, the Version column then reads "(iOS sim)".

## Log

| Version | versionCode | Date | What's in it | File |
|---|---|---|---|---|
| 1.0.0 | 1 | 2026-12-02 | Everything up to task 6.1a (group tabs and "I prayed"). | `artifacts/apk/Grow365-Preview-1.0.0.apk` |
| 1.0.0 (iOS sim) | 1 | 2026-12-02 | Same code as the 1.0.0 APK, plus the iOS pods fix. EAS build `687991c9`. For Appetize. | `artifacts/ios/grow365-preview-ios-simulator.tar.gz` |
| 1.2.0 | 2 | 2026-12-03 | Adds group admins (6.1b), group pictures (6.1c), the Groups redesign, and invites with a QR code, scanner and links (6.1d). Needed by anyone in a group with an admin: 1.0.0 errors there. | `artifacts/apk/Grow365-Preview-1.2.0.apk` |
| 1.2.0 (iOS sim) | 1 | 2026-12-03 | Same code as the 1.2.0 APK. EAS build `c60ad552`. Appetize has no camera, so the scanner shows its no-camera screen there. | `artifacts/ios/grow365-preview-ios-simulator-1.2.0.tar.gz` |
| 1.4.0 | 3 | 2026-12-04 | Adds the reader's opening screen with the logo, the reading bar (Write in journal on the left, Bookmark on the right) and full-screen reading (the header and bar slide away on a tap or after 5 s); groups as tiles in a grid; a UI pass over Profile, the member sheet and My Studies; Olive and Retro themes; Discover lists only groups the person isn't in. Up to commit `0ea46e6`. | `artifacts/apk/Grow365-Preview-1.4.0.apk` |
| 1.4.0 (iOS sim) | 1 | 2026-12-04 | Same code as the 1.4.0 APK. EAS build `c647d17f`. For Appetize. | `artifacts/ios/grow365-preview-ios-simulator-1.4.0.tar.gz` |
| 1.6.0 | 4 | 2026-12-12 | Adds Continue with Apple on Android (deleting the account revokes Apple's access); browser sign-ins with PKCE S256; a new Welcome with the brand hero, rounded sheets, an in-app confirm dialog, refreshed buttons and fields, Profile and empty states; secure password change (6.2); large-text fixes, offline states with Try again, and Sentry, off until a DSN is set (6.3). Up to commit `c2d969d`. | `artifacts/apk/Grow365-Preview-1.6.0.apk` |
| 1.6.0 (iOS TestFlight) | build 9 | 2026-12-12 | Same code as the 1.6.0 APK. EAS build `b090bf39`, submission `72667f9a` to ASC app 6845868042. Replaces Appetize for iPhone testers (TestFlight since build 8, 1.4.0). | on EAS / TestFlight |
| 1.8.0 | 5 | 2026-12-14 | Adds "I did it" (6.1f), faster screens (data reused for 30 s), and the Special studies code (6.1g, not committed yet). The 6.1g migration reached cloud dev the same day, so the fourth card (Special) shows. Known bug: a special's Read more says "This study isn't on Home any more" (fixed in 2.0.0). Built from `fe019d2` plus the uncommitted 6.1g changes. | `artifacts/apk/Grow365-Preview-1.8.0.apk` |
| 2.0.0 | 6 | 2026-12-14 | Same as 1.8.0, plus the fix for a special's Read more: it opens the summary sheet ("Christmas special, open until …") instead of "This study isn't on Home any more". Built from `fe019d2` plus the uncommitted 6.1g changes. | `artifacts/apk/Grow365-Preview-2.0.0.apk` |
| 2.2.0 | 7 | 2026-12-15 | Everything up to 6.1o (same code as the TestFlight build below): "I did it" one a day and Home's buttons, unread counts on groups, Save, Done today, Lou's updates, studies repeating every year, the padlock, and "I did it" in the journal with no group chosen at first. Built from `5fad700`. | `artifacts/apk/Grow365-Preview-2.2.0.apk` |
| 2.2.0 (iOS TestFlight) | build 10 | 2026-12-15 | Everything up to 6.1o: "I did it" one a day and the Home buttons (6.1h), unread counts on groups (6.1i), Save (6.1j), Done today (6.1k), Lou's updates (6.1l), studies repeating every year (6.1m), the padlock that bursts into the bolt (6.1n), and "I did it" in the journal with no group chosen at first (6.1o). Built from `5fad700`. EAS build `e9ec3e88`, submission `1a177fd5` to ASC app 6845868042; export compliance answered by the human; ready for testers. | on EAS / TestFlight |
| 2.4.0 (iOS TestFlight) | build 11 | 2026-12-15 | Fixes the push-token loop that made every build slow (the app re-registered about 10 times a second while open; PROGRESS 2026-12-15). Also has, not yet device-checked or committed: Facebook videos and reels inline in Lou's updates (6.1s) and Clapper videos (6.1t; Clapper's site refuses the server, so Clapper links still get no card, see PROGRESS). Built from `0d29169` plus the uncommitted changes. EAS build `15fda9d9`, submission `bcff205c` to ASC app 6845868042. | on EAS / TestFlight |
| 2.6.0 (iOS TestFlight) | build 12 | 2026-12-16 | Lou's updates plays Facebook, Clapper and Instagram videos inline (6.1s, 6.1t, 6.1u), and videos start by themselves, with sound, as their post scrolls into view, one at a time (6.1v); the fading line between every post in group feeds, its dot in the line's grey (6.1w); "I did it" starts locked again when a study comes round next year (6.1x; progress saved before is dropped once); the push-token loop fix (also in 2.4.0). Built from `5e5da29`. EAS build `53018a5b`, submission `3b7611b1` to ASC app 6845868042. | on EAS / TestFlight |
| 2.6.0 | 9 | 2026-12-16 | Same code as TestFlight build 12. Checked: package `net.grow365.app.preview`, 2.6.0 / 9, SHA-1 `5E:8F:16…F6:25`, cloud dev URL and no local addresses in the bundle. Not installed on the emulator (not started, to spare memory). | `artifacts/apk/Grow365-Preview-2.6.0.apk` |
| 2.4.0 | 8 | 2026-12-15 | Same code as TestFlight build 11. Checked: package `net.grow365.app.preview`, 2.4.0 / 8, SHA-1 `5E:8F:16…F6:25`, cloud dev URL and no local addresses in the bundle; installs and opens to Welcome on the emulator. | `artifacts/apk/Grow365-Preview-2.4.0.apk` |
| 2.8.0 (iOS TestFlight) | build 13 | 2026-12-16 | Same code as the 2.8.0 APK: orange seam dots only for new posts (6.1y), at most 5 groups started per person (6.1z), and closing an account, restorable for 30 days, beside Delete everything now (6.1aa). Built from `67e4711`. EAS build `5ab683e1`, submission `f91f43eb` to ASC app 6845868042. Not device-checked yet. | on EAS / TestFlight |
| 2.8.0 | 10 | 2026-12-16 | Orange seam dots only for new posts (6.1y); a limit of 5 groups started per person, with the count shown before creating one (6.1z); closing an account (deleted after 30 days, restorable by signing in before then, with emails) next to Delete everything now (6.1aa; its migration and functions reached cloud dev the same day). Built from `f4bccbd` plus the uncommitted 6.1y, 6.1z and 6.1aa changes; none device-checked yet. Checked: package `net.grow365.app.preview`, 2.8.0 / 10, SHA-1 `5E:8F:16…F6:25`, cloud dev URL and no local addresses in the bundle; installs and opens to Welcome on the emulator. | `artifacts/apk/Grow365-Preview-2.8.0.apk` |
| 3.0.0 (iOS TestFlight) | build 14 | 2026-12-17 | Same code as the 3.0.0 APK: Your reports and Blocked people in Profile, moderators give a reason and reporters are told (6.1ab); the content filter, which warns while writing and keeps Post off for bad words, their disguises and harmful links in posts, replies, group names and descriptions, display names and "I did it" notes (6.1ac). Both migrations and `notify-group-post` reached cloud dev the same day. Built from `67e4711` plus the uncommitted 6.1ab and 6.1ac changes. EAS build `90de601c`, submission SUBMISSION_ID to ASC app 6845868042. Not device-checked yet. | on EAS / TestFlight |
| 3.0.0 | 11 | 2026-12-17 | Same code as TestFlight build 14 (6.1ab reports and blocking, 6.1ac content filter). Built from `67e4711` plus the uncommitted 6.1ab and 6.1ac changes; not device-checked yet. Checked: package `net.grow365.app.preview`, 3.0.0 / 11, SHA-1 `5E:8F:16…F6:25`, cloud dev URL and no local addresses in the bundle. Not installed on the emulator (stopped for the build, to spare memory). | `artifacts/apk/Grow365-Preview-3.0.0.apk` |
| 3.2.0 (iOS TestFlight) | build 15 | 2026-12-17 | Same code as the 3.2.0 APK: moderators get a report summary twice a day instead of an email per report (6.1ad); a push when a moderator removes your post or your group's picture (6.1ae, needs this build's new Android channel); the "account deleted" notice no longer stays on Welcome for the next account (6.1af); the Privacy Policy, Terms of Use, Frequently asked questions and Help and contact built into the app, opening in the app instead of the browser, signed in or out and offline (6.1ag). Built from `67e4711` plus the uncommitted 6.1ab–6.1ag changes; not device-checked yet. EAS build `e787ea46`, submission `cc4a5d95` to ASC app 6845868042. | on EAS / TestFlight |
| 3.2.0 | 12 | 2026-12-17 | Same code as TestFlight build 15: moderators get a report summary twice a day instead of an email per report (6.1ad); a push when a moderator removes your post or your group's picture (6.1ae, needs this build's new Android channel); the "account deleted" notice no longer stays on Welcome for the next account (6.1af); the Privacy Policy, Terms of Use, Frequently asked questions and Help and contact built into the app, opening in the app instead of the browser, signed in or out and offline (6.1ag). Checked: package `net.grow365.app.preview`, 3.2.0 / 12, SHA-1 `5E:8F:16…F6:25`, cloud dev URL and no local addresses in the bundle, the FAQ in the bundle. Not installed on the emulator (stopped for the build, to spare memory). | `artifacts/apk/Grow365-Preview-3.2.0.apk` |
| 3.4.0 (iOS TestFlight) | build 16 | 2026-12-17 | Lou's new app icon, redrawn as vectors: the home-screen icon (Android adaptive and themed, iOS), the splash, the Android push icon and the logo on Welcome and the study opening screen (6.1ah); plus everything in 3.2.0 (6.1ad–6.1ag). Built from `67e4711` plus the uncommitted 6.1ab–6.1ah changes; not device-checked yet. EAS build `211f630f`, submission `2b01fc33` to ASC app 6845868042. | on EAS / TestFlight |
| 3.4.0 | 13 | 2026-12-17 | Same code as TestFlight build 16. Lou's new app icon, redrawn as vectors: the home-screen icon (Android adaptive and themed, iOS), the splash, the Android push icon and the logo on Welcome and the study opening screen (6.1ah); plus everything in 3.2.0 (6.1ad–6.1ag). Built from `67e4711` plus the uncommitted 6.1ab–6.1ah changes; not device-checked yet. Checked: package `net.grow365.app.preview`, 3.4.0 / 13, SHA-1 `5E:8F:16…F6:25`, cloud dev URL and no local addresses in the bundle, the new logo and splash images in the resources. Not installed on the emulator (stopped). | `artifacts/apk/Grow365-Preview-3.4.0.apk` |
| 3.6.0 (iOS TestFlight) | build 17 | 2026-12-17 | Lou's exact icon (new-icon.svg) everywhere: home-screen icon (Android adaptive and themed, iOS), splash, push icon, Welcome and study logos (6.1ak); Home's bar and the streak page (6.1ai); Profile's three numbers open the current and longest streak pages and the journal's "Did it"s (6.1aj); Home's "Did it" count opens the journal's "Did it"s instead of Lou's updates (6.1al); three new themes, Sage, Starlight and Vineyard (6.1am; their migration is on cloud dev). Built from `c93aa48` plus the uncommitted 6.1ai–6.1am changes; not device-checked yet. EAS build `99699446`, submission `bcf6ec33` to ASC app 6845868042. | on EAS / TestFlight |
| 3.6.0 | 14 | 2026-12-17 | Same code as TestFlight build 17. Lou's exact icon (new-icon.svg) everywhere: home-screen icon (Android adaptive and themed, iOS), splash, push icon, Welcome and study logos (6.1ak); Home's bar and the streak page (6.1ai); Profile's three numbers open the current and longest streak pages and the journal's "Did it"s (6.1aj); Home's "Did it" count opens the journal's "Did it"s instead of Lou's updates (6.1al); three new themes, Sage, Starlight and Vineyard (6.1am; their migration is on cloud dev). Built from `c93aa48` plus the uncommitted 6.1ai–6.1am changes; not device-checked yet. Checked: package `net.grow365.app.preview`, 3.6.0 / 14, SHA-1 `5E:8F:16…F6:25`, cloud dev URL and no local addresses in the bundle, the new themes in the bundle. Not installed on the emulator (stopped). | `artifacts/apk/Grow365-Preview-3.6.0.apk` |
| 3.8.0 (iOS TestFlight) | build 18 | 2026-12-17 | Everything in 3.6.0, plus: 365 Coaching (the everyone group) can be renamed, described and given a picture by its two named editors from Group info (6.1an), and a name changes at most twice in an account's first 28 days, then once every 40 days, with Edit profile saying what's left (6.1ao). Both need their migrations on cloud dev; until then the app shows no Group details and the plain name hint. Built from `c93aa48` plus the uncommitted 6.1ai–6.1ao changes; not device-checked yet. EAS build `178c1a2f`, submission `61ccadc0` to ASC app 6845868042. | on EAS / TestFlight |
| 3.8.0 | 15 | 2026-12-17 | Same code as TestFlight build 18. Everything in 3.6.0, plus: 365 Coaching (the everyone group) can be renamed, described and given a picture by its two named editors from Group info (6.1an), and a name changes at most twice in an account's first 28 days, then once every 40 days, with Edit profile saying what's left (6.1ao). Both need their migrations on cloud dev; until then the app shows no Group details and the plain name hint. Built from `c93aa48` plus the uncommitted 6.1ai–6.1ao changes; not device-checked yet. Checked: package `net.grow365.app.preview`, 3.8.0 / 15, SHA-1 `5E:8F:16…F6:25`, cloud dev URL and no local addresses in the bundle, both new RPCs in the bundle. Not installed on the emulator (stopped). | `artifacts/apk/Grow365-Preview-3.8.0.apk` |
