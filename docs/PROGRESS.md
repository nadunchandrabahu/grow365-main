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

### 2026-12-18 · Task 6.1aq The phone's own encryption for the saved session · AWAITING DEVICE CHECK
- What changed: `encryptedStorage` seals and opens through an injected `AesGcm`; on phones `deviceAesGcm` (expo-crypto's native AES-GCM: CryptoKit on iOS, javax.crypto on Android). Same record format, per-item key, fresh 12-byte nonce, storage key name as associated data and 16-byte tag, so earlier records open. `@noble/ciphers` removed from the app's dependencies (the Supabase CLI, a dev tool, still pulls it in; not in the bundle). expo-crypto 58.0.9 has been in every build since 2026-11-22, so this needs no new native build. Covers the session and journal drafts (both use `createDeviceSessionStorage`).
- Tests first: the new `deviceAesGcm` suite (3) and 3 new `encryptedStorage` cases were added; the suite and 2 of the 3 cases failed before the change (the old-record case passed on the old code too, as it should); a fixed record generated with the old @noble code (`src/test/nodeAesGcm.ts` `OLD_RECORD`) opens with the new code and with the adapter, and the adapter seals byte-for-byte like the old code. All earlier storage cases kept, now through Node's AES-GCM standing in for the native module.
- `npm run verify:fast`: typecheck and lint clean; 104 suites, 1,997 tests passed.
- Emulator: after a cold boot with a session saved by the old code (from the earlier Lou's updates run), the app loaded the new code and opened signed in as Alice on Home: the native AES opened the old record.
- Full Maestro run (session code changed; local db reset, Studio paused, watchdog): 36/36 passed in 1h 53m 17s, no re-runs, no memory alert. Emulator and Metro stopped after; Studio started again.
- `verifier` subagent: PASS. It re-ran verify:fast (104 suites, 1,997 tests), decrypted OLD_RECORD independently with Node and with @noble (byte-for-byte), checked the expo-crypto calls against its iOS and Android native code (nonce bytes, associated data on both paths, tag appended and split at 16), found no JS cipher left in runtime dependencies (`npm ls --omit=dev` empty) and no weakened tests. Gaps it noted: native iOS (CryptoKit) unproven until TestFlight; the Jest mock checks `encoding` but the native side reads `outputFormat` and defaults to bytes (correct result, no change needed); no test for a native seal failure on write (it rejects like the existing disk-full path).
- Device checklist (Pixel, dev build, cloud Metro; nothing to install):
  1. Before updating: be signed in, and leave an unsaved journal draft (start an entry, go back without saving).
  2. Load the new code (cloud Metro), close the app fully and open it again: still signed in, no sign-in screen.
  3. The journal draft is still there.
  4. Sign out and sign in again, then close and reopen the app: still signed in.
  - iPhone: the same at the next TestFlight build (JS-only change; the TestFlight build installs fresh, so step 2 there means an update over build 18 keeps the session).

### 2026-12-18 · Task 6.2 Security Advisor on cloud dev · local and dev parts DONE; prod BLOCKED (6.5)
- The human's OK ("ok let's do both those"). Checked first that the CLI's linked project is cloud dev (the ref matches .env.cloud, not printed). Read-only: `npx supabase db advisors --remote --type all --level info`.
- Result: 0 ERROR. 1 WARN `auth_leaked_password_protection` (Pro plan; on the 6.5 prod checklist). INFO: `rls_enabled_no_policy` ×15 (private.everyone_editor_emails, everyone_poster_emails, report_digests, set_aside_memberships; public.apple_auth_tokens, blocked_domains, blocked_terms, group_join_attempts, group_post_removals, group_reads, group_secrets, practice_reports, prayer_marks, push_receipts_pending, studies): server-only tables, RLS on with no policies on purpose, covered by pgTAP; `unused_index` ×7 (foreign-key indexes on study_id and similar, profiles_delete_after_idx, reports_target_idx): low traffic on dev, kept.

### 2026-12-18 · Full Maestro run after 6.1ai–6.1ap · DONE
- Why the full suite: 6.1am changed a shared subflow (`.maestro/subflows/choose-theme.yaml`), and the deferred flows (groups-lou's 6.1an checks) were due. The human: "proceed with emulator flows, manage memory so it doesn't stop".
- Setup: local `npx supabase db reset`; Studio paused for the run (started again after); emulator and Metro 8082 started as standalone processes; `hide_error_dialogs` on; watchdog `memwatch2.ps1` (one dip to 0.7 GB free RAM, recovered without action; no freeze dialog).
- `npm run e2e -- -e METRO_URL=http://10.0.2.2:8082`: 35 of 36 passed in about 1 h 50 min. Failed: Lou's updates at `feed-post-0-video-player` (step 128): the feed was scrolled below the new top post, so the autoplaying player wasn't on screen (video viewability timing, seen before). Local `db reset` (the flow's "I did it" runs once a day), then `--include-tags lou`: 1/1 passed in 5m 40s. Every flow has a passing result.
- Screenshots checked: `groups-lou-link-dark.png` (orange dot and fading line between new posts in Lou's updates), plus the 6.1ap feed screenshots above.
- Emulator and Metro stopped afterwards.

### 2026-12-18 · Device checks for 6.1ap confirmed
- The human, on the Pixel (dev build, cloud dev): "all checks complete. all good". 6.1ap ticked.

### 2026-12-18 · Task 6.1ap Orange lines for new posts and replies (and the Groups line) · DONE
- What changed: in a group feed, while a thread is new to the person (the 6.1y rule behind the orange dot), the seam's fading line is orange too, still fading out (`Seam` `accentLine`). A new reply makes the rail orange from under its post's avatar down to it, and its elbow orange (`feedSeams.isNewTo`; `ThreadRail`/`ReplyElbow` in `GroupHome.tsx`); other replies' elbows stay grey. Once seen (the group reopened), all grey. The journal's line stays grey. Groups tab subtitle: "Read the daily Bible study together.". No server change.
- Tests first: 6 new Jest tests failed before the change (isNewTo ×2, feed lines, reply rail and elbows, grey once seen, journal line grey), plus 1 for the Groups line; all pass after.
- `npm run verify:fast`: typecheck and lint clean; 103 suites, 1,991 tests passed.
- Maestro (only the changed area, tag `feed-lines`): `groups-unread.yaml`, 1/1 passed in 2m 42s. Carol replies to Bob's seeded message from the PC (`group-post.js` now takes `PARENT_ID`). Screenshots checked: `artifacts/screens/groups-unread-feed-light.png` and `-dark.png` (orange dot and fading line before the new post and the day seam; orange rail and elbow to Carol's reply), `groups-unread-feed-seen-light.png` (reopened: all grey), `groups-unread-none-light.png` (the new Groups line). The first run was stopped part-way to add the Groups line; Jest workers were stopped first to free memory, and the emulator and Metro were stopped after.
- Pixel: dev build 6.1ak reinstalled over USB (no native change since), cloud Metro on 8081 with `adb reverse`; the bundle loaded.
- Device checklist (Pixel, cloud dev):
  1. Groups tab: the line under the title reads "Read the daily Bible study together."
  2. Have someone else post in a group, and reply to an older post. Open the group: the new post's dot and fading line are orange; the rail from the older post down and round to the new reply is orange.
  3. Leave the group and open it again: the line, rail and elbow are grey.
  4. Dark theme: the same orange shows clearly.

### 2026-12-17 · Device checks for 6.1ai–6.1ao confirmed
The human confirmed the phone checks for 6.1ai (Home bar and streak page), 6.1aj (Profile numbers, longest-streak page), 6.1ak (Lou's exact icon), 6.1al (Home "Did it" count → journal), 6.1am (Sage, Starlight, Vineyard), 6.1an (365 Coaching's editors) and 6.1ao (name-change limit): "i confirm those changes, commit and push to github". Ticked in PLAN; committed and pushed at their request.

### 2026-12-17 · 6.1an 365 Coaching's editors · DONE
Changed:
- Migration `20261217053910_everyone_group_editors.sql`: `private.everyone_editor_emails` (lou@grow365.net, nadun.c.97@gmail.com; RLS on, no policies, no client grants), `private.edits_everyone_group` (the everyone group, a confirmed address on the list) and `private.edits_group_details` (owner or admin, or that). `update_group`, `set_group_image` and `manages_group_folder` (the group-images folder policies) now use it. New `can_edit_group_details(p_group_id)` (INVOKER wrapper, allowlisted body) for the app. The editors aren't admins: password, members, invites, leaving and deleting are unchanged.
- Seed: locally Bob (`bob@test.local`) is on the list too, for the flow.
- App: Group info on the everyone group asks `can_edit_group_details` and, if true, shows "Group details" (Add/Change/Remove picture, Name and description) above Report group; the same rows and code as other groups' settings, without the password row.
Proof:
- pgTAP `everyone_group_editors.test.sql` 33 (failed first: no table), security allowlist; `npm run test:db` 49 files, 1,972 PASS after a reset.
- Jest `GroupDiscussion`: 3 new (editor sees Group details and opens the edit screen; Change/Remove with a picture; a failed check shows nothing), the member test also checks no editing; 2 failed first. Groups 367 PASS.
- Maestro `groups-editor` (new): first run's checks all passed but it ended on Groups, where sign-out can't start; fixed (Home first), rerun PASS 2m 7s. Screens checked: `groups-editor-info-light/dark.png`, `groups-editor-edit-light.png`. `groups-lou` gained two "no editing for Alice" checks, not run (covered by Jest; the human asked for minimal runs).
- Cloud dev: both migrations (`20261217053910_everyone_group_editors`, `20261217054648_profile_name_limit`) pushed on 2026-12-17 with the human's "Yes"; the dry run listed only these two. Read-only check: 2 editor addresses, both with a confirmed account; the 6 private bodies SECURITY DEFINER, the 2 public wrappers INVOKER; anon can execute neither wrapper; clients can't read the list; the name trigger is there.
Device check: signed in as nadun.c.97@gmail.com, Groups → 365 Coaching → Group info shows Group details; change the description and back; another account sees no Group details.

### 2026-12-17 · 6.1ao How often a name can change · DONE
Changed:
- Migration `20261217054648_profile_name_limit.sql`: `profiles.name_changed_at`, `profiles.name_changes_early` (server-set; not in the client update grant); `private.name_change_status(p_user, p_now)` (twice before created_at + 28 days, then 40 days after the last change); trigger `profiles_name_limit` (after `profiles_guard`, so trimmed) records a change and raises `NAME_CHANGE_LIMIT` when too soon; not counted: unchanged names, accept_terms (no terms yet), server changes (no caller). `name_change_status()` (INVOKER, allowlisted body) for the app.
- App: Edit profile's hint says what's left ("…twice in your first 28 days, then once every 40 days.", "…once more…", "…once every 40 days."); with none left the field and Save lock with "You can change your name again on <date>." (the profile's time zone, the phone's language); a refused save says "You’ve changed your name recently, so it can’t change again yet." The status refreshes after every save.
Proof:
- pgTAP `profile_name_limit.test.sql` 31 (pinned clock across day 28/29 and 8 March); `profiles.test.sql` column list updated; test:db as above.
- Jest `EditProfile`: 6 new (5 failed first); profile 81 PASS. `npm run verify:fast`: 103 suites, 1,985 PASS.
- Maestro `profile` (tag `name-limit` added so it runs alone): PASS 2m 37s: the "twice" hint, "once more" after the first save, locked with "You can change your name again on January 26, 2027." after the second (`edit-profile-saved-dark.png`, `edit-profile-name-locked-light.png`, checked).
- Cloud dev: pushed with 6.1an (see there).
Device check: Edit profile shows the hint; existing accounts older than 28 days get one change, then the lock.

### 2026-12-17 · Lou's updates now shows 365 Coaching's name, description and picture (cloud dev data only)
The human, 2026-12-17: "i would like to change the group details of Lou's updates - this is the fixed group. Make it have the group name, description, and group photo of the group called : "365 Coaching". delete the original 365 Coaching group. i hope we don't need to do an app rebuild for this change, except only in the database?"
- No app change or rebuild: the app shows the everyone group's name, description and picture from `groups`. Everything about the group (everyone in it, posters only, no replies, first in My groups) is keyed on `everyone` and its id, not the name.
- Done on cloud dev only (the old group existed only there), one statement at a time with the CLI's `--yes`:
  1. 365 Coaching's picture (1280×720 JPEG) copied to `group-images/00000000-0000-4000-8000-00000000a000/4a24a68b-….jpg` (the image_path check needs the group's own folder).
  2. The 365 Coaching group (`19399d5a…`, 2 members, 0 posts) deleted.
  3. The everyone group renamed "365 Coaching", with its description ("Stay connected with the author of Grow365…") and the copied picture.
  4. The old picture file removed.
- Checked (read-only): one group named 365 Coaching, the everyone group, 5 members and 12 posts kept, no files left in the old folder; the picture's public link returns 200 image/jpeg, 300,267 bytes.
- Not changed: the local database and its seed still call it "Lou's updates" (the Maestro flows `groups-lou` and `groups-create` look for that name); code and docs still call the feature "Lou's updates" (6.1l).
- Follow-up for production: the everyone group there is made by migration `20261214102108` as "Lou's updates". Before launch, give it the same name, description and picture (the picture can't be set by a migration; upload it as here). Added to PLAN 6.4.

### 2026-12-17 · 6.1al Home's "Did it" count opens the journal's "Did it"s · DONE
Changed: `HomeActions` calls `useJournalView.showDidIts()` then `router.navigate('/journal')` (the same as Profile's count, 6.1aj) instead of opening Lou's updates; `PracticeChip`'s hint is "Opens your “Did it”s in your journal". `src/features/groups/lib/everyone.ts` (only used for that link, new in 6.1ai) removed. SPEC §2 Home's bar updated; `.maestro/streak.yaml` checks the journal with "Did it" chosen instead of Lou's updates.
Proof: the 3 changed or new tests failed first, then Jest `PracticeCount`, `JournalScreens` and `home`: 173 PASS. Maestro `streak` passed (3m 52s): the count opens the journal with "Did it" checked (`artifacts/screens/home-bar-did-its-light.png`, checked).
Device check: on Home, tap the bolt count → Journal, Entries, only "Did it"s (also after leaving the journal on My Studies).

### 2026-12-17 · 6.1am Three more themes: Sage, Starlight and Vineyard · DONE
Changed:
- Colours read from the human's pictures (`c:\projects\themes`): `sage.jpg` #172621 #2A4038 #3B593F #4D734C #0D0D0D (labelled); `name-this.jpg` (a starry night) #0B1C48 #4C3971 #8B79A9 #C5A5BC (sampled from its swatches); `name-this-2.jpg` #541220 #7F2333 #B5922D #F0E3C8 #3B2C2A (labelled). Named, as asked: **Starlight** (the night sky) and **Vineyard** (wine and wheat, after the vine of John 15, the app's vine and leaves).
- `src/theme/tokens.ts`: 28 palette colours (the pictures' own, plus lighter tints where text or buttons need contrast, e.g. Starlight's lavender buttons #B6A5D9 from #8B79A9, Sage's leaf-green buttons #9BCB94). `themes.ts`: Sage (dark: forest pages and cards, misty text, leaf-green headings and buttons, #4D734C panels, #0D0D0D cover fade), Starlight (dark: midnight pages, starlit text, mauve headings, lavender buttons and edges, violet panels), Vineyard (light: wheat pages, brown ink, wine headings, buttons and icons, wine panels, gold dividers). All keep the brand orange accent and the fixed sign-in, QR and badge colours.
- Appearance offers them after Retro with a description each. Migration `20261217044251_profile_themes_sage_starlight_vineyard.sql` lets `profiles.theme` hold them (pushed to cloud dev on 2026-12-17 with the human's OK: the dry run listed only this file; read-only check: `profiles_theme_check` lists all nine themes).
- Maestro: the theme subflow scrolls to the option (nine no longer fit); `themes.yaml` covers each new theme on Home, Journal, Groups, Profile, the streak page and Appearance.
Proof:
- Contrast before writing (every rule in `themes.test.ts`): all pass; the closest is Sage's text on its picture panel, 4.6:1.
- Jest: 7 tests failed first; then `src/theme`, `settings`, `profile`: 415 PASS.
- pgTAP: `profiles.test.sql` 55 (3 new); after a local reset `npm run test:db` 47 files, 1,908 PASS. Types regenerated.
- Maestro (only the changed features, as the human asked): `--include-tags theme,streak` 2/2 passed in 9m 42s. Screens checked by eye: `artifacts/screens/theme-{sage,starlight,vineyard}-{home,journal,groups,profile,streak}.png`, `appearance-{sage,starlight,vineyard}.png`.
- `npm run verify:fast` on an idle PC: 103 suites, 1,976 PASS (the contrast rules now run for nine themes).
Device check: Profile → Appearance → each of Sage, Starlight, Vineyard: Home, Journal, a group, Profile and the streak page read well; the choice survives an app restart.

### 2026-12-17 · 6.1ak Lou's exact icon everywhere · DONE
Changed:
- `assets/images/app-icon/source/grow365-icon.svg` is now Lou's `new-icon.svg`, byte for byte (`cmp`): a Pixelmator export wrapping one 1548 × 1553 picture. The 6.1ah vector sources (background, mark, monochrome, notification, tile) are removed.
- `scripts/make-icons.cjs` rewritten: renders Lou's SVG at its own size (1500 × 1504) with resvg, takes the middle 1500 rows, and resizes with an area-weighted filter. Exports: `icon.png` 1024 and `logo.png` 384 (opaque; Lou's rounded corners filled with a least-squares fit of the artwork's own blue ground; Lou's corner radius is 20.7 %, iOS rounds 22.4 %, Welcome 25 %, the study opening screen 27 %, so the fill never shows); Android `android-foreground.png` (Lou's picture at 61 % so all of it shows in the 66 dp circle, its outer 8 % fading into) `android-background.png` (the same fitted blue, continued); `android-monochrome.png` (traced digits with their holes, solid drop); `splash.png` (Lou's rounded tile at half the canvas); `favicon.png` 48 (the tile); `notification-icon.png` 96 (the drop alone, white).
- `app.config.ts`: adaptive `backgroundColor` `#1487DF` (the fitted ground's middle); comments. README, SPEC §8 updated.
Proof:
- `icon.png` vs an independent resvg render of Lou's SVG at 1024 over all 977,274 opaque pixels: mean difference 0.18 of 255, 99.3 % within 2 levels, max 10 (resampling only).
- Contact sheet checked (`C:\Users\nadun\AppData\Local\Temp\claude\s\848311929551\scratchpad\icon-sheet.png`): iOS mask, Android circle and squircle (no seam between the layers), themed icon on dark, splash on `#004080`, notification icon, favicon. The first silhouette left the drop hollow (gaps in its rim); fixed by tracing the drop by colour distance from the ground.
- `app-config.test.ts` 26 PASS; `npm run verify:fast` 103 suites, 1,863 PASS. `npx expo prebuild -p android` regenerated the launcher mipmaps (foreground, background, monochrome, round).
Device check (Pixel, new local dev build):
1. Launcher icon (and the round one in the app drawer): Lou's icon, digits and drop fully inside the shape, no visible edge between the picture and the blue around it.
2. Themed icons on (Wallpaper & style → Themed icons): the 365 and a solid drop.
3. Cold start: the splash shows Lou's tile on brand blue.
4. Welcome (signed out) and a study's opening screen: Lou's icon as the rounded tile.
5. A notification (e.g. a group post): the white drop in the status bar.
Not verified: iPhone (next TestFlight build).

### 2026-12-17 · 6.1aj Profile's numbers open the streak pages and the "Did it"s; the longest-streak page · DONE
Changed:
- Server: migration `20261217010125_longest_streak_days.sql`: `private.my_longest_streak_days(p_user, p_now)` (SECURITY DEFINER, `assert_caller`, gaps and islands over the days read, the later run on a tie) and the INVOKER wrapper `public.my_longest_streak_days()`; allowlisted in `security.test.sql`. Pushed to cloud dev on 2026-12-17 with the human's OK ("ok push it"): dry run listed only this file, then `db push --remote --yes`; read-only check: `private.my_longest_streak_days` SECURITY DEFINER, `public.my_longest_streak_days` INVOKER, authenticated can execute, anon cannot.
- App: Profile's three numbers are links with their marks (leaf lit once today is read, trophy, bolt) and chevrons: Current streak → `/streak`, Longest streak → new `/streak/longest`, Put into practice → Journal at Entries with only "Did it"s (`useJournalView` store, reset at sign-out). From large text sizes (font scale 1.3+) they stack as full-width rows, so no label splits mid-word. The streak page gained a link to the longest streak. New longest-streak page (hero with the trophy and the dates it ran, "Still going", "Catching up" bar and match/beat text, Read today's study, the way back, the record's studies on the vine). The streak screens now share `StreakParts.tsx`; `formatDateSpan` in `src/lib/dates.ts`. The route moved to `src/app/(app)/streak/index.tsx` + `longest.tsx`.
- Fixed on screen: the first leaf covered the vine's caption ("3 leaves, one for each day you read.") on both streak pages.
- Tests/tooling: the local e2e helper got a `/history` action (made-up reading history for e2e accounts only); `.maestro/streak.yaml` covers Profile → both pages → Journal "Did it"s; `.maestro/large-text.yaml` adds both pages and now waits for a seeded post instead of one another flow leaves behind. Pre-existing pgTAP flake fixed: `journal_bookmarks.test.sql` put its "old" study at `current_date - 30`, which on 2026-12-17 collided with the fixed "Yesterday" study (now `- 3000`).
Proof:
- pgTAP: `longest_streak_days.test.sql` 21 new; with security, streak_days, streak: 4 files, 96 PASS. `npm run test:db` 47 files, 1,905 PASS (after a local reset).
- `npm run verify:fast`: typecheck, lint clean; Jest 103 suites, 1,863 PASS (new: LongestStreakScreen 8, Profile links 3 + text sizes 2 (fails with stacking off), Journal "Did it"s 2, streakJourney, formatDateSpan, helper history).
- Maestro full run (`npm run e2e`, emulator, Metro 8082, 12:29–14:21): 34/35 passed; `groups-lou` failed waiting for the online video player, then passed on a rerun after a local reset (6m 24s). Streak flow 3m 24s.
- `npm run e2e:large-text` (font scale 2.0): passed after the fixes (3m 40s). Then `--include-tags profile,streak` at normal size after the Profile change: 5/5 passed (17m 33s).
- Screens checked (light and dark): `artifacts/screens/profile-stats-*`, `streak-history-*`, `streak-history-end-*`, `longest-*`, `longest-end-*`, `profile-did-its-light`, `text-2.0/40-profile`, `text-2.0/43-streak`, `text-2.0/44-longest-streak`.
Device check (Pixel dev build; the migration is on cloud dev):
1. Profile: the three numbers show their marks and chevrons; each opens the right page (Current → streak page, Longest → longest-streak page, Put into practice → Journal, Entries, only "Did it"s).
2. Longest-streak page: number and dates are right for your account; "Still going" if your current streak is the record; otherwise the "Catching up" bar; tap a day you can open → the reader.
3. Streak page → "Your longest streak" row → the longest page → "Your current streak" → back to the streak page (not a new copy).
4. Phone font size at the largest: Profile's numbers stack as rows; both streak pages read cleanly.
5. Sign out and back in: Journal shows all entries again.
Not verified: iPhone (TestFlight later); motion feel on a real phone.
Next: device check, then commit 6.1ai + 6.1aj.

### 2026-12-17 · 6.1ai Home's bar: the count, the streak and the photo as one; the streak page · DONE
The human: "on the home screen the icon used for studies in practice should look exactly how they look in the journal where it says "Put into pratice" … make them all into one shape … pressing on the studies put to practice button will take the user to the top of Lou's updates group … pressing the streak button should take them to a new page … which lists all the studies that belong to the current streak - this screen should encourage to the user to keep their streak going".
Changed:
- Migration `20261217002058_streak_days.sql`: `private.my_streak_days(p_user, p_now)` (SECURITY DEFINER, `assert_caller`) and the `public.my_streak_days()` wrapper; allowlisted in `security.test.sql`. Types regenerated.
- `src/features/home/components/HomeActions.tsx` (new): Home's bar, one rounded body 48 tall (surface, border, a soft lift on light themes), faint dividers; the photo is its round end. `HomeScreen.tsx` uses it (tips now on long press).
- `PracticeChip.tsx`: a segment of the bar; the journal's mark (bolt on a 22 pt orange disc, `onAccent` bolt); shows 0, only the mark while loading or on an error; tap opens Lou's updates (`src/features/groups/lib/everyone.ts`, the fixed id); the burst plays from the disc (a light flash with Reduce Motion).
- `StreakChip.tsx`: a segment; leaf on a disc (filled once today is read, a pale tint before); a placeholder while loading, a dash on an error; tap opens `/streak`; rings and leaves burst from the disc.
- Streak page: `src/app/(app)/streak.tsx`, `src/features/streak/components/StreakScreen.tsx`, `lib/streakJourney.ts` (milestones and words), `api/streak.ts` (`useStreakDays`, under the streak key so the reader refreshes it), `routes.ts`. The brand hero (number, "days in a row", "You reached …" on a milestone; the leaf settles in once, 300 ms), then a panel: what keeps it going with Read today's study (and Read yesterday's study with no streak), the next milestone as a filling bar (600 ms once; instant with Reduce Motion) with the record, and the vine of studies (Day N, Today / Yesterday / date, title, scripture, cover; today's study as a dashed bud until read; "It began on …"). Loading, error, offline, empty; pull to refresh.
- Docs: SPEC §2 (Home's bar, the streak page), R13's Home count, §6 `my_streak_days`; PLAN 6.1ai.
- Maestro: `streak.yaml` now opens the streak page (screens `streak-page-light/dark`, `home-bar-light/dark`) and Lou's updates from the count (`home-bar-lou-light`); `practice.yaml` expects 0 shown and long-press tips. Not run: the human put them on the pile for the full run (2026-12-17: "no need to run the emulator flows, add them to the pile we'll do that later").
Proof:
- pgTAP (local, after `supabase migration up`): `streak_days.test.sql` 24/24, `security.test.sql` and `streak.test.sql` pass (75 tests in the three files).
- Jest: `streakJourney` 10, `StreakScreen` 11, `StreakChip` 15, `PracticeCount` 13, `ProfileScreen` 14 (the frame now on the bar) passed; `npm run verify:fast`: typecheck and lint clean; Jest 102 suites, 1,836 passed, 0 failed (after updating `ProfileScreen`'s frame check to the bar).
- No emulator screenshots yet (flows on the pile), so the look is unchecked on a screen until the Pixel check.
Device check (human, Pixel dev build over the cloud Metro; the streak page needs the migration on cloud dev first):
1. Home: the count, the streak and your photo are one rounded bar, with faint lines between; the count shows the orange disc with the bolt, as in the journal's "Put into practice".   [ ] Android  [ ] iPhone
2. Tap the count → Lou's updates opens at the top. Tap the photo → Profile.   [ ] Android
3. Tap the streak → the streak page: the number on the blue hero, what to do today, the next milestone bar filling once, and your streak's studies as leaves (today and yesterday open; older ones don't unless saved).   [ ] Android  [ ] iPhone
4. Before today's read: today's study waits at the top as a dashed bud and "Read today's study" opens it; after reading, back on the page, today is Day N.   [ ] Android
5. Long-press the count or the streak: the 3 s tip under the bar. Dark mode and the largest text size look right; Reduce Motion on: no bounce, the bar fills at once.   [ ] Android
Not verified / risks:
- Cloud dev (the human's OK, 2026-12-17: "yes"): `npx supabase db push --remote --dry-run` listed only `20261217002058_streak_days.sql`; `--yes` applied it; a second dry run says the remote is up to date. Checked read-only: `private.my_streak_days` SECURITY DEFINER, `public.my_streak_days` SECURITY INVOKER, both runnable by signed-in users and not by anon.
- Older builds and TestFlight 3.4.0 keep the old chips until the next build (JS only, no native change).
- A long streak (hundreds of days) is a long list: FlatList keeps it light, but the server walks every day since the first study (as `get_my_streak` already does).
Next: the device check on the Pixel; the flows run with the full Maestro run.

---

### 2026-12-17 · Pixel sign-off: 6.1y, 6.1z, 6.1aa, 6.1ab, 6.1ac, 6.1ae, 6.1ah DONE; 6.1af, 6.1ag device-checked · DONE
The human, after the 3.4.0 builds (dev build over the cloud Metro, and Preview 3.4.0 / versionCode 13 on the Pixel): "i've done the pixel checks - everything works well - tick them".
Device check (human, Pixel 10 Pro, cloud dev):
- 6.1y orange dots only on new posts → passed   [x] Android  [ ] iPhone
- 6.1z five groups a person can own → passed   [x] Android  [ ] iPhone
- 6.1aa close an account, restore, delete everything now → passed   [x] Android
- 6.1ab Your reports, Blocked people, moderator reasons → passed   [x] Android  [ ] iPhone
- 6.1ac content filter → passed   [x] Android  [ ] iPhone
- 6.1ae moderator-removal pushes and the "Moderator notices" channel → passed   [x] Android  [ ] iPhone
- 6.1af no "account deleted" notice for the next account → passed   [x] Android  [ ] iPhone
- 6.1ag legal pages and FAQ in the app → passed   [x] Android
- 6.1ah new launcher icon, themed icon, splash, Welcome and study logos, push icon → passed   [x] Android  [ ] iPhone
PLAN: 6.1y, 6.1z, 6.1aa, 6.1ab, 6.1ac, 6.1ae and 6.1ah ticked (Android sign-off, as for 6.1x).
Still open:
- 6.1af and 6.1ag: the full Maestro run (auth/session code and the root layout changed), postponed by the human to run with the others.
- 6.1ad: a summary email in a moderator's inbox at 08:00 or 18:00 (an email check, not part of the Pixel checks).
- 6.1z follow-up: the pgTAP hand-over test above the five-group limit (noted).
- iPhone: not checked for any of these; TestFlight 3.4.0 (build 16) is the build to check on.
Proof before the commit: `npm run verify:fast` → typecheck and lint clean; Jest 100 suites, 1,813 passed, 0 failed.

---

### 2026-12-17 · 6.1ah Lou's new app icon, redrawn as vectors · AWAITING DEVICE CHECK
The human: "i've got a new icon from Lou … recreate the exact same icon in vector style, good looking, modern, cool, slick fashion - use the same colors and pretty much the exact same design, replace the app icon and wherever the icon is used in the app".
Changed:
- `scripts/make-icons.cjs` (new; replaces the placeholder `make-icons.mjs`): one vector definition, measured from Lou's 319 px PNG and scaled to 1024. The digits are Nunito ExtraBold outlines (the closest open-licence match: round-top 3, curled 6, soft ends; Lexend's flat-top 3 didn't match). The blue ground is sampled from the PNG (`#19B0F0` to `#0B4DC4`, with a faint light from above). The glass drop has a pointed tip, a dark rim at the lower left, light through the bottom, two highlight streaks and two glints. Writes `assets/images/app-icon/source/*.svg` and the PNGs; rendering uses @resvg/resvg-js and pngjs installed outside the app (not dependencies).
- `assets/images/app-icon/`:
  - `icon.png`: 1024, RGB, full bleed.
  - `logo.png`: 384, for in the app.
  - Android: `android-foreground.png` (art at 62%, inside the launcher circle), `android-background.png` (the ground) and `android-monochrome.png`.
  - `splash.png`: the rounded tile at 50%, inside Android 12's splash circle.
  - `favicon.png` (48) and `notification-icon.png` (96, the white drop).
  - A README with the source and the font licence.
- `assets/images/placeholder/` (the tree) deleted.
- `app.config.ts`: `ICONS` point at `app-icon/`. The adaptive icon gets `backgroundImage` and `backgroundColor` `#1684E0` (it was brand blue with no image). The splash and notification colours stay `#004080`.
- `WelcomeScreen` and `StudyReaderScreen` (the study opening screen) show `logo.png`. These are the only two places in the app that show the icon. The reader's comment about the logo on brand blue has been updated.
- SPEC §8 "Icons and splash" rewritten.
Proof:
- `app-config.test.ts`, written first:
  - New test: every icon file comes from `app-icon/`.
  - The adaptive icon test now expects the background image (1024, RGB) and `#1684E0`.
  - Before the config change: 2 failed, 24 passed. After: 26 passed.
- `npm run verify:fast` → typecheck and lint clean; Jest 100 suites, 1,813 passed.
- Renders checked by eye:
  - `artifacts/screens/app-icon-compare.png`: Lou's PNG beside the redraw, same layout and colours.
  - `artifacts/screens/app-icon-exports.png`: the adaptive layers with the circle mask, the circle launcher, monochrome, the splash on `#004080` inside the circle, the favicon at 48, the notification drop.
- `npx expo prebuild -p android --clean --no-install`: `mipmap-anydpi-v26/ic_launcher.xml` has background, foreground and monochrome layers. `ic_launcher_round.webp` is the new icon. `notification_icon.png` and `splashscreen_logo.png` were generated. `android/` is the development setup again.
Device check (new build needed for the launcher icon, splash and notification icon; the in-app logos show over Metro now):
1. Pixel, cloud Metro, signed out: Welcome shows the new 365 and drop tile above "Grow365". Then Create account and Sign in.   [ ] Android  [ ] iPhone
2. Open a study without a cover photo, then one with a cover photo: the opening screen shows the new tile.   [ ] Android  [ ] iPhone
3. On the next build, check the home-screen icon:
   - Android: a circle or squircle with nothing clipped. Themed icons on: the white 365 and drop.
   - iPhone: the rounded icon.   [ ] Android  [ ] iPhone
4. On the next build, the splash shows the tile on deep blue.   [ ] Android  [ ] iPhone
5. On the next build, a push shows the white drop in the status bar (Android).   [ ] Android
Not verified / risks:
- No Maestro run: the human postponed flows to run all together, and `sign-up` takes the Welcome screenshot.
- No launcher, splash or push seen on a device yet.
- Android 7 (API 24–25) uses a round icon cut from the full-bleed icon: the 3 and 5 touch its edge. Expo makes that file and it can't be set separately; those versions are a tiny share of devices.
Next: the human's device checks on the next test build (3.4.0 / versionCode 13).

### 2026-12-17 · 6.1ag (addition) Frequently asked questions page · AWAITING DEVICE CHECK
The human: "can we also create a new FAQ section within the app that would also be in the About section on the profile page. it will also be a html file which will later recieve a live link - so just like the privacy policy page. also create th word file for this".
Changed:
- New `docs/legal/faq.md` (six sections: Getting started; Studies and your streak; Your journal; Groups; Notifications and settings; Your account), checked against SPEC R1–R16 (study window, specials' 14 days, streak catch-up, "Did it", journal privacy and My Studies, joining with Join group, passwords, QR and invite links, 2,000 characters and the 15-minute edit, "I prayed" counts without names, owner and admin powers, the five-group limit, Lou's updates, reminder and Android lateness, mute, themes, closing and deleting). `support.md` now holds Get in touch, Report harmful content, a link to the FAQ, and Policies.
- Slug `faq` in `scripts/legal-pages.js`, `LEGAL_SLUGS`, `LegalSlug`, the page icons (text.bubble / quiz), `LEGAL_URLS.faq` and `scripts/check-links.js` (`https://www.grow365.net/faq`); `npm run legal:build` → 6 pages. Profile → About: "Frequently asked questions" row (`profile-faq`) between Terms of Use and Help and contact.
- `.maestro/profile-links.yaml`: Profile → FAQ, its contents → Groups, screenshots `legal-faq-light` and `legal-faq-groups`. Not run yet (the human: flows later, all together).
- Word: `docs/legal/Grow365 FAQ.docx` (3 pages) and a new `Grow365 Help and contact.docx` (1 page), from the Markdown.
Proof:
- Tests updated first: 5 failed before `legal:build` (pages and slugs out of step), all pass after. New content checks: the FAQ's five-group limit and "I prayed" answers, Help's password warning and its FAQ link. `links.test.ts` lists the FAQ address.
- `npm run verify:fast` → typecheck and lint clean; Jest 100 suites, 1,812 passed.
- Headless Chrome: `faq.html` at phone width (contents list, questions, highlighted link styles) and `support.html` at 1280 px. Word → PDF of both Word files, every page checked.
Device check (Pixel, cloud Metro): Profile → Frequently asked questions opens in the app; "On this page" → Groups scrolls there; the "Delete your account" and "Help and contact" links open those pages; dark mode and largest text look right; Help and contact links to the FAQ.

### 2026-12-17 · 6.1ag The legal pages built into the app, and ready for the website · AWAITING DEVICE CHECK
Asked for by the human: pretty Markdown/HTML legal pages with accurate information, built into the app so they open in development, preview and store builds before they're on the ministry's website. Answers: the legal name, postal address and governing law show as marked gaps; Help promises a reply within a week.
Changed:
- `docs/legal/{privacy,terms,support,delete-account,child-safety}.md`: rewritten from the app as built (social sign-in and Apple's token, closing an account with 30-day deletion and the three emails, Sentry, Brevo, Expo/Apple/Google push, Adobe Express, Lou's updates' videos from YouTube/Facebook/Instagram/Clapper and link previews, the content filter, moderators removing posts and pictures with a push, owners and admins, the five-group limit, retention: join attempts 7 days, logs and backups 7 days, crash reports up to 90 days; EEA/UK legal grounds; App Store terms in the Terms). Gaps: `[[legal name to be confirmed]]`, `[[postal address to be confirmed]]`, `[[governing law to be confirmed]]`, `[[date to be confirmed]]`. `docs/legal/README.md` rewritten (one source, two places; the Markdown subset; what to confirm before release; publishing).
- `scripts/legal-pages.js` (+ `.d.ts`), `npm run legal:build` (`-- --check` to verify): a strict Markdown subset → `src/features/legal/pages.generated.ts` and `docs/legal/site/*.html` (standalone: blue title band, "In short" box with an orange bar, "On this page", Lexend from Google Fonts with a system fallback, light and dark by the browser's setting, print styles). Both generated paths are in `.prettierignore`.
- `src/features/legal/`: `lib/types.ts`, `lib/pages.ts` (slugs, routes, link targets), `components/LegalPageScreen.tsx`; route `src/app/legal/[page].tsx`, registered in the root stack outside the auth guards with the plain Back header.
- Profile (rows now open screens: chevron, no "Opens in your browser"), Sign up and Finish sign-up push the built-in pages instead of opening the browser. `src/lib/links.ts` comment: the website addresses are for the store listings.
- Maestro: `.maestro/profile-links.yaml` rewritten (tags `profile`, `legal`), new `.maestro/legal.yaml` (tag `legal`, signed out from Sign up).
Proof:
- Website pages: headless Chrome screenshots at 375 px (two side by side), 420 px light and dark, and 1280 px. Checked: no sideways overflow at phone width, the title band, the "In short" box, the contents list (bulleted, not numbered, as Terms' headings carry their own numbers; first try numbered them twice, fixed), gaps highlighted in the band and the text, dark colours.
- `npx jest src/__tests__/legal-pages-script.test.ts` → 37 passed. Shown to fail when a page is edited without `legal:build` (1 failed), and pass again after the edit was undone.
- `npx jest src/features/legal` → 17 passed. The contents test checks the scroll position; with the first version's offset (heading's place within the text only) it fails, as on the emulator (see below).
- Updated: `ProfileScreen.test.tsx` (the three rows open `/legal/<page>`, not the browser; no browser hint), `authFlows.test.tsx` (Sign up's links), `socialSignIn.test.tsx` (Finish sign-up's Terms link).
- `npm run verify:fast` → typecheck and lint clean; Jest 100 suites, 1,808 passed.
- Maestro, `npm run e2e -- --include-tags legal -e METRO_URL=http://10.0.2.2:8082`: first run "Legal pages signed out" passed, "Profile links" failed (Security wasn't on screen after "On this page" → Security: the heading's position was measured within the text, not the page). After the fix: 2/2 passed in 2m 43s.
- Screenshots checked: `legal-terms-light`, `legal-terms-dark` (title, the date gap, "In short", numbered sections), `legal-terms-gaps` (the governing law gap; the first run's padding spaces left a stray orange underline at a line end, fixed), `legal-privacy-light`, `legal-privacy-contents`, `legal-privacy-security` (lands on Security), `legal-privacy-more` (Contact's two gaps, More from Grow365), `legal-support-light`, `legal-support-dark`, `profile-links-light`, `profile-links-dark`. The Privacy dark shot came out light twice: the status bar was light too, so the emulator hadn't switched (two switches seconds apart); dropped from the flow, as Terms and Help show the screen dark.
- Not run: the `legal,smoke` rerun after that last flow edit, and the full Maestro run the root layout change needs. Both cancelled at the human's request (2026-12-17: "we can cancel the flows for now, we'll run them all later together"); run them with 6.1af's before ticking.
Device check (Pixel, after the next test build):
1. Profile → Privacy Policy: the page opens in the app (no browser), with "Effective date to be confirmed" highlighted, the "In short" box and "On this page".
2. Tap "Security" under "On this page": it scrolls to Security (smoothly; with Reduce Motion / Remove animations on, at once).
3. In the text, tap "Delete your account": that page opens; Back returns to Privacy.
4. At the bottom, tap "Email support@grow365.net": your mail app opens a message to it.
5. Terms of Use and Help and contact from Profile; switch to dark mode and to the largest text size: nothing cut off.
6. Sign out → Create account → Terms of Use / Privacy Policy: the same pages open before signing in. Turn on airplane mode and open them again: they still open.
Follow-ups: the ministry's legal name, address, governing law and effective date, and its approval (1.6); the website publishing (`docs/legal/site/*.html`, links point to `<page>.html` and need the slugs on Wix); confirm the prod region and retention in 6.5.

### 2026-12-17 · 6.1af The "account deleted" notice no longer stays for the next account · AWAITING DEVICE CHECK
The human: after deleting an account, signing in with another account and signing out again, Welcome still said the account was deleted.
Cause: Welcome's notice is held in memory (`useAccountNotice`) and was cleared only by Welcome's Create account and Sign in buttons. Continue with Apple / Google / Facebook, and email links, sign in without them.
Changed:
- `src/features/auth/components/AuthProvider.tsx`: when the status turns to signed in, Welcome's notice is cleared; when it turns from signed in to signed out, the name Apple shared is cleared. A notice set while signed in (delete, close, Keep it closed) still reaches Welcome.
- Same kind of leftover elsewhere: the Apple first-sign-in name (`useSuggestedName`) is moved to `src/features/auth/store/suggestedName.ts` (AuthProvider can't import `socialSignIn.ts`, which imports it) and is also cleared when the Apple sign-in itself fails, so the next account's Terms screen can't be offered it. Reviewed and left as they are: pending invite (meant for whoever signs in next, 6.1d), Groups tab count (zeroed when the tab unmounts), playing video (post keys only), practice reads (keyed by account). Notices on signed-in screens are component state and go with the screens at sign-out.
- Comments in `WelcomeScreen.tsx` and `accountNotice.ts`; SPEC R10 (the notice and when it goes); PLAN 6.1af.
Proof:
- Tests written first and seen failing: `deleteAccount.test.tsx` "drops the notice once someone signs in, whichever way…" failed with "Your account has been deleted." still on Welcome after a Google sign-in and sign-out; its closed-account twin (Facebook) and the AuthProvider and Apple tests failed too. All pass after the change.
- `npm run verify:fast` → Jest 98 suites, 1,753 passed (6 new).
- Not run yet: the full Maestro run this change needs (auth/session code). Started, then cancelled at the human's request (2026-12-17: "let's do it later after more changes"); run it before ticking.
Device check (human, needs the next test build):
1. Delete (or close) an account → Welcome says so → Continue with Google with another account → sign out → Welcome shows no notice   [ ] Android  [ ] iPhone
2. Delete an account → Welcome says so → tap Sign in, then back → no notice (unchanged)   [ ] Android

 a moderator takes down your post or your group's picture · AWAITING DEVICE CHECK (Android after a new test build)
The human: "Push notifications if your post got reported and moderators decided to take it down." Answers: say plainly it was removed; always sent (no switch); also when a group's picture is removed (owner and admins).
Changed:
- `notify-group-post` (`{ report_ids }`, called once per decision by trigger `reports_notify_reporters`): also reads each report's target and outcome; for a post decided `removed` sends its author "A moderator removed your post" / "your reply" + "It broke the community guidelines. Tap to see it." (data: the group push's `group-post` with group, post and tab); for a group decided `picture_removed` sends its owner and admins "A moderator removed your group’s picture" / "The picture of <group> broke the community guidelines. Tap to open the group." (data: `group-post` with the group). Once per thing, never the deciding moderator, nothing for a deleted post, kept or dealt with; not affected by the Report updates switch. Channel `moderator-notices`. `index.ts`: `getReports` reads `target_type`, `target_id`, `outcome`; `getPost` says if it's a reply; new `getGroupManagers` (owner and admins).
- App: Android channel "Moderator notices" ("When a moderator removes your post or your group’s picture.") in `src/features/notifications/lib/reminder.ts`. Taps need no change: the push carries a group push's data (`Notifications.test.tsx` already covers a group push with and without a tab).
- No migration.
- Docs: PLAN 6.1ae; SPEC R6 (taken down), R9 (channel, push), §6 `notify-group-post`, §10.4 rows.
- Expo docs checked: a push for an Android channel the app hasn't created isn't shown. So on Android these pushes need a build with the new channel; iPhones show them on the current TestFlight build.
Proof:
- Tests written to fail first: the channel test failed before the channel existed (1 failed), then passed.
- `npm run verify` → exit 0: typecheck and lint clean; Jest 98 suites, 1,747 passed; pgTAP 45 files, 1,860 passed, coverage complete; Deno 287 passed (8 new: 6 handler, 2 message).
- Incident, fixed: a broken Python call of mine emptied `supabase/functions/notify-group-post/handler_test.ts` (it opened the file for writing, then failed on a bad argument). Restored from Claude Code's file history (`~/.claude/file-history/5711b8cb-…/5de6341bcef6c3e9@v3`, 16 Dec 19:37, 616 lines, the 6.1ab version: same line count, test names and line numbers as read earlier this session; +65 lines over the last commit = the 6.1ab tests), then re-applied the 6.1ae edits from a script file. All 66 tests in the file pass.
- Not run: Maestro (no screen changed; pushes can't be received on the local stack).
Device check (human, after the deploy and a new test build):
1. As a member, post something in a group; as another account, report it; as a moderator, Remove post → the author's phone gets "A moderator removed your post"; tapping it opens the group on that tab with the post greyed   [ ] Android (new build)  [ ] iPhone
2. Same for a reply → "A moderator removed your reply"   [ ] Android  [ ] iPhone
3. Report a group that has a picture; moderator Remove picture → the owner and admins get "A moderator removed your group’s picture"; plain members don't   [ ] Android  [ ] iPhone
4. Keep post (No action) on a reported post → the author gets nothing; the reporter still gets "A moderator reviewed your report"   [ ] Android  [ ] iPhone
5. Turn Report updates off as the author, repeat 1 → the author still gets it   [ ] Android
6. Android: Settings → Apps → Grow365 → Notifications lists "Moderator notices"   [ ] Android
Not verified / risks:
- Android phones with builds before 6.1ae (2.8.0 and older) won't show these pushes; iPhones on the current TestFlight build will.
- A post a moderator removes that's also its author's own report: they get both pushes (rare, harmless).
- Cloud dev (2026-12-17, human: "ok"): `npx supabase functions deploy notify-group-post --remote --yes` → ACTIVE, version 16. A call without the secret answers 401 `BAD_SECRET` (deployed and guarded).
Next: a new test build (Android channel) and the device check; iPhones can check on the current TestFlight build.

### 2026-12-17 · 6.1ad Moderators get a report summary twice a day, not an email per report · AWAITING DEVICE CHECK
The human: "Stop emailing moderators on every report by a user - maybe 1 per day at a fixed time would be good." Answers: twice a day (08:00 and 18:00 in each moderator's own timezone); send nothing when no reports are open.
Changed:
- Database, `supabase/migrations/20261216195257_report_digest.sql` (local only so far):
  - dropped trigger `reports_notify_moderators` and `private.notify_new_report()` (no email per report)
  - `private.report_digests` (moderator, last summary; RLS on, no client access)
  - `private.report_digest_slot(p_tz, p_now)` (latest local 08:00 or 18:00; unknown timezone = UTC), `private.report_digests_due(p_now)` (moderators with open accounts, in the first hour of a slot, not yet sent in it, something open; counts per reported thing), `private.send_report_digests(p_now)` (one pg_net call with counts only for everyone due, then marks them; nothing without the Vault entries)
  - pg_cron `report-digests` every 15 minutes (catches half- and quarter-hour timezones)
- `notify-report`: takes `{ digests: [{ moderator_id, timezone, open_things, new_things, oldest_open_at }] }` (zod), reads each address with the service role, emails each moderator their own summary: "Grow365: 3 reports to review" / "3 reported things are waiting for review in Grow365. 2 are new since your last summary. The oldest was reported on 16 Dec 2026, 09:41 UTC." + where to look (Profile, Safety, Moderation) and why they get it. No reported words, names, reasons or addresses; logs hold counts only.
- Tests: `report_notifications.test.sql` rewritten for the summary (42); `helpers.test.sql` now checks the old trigger is gone; notify-report Deno tests rewritten (14 in the file).
- Docs: PLAN 6.1ad; SPEC R6, §6 `notify-report`, the function table, §10.4 rows; DECISIONS D16 "Changed 2026-12-17"; SETUP (moderator emails); STORE_COMPLIANCE 1.2.
Proof:
- `npm run verify` → exit 0: typecheck and lint clean; Jest 98 suites, 1,747 passed; pgTAP 45 files, 1,860 passed; "Every object is named in a pgTAP test (29 tables, 175 functions, 3 buckets)"; Deno 279 passed.
- First pgTAP run failed as expected before the fixes: `helpers.test.sql` test 11 still expected the old trigger (behaviour changed on purpose, now asserts it's gone), and my own test called `tests.rls_enabled` wrongly (fixed).
- Live local run: a test report, then `private.send_report_digests(<seeded moderator's slot> + 5 min)` → "included: 1"; pg_net's answer from the local `notify-report`: `200 {"sent":0,"failed":0,"skipped":"EMAIL_NOT_CONFIGURED"}` (secret and body accepted; Brevo is set up only on cloud). Local data reset afterwards.
- No app change, so no Maestro flow.
Device check (human, after the cloud dev deploy):
1. Make a report in a group (any account) → no email arrives straight away   [ ] 
2. At 08:00 or 18:00 your time (the timezone on your Profile), within the hour: one email "Grow365: 1 report to review" with the count, the oldest report's time in your timezone, and "Profile, Safety, Moderation"; no reported words, names or reason   [ ]
3. Decide every open report; at the next 08:00 or 18:00 no email comes   [ ]
Not verified / risks:
- Real delivery through Brevo needs cloud dev (Brevo isn't set up locally).
- A report made just after a slot waits until the next one for an email (up to about 10 hours, 14 overnight); the Moderation count on Profile shows it at once. Accepted by the human's choice of twice a day.
- Older app builds are unaffected (server-only change).
- Cloud dev (2026-12-17, human: "Ok"): `npx supabase db push --remote --dry-run` listed only `20261216195257_report_digest.sql`; `npx supabase db push --remote --yes` applied it (afterwards "Remote database is up to date"); `npx supabase functions deploy notify-report --remote --yes` → deployed. Read-only check on xhmakrtnbroeiygeyghq: old trigger gone (0), job `report-digests` `*/15 * * * *` active, both Vault entries present, the moderators' timezone Australia/Sydney, 0 open reports at 07:07 Sydney time.
Next: the device check (first possible summary at 08:00 Sydney time, if a report is open).

### 2026-12-16 · 6.1ac Content filter: bad words, their disguises and harmful links · AWAITING DEVICE CHECK (after the cloud dev deploy, which needs the human's OK)
The human: keep bad words and their variants (FUCK, F.U.C.K), harmful content and links to harmful sites out of posts, replies and group names; warn before Post and keep Post off; improve on it; don't slow the app. Answers: open list + variants; blocklist + shorteners checked on the server; also group descriptions, display names and "I did it" notes; a phrase list for slurs, threats and hate (no outside service).
Changed:
- Database, `supabase/migrations/20261216105004_content_filter.sql` (local only so far):
  - reading helpers in `private` (`filter_fold`, `filter_words`, `filter_haystack`, `filter_hosts`): case, accents and full-width letters folded; look-alikes (0 1 3 4 5 7 @ $ !) read as letters inside words; dots, stars and spaces between letters dropped; runs of single letters joined; stretched letters squeezed; `s`/`es` endings
  - `blocked_terms.match` (`word` / `prefix` / `anywhere`) + generated `pattern`; new `blocked_domains` (site, sites under it, or a whole ending; reason; RLS on, no client access)
  - `private.content_problem` → `BLOCKED_LINK` or `BLOCKED_CONTENT`, used by the post and note triggers (replaced) and new triggers on `groups` (name, description) and `profiles.display_name` (email sign-up insert with Terms accepted; any change)
  - `content_rules()` and `check_links(p_hosts)` (signed-in only, allowlisted, thin wrappers; at most 20 hosts of 1–253 characters)
  - seeds: 374 terms (LDNOOBW English, CC BY 4.0, curated: scripture, prayer and medical words left out; spellings, slurs, threats, hate phrases added) and 129 sites (shorteners, adult, gambling, IP loggers; `.xxx`, `.casino` and other endings). YouTube is not blocked.
- App:
  - `src/lib/contentFilter.ts`: the same reading as the SQL, on the phone; `src/features/safety/api/contentCheck.ts`: `useContentRules` (read once a day), `useContentCheck` (deferred text; sites asked about 400 ms after typing pauses, only when they change, cached an hour); `ContentWarning` (warning icon, masked word or why the link isn't allowed, announced as an alert, short fade that respects Reduce Motion)
  - wired into the composer (posts, replies, edits), Create group and Edit group (name and description; Edit checks only what changed, like the server), Edit profile name, Terms name, "I did it" note: the button is off while a warning shows
  - `errors.ts`: `BLOCKED_LINK` and `BLOCKED_CONTENT` messages for posts, notes, groups and names
  - Email sign-up can't warn while typing (anon can call only `health()`); the server refuses the name and the app's existing message says "Check your name and try again."
- Tests: `content_filter.test.sql` (97), `security.test.sql` allowlist, `report_outcomes.test.sql` +5 (6.1ab coverage gap); `contentFilter.test.ts` (45, reads the migration's own list); filter tests in GroupDiscussion (7), GroupsScreens (2), EditProfile (3), socialSignIn (2), DidItSheet (2); fake Supabase answers `content_rules`/`check_links` empty by default; `.maestro/content-filter.yaml` (tags `filter`, `groups`, `backend`)
- Docs: PLAN 6.1ac; SPEC R6 (filter rules, LDNOOBW credit), §4, §5, §6 (`content_rules`, `check_links`, `BLOCKED_LINK`), §10.4 rows
Proof:
- `npx supabase db reset` → migration applied; `npm run gen:types` → matches the two entries added by hand earlier, plus the tables
- `npm run verify` → exit 0: typecheck and lint clean; Jest 98 suites, 1,747 passed; pgTAP 45 files, 1,830 passed; coverage "Every object is named in a pgTAP test"; Deno 278 passed
- Examples from the tests: caught: What the FUCK, f.u.c.k, f u c k, F*ck, fuuuuck, sh1t, a$$hole, ｆｕｃｋ, fùck, motherfucker, Bitches, kill yourself, 🖕, pornhub.com / www.PornHub.com / "pornhub dot com" / pornhub[.]com, bit.ly, http://192.168.1.1, anything.xxx, sub.domain.stake.com. Allowed: 1 John 3:16, Scunthorpe, assassin, "the cock crow", "the ass spoke to Balaam", Niger, shittim, "I was raped as a child, please pray", "this cold will kill you", youtu.be and youtube.com links, emails, verse numbers, "bet on it".
- Local Security Advisor: nothing for our schemas (only the `tests.*` helpers, as before).
- Maestro `filter`: NOT RUN on 2026-12-16. Claude Code stopped Metro 8082 (and a Profile re-run) for low memory; I didn't restart Metro on my own.
- 2026-12-17 (human: "Yes" to restarting Metro 8082 and running the flows): `npm run e2e -- --include-tags filter` → first run failed at `tapOn: Profile` (the group screen hides the tabs; a flow mistake, not the app; the composer half had passed). Added `back` before the Profile tab. Second run (`2026-12-17_*`) → **1/1 passed** in 2m 34s. `npm run e2e:smoke` → **3/3 passed** (Auth session, Health, Launch).
- Screenshots checked (`artifacts/screens/`): `filter-word-light/dark` ("What the F.U.C.K", note: Please change “f***”. Words like this aren’t allowed in Grow365., Post greyed), `filter-link-light/dark` ("See https://bit.ly/abc", note: Shortened links like bit.ly hide where they go. Paste the full link instead., Post greyed), `filter-name-light` (Edit profile, "Sh1t Head", note with “s***”, Save name greyed). Red border and text readable on both themes; no orange text.
Device check (human, after the cloud dev steps):
1. In a group, type "What the F.U.C.K" → a note under the box says Please change “f***”, Post is greyed   [ ] iPhone  [ ] Android
2. Replace it with "see bit.ly/abc" → after a moment: shortened links hide where they go; Post greyed   [ ] iPhone  [ ] Android
3. Type "Scunthorpe" and a YouTube link → no note, Post works   [ ] iPhone  [ ] Android
4. Paste a long message: typing stays smooth, no lag   [ ] iPhone  [ ] Android
5. Edit profile → name "Sh1t" → note, Save name greyed; New group with a bad name → note, Create greyed   [ ] iPhone  [ ] Android
6. Turn on Reduce Motion: the note appears without the fade   [ ] iPhone  [ ] Android
Not verified / risks:
- A missing space after a full stop before a blocked ending ("the casino.Poker") reads as a link and is warned about; rare, and the note says which site.
- Word lists never catch everything (new spellings, other languages, images); Report and moderators stay the backstop. Moderators add terms and sites in the dashboard (`blocked_terms.match`, `blocked_domains.reason`).
- An older display name or group name that contains a newly listed word is kept until it changes.
- Cloud dev (2026-12-17, human: "yes push to cloud dev and deploy the function"): `npx supabase db push --remote` applied `20261216082947_report_outcomes.sql` and `20261216105004_content_filter.sql` to xhmakrtnbroeiygeyghq (dry run first listed exactly these two; afterwards "Remote database is up to date"). `npx supabase functions deploy notify-group-post --remote` → deployed, ACTIVE, version 15.
Next: a test build (new APK / TestFlight) and the device checks above.

### 2026-12-16 · 6.1ab Your reports and Blocked people in Profile; moderators give reasons · AWAITING DEVICE CHECK
The human: a Reported and Blocked section in Profile for every account; removed posts and kept-up reports shown to the reporter with the moderator's reason (required to keep something up); unblock from the list; a blocker never sees the blocked person's posts or replies. Answers: the author sees their removed post greyed with a fixed notice; a push to reporters with its own switch; "Go ahead and build it".
Changed:
- Database, `supabase/migrations/20261216082947_report_outcomes.sql` (local only so far):
  - `reports.outcome` (`removed`, `picture_removed`, `action_taken`, `kept`), `outcome_note` (1–500), `reporter_seen_at`; old decisions backfilled and counted as seen; check `reports_decision_check`
  - `resolve_report(p_report_id, p_action, p_note) → integer` settles every open report on the thing with one outcome and note; `REASON_REQUIRED` to keep something up; the old 2-argument wrapper stays for older builds (their Dismiss now gets `REASON_REQUIRED`)
  - `list_open_reports` is one row per reported thing, with count, every reason, group and author
  - new `my_reports`, `mark_reports_seen`, `my_blocked_people` (allowlisted private bodies, thin wrappers)
  - `group_posts` read policy: the author reads their own hidden post; replies under a blocked person's post are hidden too (`private.parent_author_blocked`)
  - `notification_prefs.report_updates` (default on); trigger `reports_notify_reporters` calls `notify-group-post` with `{report_ids}` once per decision
- `notify-group-post`: report-updates push ("A moderator reviewed your report" / "Tap to see what was decided.", channel `report-updates`), skipping the deciding moderator, people with the switch off and open reports.
- App:
  - Profile → **Safety** (below Account): Your reports (value "1 update" / "N under review", red badge; also on the Profile tab), Blocked people (count), Moderation (moved here)
  - `src/features/safety/` (new): `YourReportsScreen` (Under review / Decided, outcome in plain words, moderator's message, New tag, marks seen), `BlockedPeopleScreen` (Unblock with confirm, optimistic), API hooks; routes `profile/reports`, `profile/blocked`
  - Moderation queue: a card per reported thing with author, group, count and every reason; Remove post / Remove picture / Keep post (No action) / Dealt with open a decision panel in the card (message for reporters; reason required to keep it up, with quick reasons); no confirm dialogs
  - Group feed: the author sees their removed post greyed with "Removed by a moderator because it broke the community guidelines. Only you can see it."; no reply, edit or "I prayed"; More offers only Delete
  - Block wording points to Profile → Blocked people; Notifications → Reports → Report updates switch; Android channel; tapping the push opens Your reports
- Docs: SPEC R6 (decisions people can see), R9 (report updates), §4 `reports` / `notification_prefs`, §5 `group_posts`, §6 (`list_open_reports`, `resolve_report`, `my_reports`, `mark_reports_seen`, `my_blocked_people`, `notify-group-post`'s third trigger), §10.4 rows. SETUP step 3: moderators set by email.
Proof:
- `npm run test:db` (after `npx supabase db reset`) → 44 files, 1,728 passed, 0 failed; coverage check passed. New `report_outcomes.test.sql` 34/34; updated `moderation`, `group_posts` (block count 8 → 7: the reply under a blocked author's post), `post_replies`, `group_images`, `report_notifications`, `security` (allowlist, six policy helpers).
- Correction (later on 2026-12-16): the coverage check had **not** passed. Four 6.1ab helpers were named in no test (`private.settle_reports`, `hide_post_with_note`, `notify_reports_decided`, `parent_author_blocked`); my run filtered its output and I missed the MISSING lines. Added 5 tests to `report_outcomes.test.sql` (trigger, server-only privileges, the block check both ways; 39 now); `npm run test:db` → exit 0, "Every object is named in a pgTAP test".
- `npm run test:functions` → 278 passed, 0 failed (4 new report-updates tests).
- `npm run verify:fast` → typecheck and lint clean; Jest 97 suites, 1,686 passed (new `Safety.test.tsx` 20; `Moderation.test.tsx` rewritten for the decision panel, 14; hidden-post feed test; prefs and channel tests). One Stop-hook run timed out `root-layout.test.tsx` while the emulator and Maestro were running; alone it passed 13/13, and the next full run passed.
- Maestro `--include-tags safety` (new `safety.yaml`) → 1/1 passed in 4m 30s (Alice reports Carol → Under review → moderator: No action with a quick reason, empty reason refused first → Alice's Profile shows "1 update" and Your reports the reason → block Carol from her sheet → Blocked people → Unblock → empty).
- Full Maestro run (Profile tab badge and new routes) was **stopped by Claude Code for low memory** (1.8 GB free) during flow 12. Flows 1–11 had finished with no failed step: Auth session, Change password, Close and restore account, Delete account, Group push offer, Groups admins, Groups create, Groups discussion, Groups invites, Groups join, Groups limit. Not run: Lou's updates (stopped), Moderation (**changed in this task**: Remove post through the decision panel, then Your reports), and the rest of the suite.
- Second run of the rest (human: "yes rerun the flows you didn't do before"; `--exclude-tags close,delete,admins,create,discussion,invites,limit,safety`, run `2026-12-16_205617`, after `npx supabase db reset`) was **again stopped for low memory**, during Large text. Done with no failed step: Auth session, Change password, Group push offer, Groups join (these four again, they share tags), Lou's updates, Groups unread counts, Health, Home, Journal. **Groups picture failed** at "Testing group picture reports from Maestro." in the queue: Groups join also reports Morning Psalms, so the queue now shows one card with both reasons, each in quotes, and the flow still used the old confirm dialog. Fixed the flow, not the app: reasons matched with or without quotes, Remove picture through the decision panel; `moderation.yaml` matches its reason the same way. Not run yet: Groups picture (fixed), Large text, Saved studies, Moderation, Notifications, Password reset, I did it, Profile links, Profile, Reader, Sign up, Social sign-in, Specials, Streak, Themes, Launch.
- Batches (human: "yes run them in batches"; small `--include-tags` runs, one after another):
  - Batch 1 (`2026-12-16_212830`): **Groups picture passed** (fixed flow, 235 steps). Large text failed at 'Welcome Alice.*': it needs the Groups discussion flow's post (order dependency, not this task). Saved studies was cut off by my own `timeout`, which left study dates shifted 10 days back.
  - Batch 2 (`2026-12-16_213835`): **Moderation passed** (3m 35s; Remove post through the decision panel with a note, then Alice's Your reports shows the note and "A moderator removed this post. Thank you for reporting it."). Saved studies failed on the shifted dates ("Today's study isn't ready yet"); `npx supabase db reset` fixed the environment.
  - Then, after the reset, one script ran the rest in order with no time limit, all passed except one: Saved studies and My Studies; Notifications; Streak; Change password; Password reset; Sign up; Profile links; I did it; Reader; Social sign-in and Terms; Specials; Themes; Auth session; Health; Launch; Groups discussion; Large text (after Groups discussion, 2m 55s). **Profile failed** at the system photo picker: it opened showing "No photos yet" (the emulator hadn't indexed the test photo Maestro had just added; screenshot `artifacts/maestro/2026-12-16_220418/Profile/screenshots/step-076-assertCondition-Photo_taken_on.png`). The same picker step passed in Groups picture. Re-run alone (`2026-12-16_224143`): Profile links passed, Profile failed the same way; the media store does hold the photo (`content query` shows `avatar-test-photo.png`), so the picker's own index is stale. A third run after restarting the picker services was **stopped by Claude Code for low memory**, along with Metro 8082; I stopped my leftover processes. Profile is still unproven on the emulator (photo picker), not an app change: 6.1ab touched only Profile's Safety rows, which Profile links and Safety cover.
- 2026-12-17 re-runs (Metro restarted with the human's OK): `--include-tags profile --exclude-tags close,delete` twice (the second after `pm clear com.google.android.photopicker` on the emulator) → Profile links passed both times, **Profile failed both times** at the same picker step ("No photos yet", although the media store lists `avatar-test-photo.png`, not pending). `--include-tags pictures` straight after → **Groups picture passed** (same picker step). Then by hand, as Bob (Maestro CLI): Profile → Edit profile → Choose photo → the picker **shows the test photo**; closed it without picking, so Bob's seeded profile is unchanged. Profile → Safety (Your reports, Blocked people) shows. So the app's photo button works; the Profile flow meets the picker before its index catches up. Proposed fix (not made): in `subflows/set-avatar.yaml`, if "No photos yet" shows, close the picker and open it again once. That changes a shared subflow, so by the e2e rule it needs a full run; left for the human to decide.
- 2026-12-17 full Maestro run (human: "we didn't complete the previous emulator flows, can you do them now?", then "if you are running out of memory, manage that so the emulator doesn't get stuck. try to finish all the emulator flows in one go"):
  - Flow fix: `subflows/set-avatar.yaml` wraps the picker step in a `retry` (at most 2): if Edit profile's button is gone (the picker is open, e.g. "No photos yet"), go back and open the picker again. A shared subflow, so the full run.
  - First attempt (`2026-12-17_034857`) stopped by me: free RAM fell to 0.5 GB during the first flow, the emulator showed "System UI isn't responding" and every flow failed at launch (environment). Memory measures for the second attempt: emulator restarted; `settings put global hide_error_dialogs 1` on the emulator (test device only) so a slow moment can't leave a blocking dialog; Supabase Studio stopped for the run (restarted after; the local Supabase MCP was down meanwhile); the bundle loaded once before the run; a watchdog that taps Wait on any "isn't responding" dialog and reports low memory. No low-memory alert or dialog afterwards.
  - Full run (`2026-12-17_040635`, after `npx supabase db reset`) → **31/34 passed in one go**, Profile included (the picker step passed). Failed: Lou's updates, Groups picture, Moderation.
    - Moderation: the decision panel's Remove button was below the screen (the queue now holds Groups join's group report and another post report above it). Flow fix: `scrollUntilVisible` before tapping it, as Groups picture and Safety already do.
    - Groups picture: the app was gone (home screen) when the picker should have shown; logcat had rolled over, cause unknown. Passed on rerun.
    - Lou's updates: the Facebook reel didn't start on its own. The flow centred the card's small "Facebook · Reel" line, which pushed the tall post's top off the screen: 1,431 of about 2,400 px visible, under the feed's 70% "in view" threshold, so the YouTube post below was the topmost in view. Flow fix: centre the whole video card (`feed-post-0-video`), as a person looking at the reel would.
  - Reruns after `npx supabase db reset`: `--include-tags lou,pictures,moderation` (`2026-12-17_054938`) → Groups picture, Moderation (fixed), Safety passed; Lou's updates failed again (reel, before the flow fix). `--include-tags lou` after the fix and another reset → **Lou's updates passed** (6m 31s). Every flow now has a passing result.
  - Screenshots checked: `avatar-crop` (the crop screen after the picker), `groups-lou-facebook-playing-light` (the reel playing inline), `moderation-decision-remove-light`.
  - Noted, not changed (app behaviour, the human's call): when a tall reel is only partly on screen (under 70% of the post), the video in the next post can start instead of it.
- Screenshots checked (`artifacts/screens/`): `moderation-decision-keep-light/dark` (panel, quick reason chosen, reason box), `profile-safety-light/dark` (Safety section, "1 update" with badge, Profile tab badge), `your-reports-open-light` (Under review), `your-reports-decided-light/dark` (New, No action, the reason under "Why"), `blocked-people-light/dark`, `blocked-people-empty-light`.
Device check (human, after the re-run and the cloud dev steps below):
1. As a member, report a post in a group → Profile → Safety → Your reports shows it Under review   [ ] Android  [ ] iPhone
2. As a moderator (Nadun or Lou), Profile → Safety → Moderation → Keep post without a reason → "Write a reason, or tap one above."; tap a quick reason → Keep post   [ ] Android  [ ] iPhone
3. The reporter's phone gets "A moderator reviewed your report"; tapping it opens Your reports with "Kept up" and the reason; the badge on Profile clears after opening it   [ ] Android  [ ] iPhone
4. Report another post; the moderator taps Remove post with a message → the reporter sees "Removed" and the message; the author sees their post greyed with the notice and only Delete under More; other members don't see it   [ ] Android  [ ] iPhone
5. Notifications → Reports → Report updates off, then repeat 4 → no push, but Your reports still updates   [ ] Android
6. Block someone from a post → Profile → Safety → Blocked people lists them; their posts and the replies under their posts are gone from your group; Unblock → they come back   [ ] Android  [ ] iPhone
7. The decision panel and the new screens feel smooth (fade-in, unblock fade-out), OK with Reduce Motion on   [ ] Android  [ ] iPhone
Not verified / risks:
- Cloud dev now has the migration and the new function (2026-12-17), so the older-build limits below apply there from now on, until a new test build is installed.
- Older builds (2.8.0 APK, TestFlight 13): after the migration, their Dismiss gets `REASON_REQUIRED` (Hide post and Mark handled still work), and an author's removed post shows to them as normal (no notice). A new test build fixes both.
- Push delivery itself needs a real phone (no push service locally); covered by Deno tests and the SQL trigger tests.
- Cloud dev (2026-12-17, human: "yes push to cloud dev and deploy the function"): `npx supabase db push --remote` applied `20261216082947_report_outcomes.sql` and `20261216105004_content_filter.sql` to xhmakrtnbroeiygeyghq (dry run first listed exactly these two; afterwards "Remote database is up to date"). `npx supabase functions deploy notify-group-post --remote` → deployed, ACTIVE, version 15.
Next: a new test build for the device check.

### 2026-12-16 · 6.1aa Close an account, deleted after 30 days, restorable until then · AWAITING DEVICE CHECK
The human: a closed account should be restorable for a while, with memberships, posts and replies back; after the store feasibility check: 30 days, keep both choices, OK to email, the ministry has confirmed; "Go ahead with replies hidden." (others' replies under a closed person's post are hidden too). Plan approved 2026-12-16.
Changed:
- Database, `supabase/migrations/20261216014547_closed_accounts.sql`:
  - `profiles.closed_at`, `delete_after`, `deletion_reminded_at` (checked together)
  - `private.set_aside_memberships` (server only; the membership, its read marks and poster rights as they were)
  - `close_account` / `restore_account` with thin public wrappers (allowlisted)
  - `assert_caller` refuses a closed signed-in caller (`ACCOUNT_CLOSED`); `assert_same_caller` is the old check, for restore
  - `post_shown` hides a closed author's posts and the replies under them; unread counts, prayer requests and "I prayed" counts leave them out
  - groups are readable only with members (a group kept for someone away doesn't show); `join_group` → `NOT_FOUND` for one
  - pg_cron `purge-closed-accounts` daily at 03:41 UTC through Vault (`purge_closed_accounts_url` / `_secret`), as D16
- Server functions:
  - Shared: `_shared/accountDeletion.ts` (the deletion steps, now shared), `_shared/accountDeletionAdmin.ts` (their supabase-js calls), `_shared/accountEmails.ts` (closed / 7-day reminder / deleted; date in the person's time zone; no names or content). `brevo.ts`, `avatars.ts` and `groupImages.ts` moved to `_shared/` (git renames).
  - `delete-account`: `{ mode: 'close' }` closes as the caller, emails the date and signs out every session; no body or `{ mode: 'now' }` deletes as before, then emails a confirmation. New codes `INVALID_INPUT` (400), `ACCOUNT_CLOSED` (409), `CLOSE_FAILED` (500).
  - `purge-closed-accounts` (new; `verify_jwt = false` and a shared-secret check): deletes due accounts (50 a run; a failure keeps that one for tomorrow), confirms by email, sends reminders once.
  - Local only: `supabase/functions/.env` gained `PURGE_CLOSED_ACCOUNTS_SECRET` and `seed.sql` the matching Vault values; `package.json` type-checks the new function.
- App:
  - Delete account offers Close my account (default; no typing) or Delete everything now (type DELETE, as before).
  - New account-closed screen (`src/app/(app)/account-closed.tsx`, `AccountClosedScreen.tsx`): the deletion day in their time zone, Restore my account, Keep it closed, Delete everything now. The route guard shows only it while the profile says closed. A closed account sees Delete account without the close choice.
  - Welcome: "Your account is closed. To restore it, sign in again before the date in your email."
  - Also: `profile.ts` (`closedUntil`), `dates.ts` (`formatLongDate`), `errors.ts` (close / restore messages), `useDeleteAccount.ts` (`useCloseAccount`, `useRestoreAccount`, `useKeepClosed`), test fake.
- Docs: SPEC R10 (closing first), §4 profiles, §6 (`close_account`, `restore_account`, `delete-account` modes, `purge-closed-accounts`, helpers and allowlist), new §10.5; DECISIONS D19; STORE_COMPLIANCE (Apple 5.1.1(v), Google retention).
- Different from the plan: no `account_status` RPC, because the app reads `closed_at` / `delete_after` from the profile it already loads. Welcome's notice points to "the date in your email" rather than naming it (the notice store holds no personal data); the date is on the closed screen and in the email.
Proof:
- `account_closure.test.sql` (new) → 54/54. Covers: hand-over (admin first), kept group hidden and unjoinable, set aside and back with the same joined time and read marks, owner only of the group kept for them, posts and replies under them hidden then shown, unread and prayer counts, every RPC refused while closed, restore `NOT_CLOSED` / `TOO_LATE` / `NOT_ALLOWED` for someone else, a group deleted meanwhile not restored, deletion cascades, the helpers, and the daily call (nothing without Vault values; URL and secret with them). `security.test.sql` passes with the new allowlist and helper. `profiles.test.sql` updated for the 3 columns.
- `npm run test:db` (after `npx supabase db reset`) → 43 files, 1,688 passed, 0 failed (was 1,634); `check:db-coverage` → every object named (27 tables, 150 functions, 3 buckets).
- `npm run test:functions` → 274 passed, 0 failed (was 251): emails 6, delete-account close/now/emails 7, purge 10; every function type-checks.
- `npm run verify:fast` → typecheck and lint clean; Jest 96 suites, 1,662 passed (12 new account tests in `deleteAccount.test.tsx`, 3 date tests).
- Live, local stack (real functions and database), on seed users: Carol closed through `delete-account` → `deleteAfter` 30 days on, her old refresh token refused, a second close 409 `ACCOUNT_CLOSED`, an RPC as her `ACCOUNT_CLOSED`, her profile still readable; her date moved into the past and the cron call fired → `{deleted: 1}`, her user, posts and set-aside rows gone; Bob closed 25 days ago stayed (no reminder locally: no Brevo key); Bob restored through the public RPC → 4 memberships back, RPCs work, a second restore `NOT_CLOSED`. Local database reset afterwards.
- Maestro, `--include-tags close,delete,limit` (run `2026-12-16_131154`, log `artifacts/logs/e2e-6.1aa-targeted-2026-12-16.log`) → 3/3 passed in 9m 3s: Close and restore account (new), Delete account (now picks Delete everything now), Groups limit.
- Full Maestro run (route guard changed; run `2026-12-16_132143`, log `artifacts/logs/e2e-6.1aa-full-2026-12-16.log`) → 30/32 passed. Delete account and Groups picture failed at `"Photo taken on.*" is visible`, before any account step. Android's own photo picker (`com.google.android.photopicker`) crashed in one ("Key "75" was already used", its own grid), and its gallery cache was stale in the other ("No photos yet" with the photo in MediaStore). Re-runs: Groups picture passed (`e2e-6.1aa-rerun-2026-12-16.log`). Delete account failed twice more at the same step, then passed in 2m 40s after `adb shell pm clear com.google.android.photopicker` (`e2e-6.1aa-rerun3-2026-12-16.log`). So all 32 pass.
- A `test:db` run straight after the Maestro runs failed 4 count tests in `everyone_group` and `group_posts` (the flows' posts and accounts were in the same local database); after `npx supabase db reset` it passed (above).
- Screenshots checked (`artifacts/maestro/2026-12-16_131154/…/screens/`): `delete-account-light/dark` (Close chosen, What happens), `delete-account-ready-dark` (Delete everything now, list, DELETE typed), `account-close-ready-light/dark`, `welcome-closed-light` (notice), `account-closed-light/dark` (title, day, Restore / Keep it closed / Delete everything now; readable in both), `account-restored-groups-light` (Close Study Circle back, "You started this group", Lou's updates back).
Device check (human, Pixel, after the cloud dev steps below):
1. Profile → Delete account → Close my account, with a test account that owns a group with someone else in it → signed out; an email "Your Grow365 account is closed" with the date   [ ] Android
2. On another phone signed in as the same account → it is signed out within the hour (when its session refreshes)   [ ] Android
3. As the other member: the closed person's posts and replies (and replies under them) are gone, and the group's owner is now you   [ ] Android
4. Sign in again as the closed account → a moment of Home may show, then "Your account is closed" with the date; Keep it closed → Welcome's notice   [ ] Android
5. Sign in again → Restore my account → the app opens; the group shows you as a member, your posts and replies are back   [ ] Android
6. Delete account → Delete everything now (type DELETE) → deleted; an email "Your Grow365 account has been deleted"   [ ] Android
Not verified / risks:
- Emails were not sent locally (no Brevo key): the wording is tested, but the first real email is on cloud dev. Apple "Hide my email" addresses need grow365.net registered with Apple's private relay before they receive these (the human, in the Apple Developer account).
- The 7-day reminder and the 30-day deletion on cloud dev can only be seen by moving a test account's `delete_after` (I can do that with your OK).
- An email account that signs in while closed can see Home for a moment before the closed screen (the guard doesn't make email accounts wait for their profile, which existing tests require).
- The privacy policy (task 1.6) and Play's Data safety form still need the 30-day wording.
Cloud dev (the human's OK, 2026-12-16: "yes do those four steps"):
1. `supabase db push --remote`: the dry run listed only `20261216014547_closed_accounts.sql`, and only it was applied. Checked read-only: `private.close_account` DEFINER, `public.close_account` INVOKER, `restore_account` executable by authenticated and not anon, `call_purge_closed_accounts` not by authenticated, cron `purge-closed-accounts` at `41 3 * * *`, no closed accounts.
2. `functions deploy delete-account purge-closed-accounts`: delete-account v17 (`verify_jwt` true), purge-closed-accounts v1 (`verify_jwt` false).
3. `secrets set PURGE_CLOSED_ACCOUNTS_SECRET`: a new random 32-byte value, never printed; the temporary files were deleted. `BREVO_API_KEY` and `NOTIFY_REPORT_SENDER` were already set (2026-11-30).
4. Vault `purge_closed_accounts_url` (the project's function URL) and `purge_closed_accounts_secret` (the same value) created.
- End to end: `private.call_purge_closed_accounts()` fired once by hand → 200 `{deleted: 0, failed: 0, confirmed: 0, reminded: 0, remindFailed: 0}`, so the Vault secret matches the function's.
Next: the device check on the Pixel (above). The first real emails come from step 1 of it.

Moderators on cloud dev (2026-12-16, the human's request): there were none (0 of 6 profiles). Set by sign-in email with SETUP step 3 (now email-based): Nadun and Lou Fortier → `is_moderator = true`; both matched, and a recount shows 2 moderators of 6 profiles. Report emails now go to both, and both see Profile → Moderation after reopening the app.

### 2026-12-16 · 6.1z Five groups a person can own · AWAITING DEVICE CHECK
The human: "Change the max number of groups a user can create to 5. Create the appropriate UI features so the user knows his limit especially when he's about to create one".
Before changing it: on cloud dev nobody owned more than 5 groups (read-only count, no names: the most was 3).
Changed:
- `supabase/migrations/20261216004314_group_limit_five.sql`: `private.create_group` refuses a 6th owned group (`GROUP_LIMIT`); nothing else in it changed.
- `supabase/tests/groups.test.sql` (plan 147 → 153): 5 owned → the 6th is `GROUP_LIMIT`; deleting one frees a place; making another member owner frees a place; a group passed to you counts, and above 5 you keep them all but can't start another (new user hank).
- `src/features/groups/lib/groupAllowance.ts` (new): what counts (groups they own, never Lou's updates), room / last one / full / unknown, and the words.
- `CreateGroupScreen.tsx`: above Create group, a meter: "Groups you own: N of 5", a pip per group (theirs in the primary colour, this one orange, the rest outlined) and "After this one, you can start N more." / "This will be your last one. You can own up to 5 groups." Read out as one sentence. At 5 or more, the form gives way to "You own 5 groups": why, how to make room (delete one, or make another member its owner in Group info), the groups they own (each opens the group, replacing New group so Back goes to Groups) and Back to Groups. If their groups can't load, the form shows "You can own up to 5 groups." and the server decides. Subtitle now "People can find it in Discover."
- `groups.ts`: `ownedMax: 5`; a `GROUP_LIMIT` refusal refreshes My groups, so the screen turns to the limit (a group started on another phone). `errors.ts`: the refusal now says "You already own 5 groups, the most one person can own. To start another, delete one or make another member its owner."; `isGroupLimitError`.
- `docs/SPEC.md` R5, §6 (`create_group`), §10.4 row; `docs/PLAN.md` 6.1z.
- Maestro: `groups-create.yaml` checks the meter at 0 of 5 (light, dark) and gets a `create` tag; new `groups-limit.yaml` (tags `groups`, `limit`, `backend`) and `subflows/create-group.yaml` (used only by it): 4 groups, the last-one note on the 5th, the limit view, a group opening from it, then the account is deleted so its groups go too (R10).
Proof so far:
- pgTAP `groups.test.sql` failed first for the new rows (3 of 153: the 6th created, 7 owned, the create above the limit allowed), then passed after the migration.
- Jest: `groupAllowance.test.ts` (10 new) and GroupsScreens New group (9 new or changed) failed before the code, then passed; groups suites 353 passed.
- `npm run verify` → Jest 96 suites, 1,647 passed; pgTAP 42 files, 1,634 passed; Deno 251 passed; typecheck and lint clean.
- Maestro (local stack, Metro 8082; run `2026-12-16_115547`, log `artifacts/logs/e2e-6.1z-2026-12-16.log`): `create`, `limit` + smoke → 5/5 passed in 10m 41s (Auth session, Groups create, Groups limit, Health, Launch). The new subflow `create-group.yaml` is used only by `groups-limit`, so the full suite wasn't run. Afterwards no "Limit Study" group was left in the database (deleted with the account).
- Screenshots checked: group-create-allowance-light/dark ("Groups you own: 0 of 5", the orange pip, "After this one, you can start 4 more." above Create group), group-create-last-light (4 blue pips and an orange one, "This will be your last one."), group-limit-light/dark ("You own 5 groups", the explanation, the 5 groups with chevrons, Back to Groups).
Device check (human), after `supabase db push` to cloud dev (asked first) and a reload:
1. Groups → New group: the meter shows how many groups you own of 5 and how many are left after this one.   [ ] Android  [ ] iPhone
2. With 4 owned, New group says this will be your last one; after creating it, New group shows "You own 5 groups" with your groups, and one opens from there.   [ ] Android  [ ] iPhone
3. Delete one (or make another member its owner) → New group shows the form again.   [ ] Android  [ ] iPhone
4. Light and dark look right; with TalkBack, the meter reads as one sentence.   [ ] Android  [ ] iPhone
Cloud dev (the human's OK, 2026-12-16): `supabase db push` applied only `20261216004314_group_limit_five.sql`; checked read-only: `create_group` now refuses at 5, runnable by signed-in users, not anon.
Not verified: iPhone.
Next: the human runs the device check above (with 6.1y's).

---

### 2026-12-16 · 6.1y The seam's dot is orange only for new posts · AWAITING DEVICE CHECK
The human: "i want it to be so that the dot is orange only if the message is unread, if it has been read/viewed previously then it is the same color as the fading line". Their answers the same day: the dot follows the post below it, "also make sure there is a orange dot above the newest (or top-most) post", orange until you leave the group, new replies count too. Read as: the new top seam follows the same rule (orange while the newest post is new, grey after).
Changed:
- `supabase/migrations/20261215233723_group_read_marks.sql`: `private.group_read_marks(p_user, p_group)` (SECURITY DEFINER, assert_caller, NOT_MEMBER) and the SECURITY INVOKER wrapper `public.group_read_marks(p_group_id)`: the caller's read mark on each tab, or their joining time. `group_reads` stays closed to clients.
- `supabase/tests/group_read_marks.test.sql` (new, 14), `security.test.sql` (allowlist); `src/types/database.types.ts` regenerated.
- `src/features/groups/lib/feedSeams.ts`: `threadIsNew` (someone else's post or reply, not removed, after the mark; no mark → nothing new).
- `src/features/groups/api/unread.ts`: `useGroupReadMarks` (once per visit: its own key per mounted group screen, never refreshed, not retried); `groups.ts`: `readMarks` key, outside `groups` so broad refreshes don't retake it.
- `GroupHome.tsx`: the marks are taken before the tab is marked read (a failure doesn't hold marking up); each seam's dot is orange while the thread below is new; a seam above the newest thread. `Seam.tsx`: comment.
- `docs/SPEC.md` §8 (the rule), §6 (`group_read_marks`), §10 (error matrix), the `group_reads` row.
Proof:
- `npx supabase test db` (new file + security) → 28 passed; `npm run verify` → Jest 95 suites, 1,629 passed; pgTAP 42 files, 1,628 passed; Deno 251 passed; typecheck and lint clean.
- Jest: `feedSeams.test.ts` (7 new: after/at/before the mark, other offsets and microseconds, own posts, new replies, removed posts, no mark); GroupDiscussion (4 new: orange and grey by the mark incl. a new reply, the top seam grey when nothing is new, marks taken before the tab is marked read and once per visit across tab switches, all grey and still marked read when the marks fail). The new rule tests failed before `threadIsNew` existed.
- Maestro (fresh `db reset`, run `2026-12-16_104634`, log `artifacts/logs/e2e-6.1y-2026-12-16.log`): `discussion`, `lou` + smoke → 5/5 passed (Auth session, Groups discussion, Lou's updates, Health, Launch).
- Screenshots checked (`artifacts/maestro/2026-12-16_104634/`): group-home-light (orange dot above Bob's post, new to Alice), group-thread-rail-light/dark (orange above Carol's question; Bob's reply is new), group-home-bob-light (Bob's view: orange, Alice's reply is new to him), groups-lou-page-light, groups-lou-link-dark (orange above and between Lou's updates, all posted during the run). The local seed has no posts a person has already seen, so no screenshot shows a grey dot: that's Jest's and the Pixel's.
Device check (human), after `supabase db push` to cloud dev (asked first) and a reload of the Pixel's dev build:
1. Open a group whose posts you've seen before → every dot grey, including the new one above the newest post.   [ ] Android  [ ] iPhone
2. From another account or phone, post in that group; open it → orange dot above that post. Go back and open the group again → grey.   [ ] Android  [ ] iPhone
3. Reply (from the other account) under an older post; open the group → that post's dot is orange.   [ ] Android  [ ] iPhone
4. Lou's updates behaves the same; light and dark both look right.   [ ] Android  [ ] iPhone
Not verified / risks: the cloud dev database doesn't have `group_read_marks` until the migration is pushed; until then the Pixel shows every dot grey (the marks fail, as designed) and marking read still works. iPhone not checked.
Cloud dev (the human's OK, 2026-12-16): `supabase db push` applied only `20261215233723_group_read_marks.sql`; checked read-only: `private.group_read_marks` SECURITY DEFINER, `public.group_read_marks` INVOKER, both runnable by signed-in users, not by anon. The Pixel was unplugged, so the app wasn't reloaded for it.
Next: the human runs the device check above (they'll do it later).

---

### 2026-12-16 · Full Maestro run; fixes: Home swipe skips a card, Profile links Back · DONE
Human: "let's run the maestro runs - we have time also for a full e2e run emulator flows", then "give me updates as a flow completes (pass/fail)".
Full run (local stack, Metro 8082, fresh `db reset`; run `2026-12-16_081812`, log `artifacts/logs/e2e-full-2026-12-16.log`): **28/30 passed**, including Groups discussion and Lou's updates (6.1w) and I did it (6.1x). Two failures, neither from the 6.1w/6.1x work:
- **Home:** one swipe left from Today landed on the Christmas special, not Tomorrow. The seed's special is open until 5 January, so Home has 4 cards; Android's `disableIntervalMomentum` stops on the next card past where the finger lets go, so a drag longer than one card skips one. SPEC §8 says each swipe snaps one card, so this is an app bug (it would show on phones too, whatever studies are loaded: there are always the three day cards plus the specials).
- **Profile links:** the Privacy link opens grow365.net, which answers "Page not found" until the legal pages are up (task 1.6); that page adds a step to the browser tab's history, so one Back stayed in the browser.
Changed:
- `src/features/home/components/StudyCarousel.tsx`: during a drag the stops are only the card it started on and its two neighbours (`snapToOffsets`, was `snapToInterval`); if the narrowed stops reach the phone too late (busy JS thread) and a swipe settles two cards on, it glides back to the neighbour; `contentOffset` is now iOS only, because Android scrolls to it again on every prop update and jumped back to Today when the stops changed (seen on the emulator; React Native's `ReactHorizontalScrollViewManager.setContentOffset` scrolls unconditionally). Android's first frame is placed by `onLayout`'s `scrollTo`, as before.
- `src/features/home/__tests__/HomeScreen.test.tsx`: one card per swipe (stops narrow during a drag and widen after), the glide-back when a swipe settles two cards on, and no `contentOffset` on Android; the two older reads of `snapToInterval` now read the stops.
- `.maestro/profile-links.yaml`: Back is pressed until Profile shows, at most three times.
Proof:
- Rerun 1 (`home`, `profile`, smoke; fresh `db reset`) → 7/8: Profile links, Profile, Specials, Delete account, smoke passed; Home failed (it reached Yesterday, then jumped back to Today: the `contentOffset` problem above). A Maestro probe (Tomorrow → Today → Yesterday, wait 15 s) showed Today before the fix and Yesterday after it.
- Rerun 2 (`home` + smoke) → 4/5: Home failed once more: right after the dark/light switch a swipe from Today reached Christmas (the narrowed stops arrived late), hence the glide-back. The app was edited while this run's last flow (Specials) ran, so rerun 2 doesn't count as proof.
- Rerun 3 (`home` + smoke, run `2026-12-16_101727`) → **5/5 passed** (Auth session, Health, Home, Launch, Specials).
- `npx jest src/features/home` → 67 passed; `npm run verify:fast` → 95 suites, 1,618 passed (typecheck and lint clean).
- Screenshots (rerun 3, `artifacts/maestro/2026-12-16_101727/Home/takeScreenshot/screens/`): home-today-light/dark (Today, second dot), home-tomorrow-light (Tomorrow, third dot, Christmas peeking), home-yesterday-light (Yesterday, first dot); dark text readable.
Device check (human):
1. On the Pixel (dev build or next APK), Home: drag slowly across most of the screen from Today to the left → stops on Tomorrow, not Christmas.   [x] Android  [ ] iPhone
2. Flick quickly left and right a few times → one card per flick; it never jumps back to Today by itself.   [x] Android  [ ] iPhone
3. Close and reopen the app → Home opens on Today.   [x] Android  [ ] iPhone
Device result (human, 2026-12-16, Pixel dev build on cloud Metro 8081): "all three checks pass". Also seen: after a fresh launch Home opened on Today.
Not verified / risks: iPhone not checked (iOS ticks open); feel on a real phone (if the narrowed stops are late, a long drag lands on the second card and glides back to the first: correct but visible; on the emulator it happened once, right after a theme switch). iOS isn't touched except that the stops now change during a drag; iOS reads them when the finger lifts.
Next: 6.1w and 6.1x device checks; then 6.2 Security review.

---

### 2026-12-16 · Task 6.1e iOS catch-up; 0.1, 0.3, 0.7 and 1.3 · DONE
Human: "can we do step 6. the 6.1e iOS catch-up, so we can complete the early setup tasks as well".
Where 6.1e stands: stage A partly, B replaced by TestFlight (step 1 DONE 2026-12-11), C DONE, step 3 (PKCE S256) and step 4 (D7) DONE. Left: **stage D, the iPhone session** (deferred 2026-12-11: no iPhone at hand), then E is a handover to 6.4/6.5. Since then cloud dev has an iPhone push token (from 2026-12-14), so a TestFlight build ran on an iPhone, but no checklist step was reported.
What each early task still needs:
- 0.1: SETUP §1–3 done or dated. Tools re-checked today (below): every §2 item is now in place. Open in §1: D-U-N-S, Google Play Console (organisation), Expo organisation (D14: personal until before 6.4), Supabase organisation, ministry Google account (D14: before 6.5). These need target dates from the human.
- 0.3: the iOS half. The plan says a dev build that opens and hot-reloads on the iPhone; since 2026-12-11 the iPhone route is TestFlight (no hot reload). The human decides whether "TestFlight build opens" closes it, or a dev build is still wanted (needs the iPhone registered with `eas device:create` and Developer Mode).
- 0.7: the reader on the iPhone (checklist step 4).
- 1.3: a real sign-up on the iPhone (step 2).
Tool checks (2026-12-16): `node -v` v26.13.0 (even-numbered, newer than SETUP's 24 LTS; every build and test this month ran on it); `git --version` 2.47.0.windows.2, `core.longpaths` true; `docker --version` 29.9.2; `deno --version` 2.9.8; `maestro --version` 2.12.1; `eas --version` eas-cli/28.2.0; `java -version` OpenJDK 17.0.21.1 (Zulu), `JAVA_HOME` set; `ANDROID_HOME` set; `adb devices` (Pixel unplugged right now; it was listed as `57021FDCH0031G` all month).
iPhone checklist (replaces the 2026-12-11 one; TestFlight build 12, version 2.6.0, cloud dev; the Pixel as the second person):
1. Install (0.3): TestFlight → Grow365 Preview → 2.6.0 (12). It opens.
2. Sign-up (1.3): a new account with email and password; the 6-digit code arrives and works; sign out and in; quit fully and reopen: still signed in. Forgot password with a code.
3. Sign-in: Apple shows the native sheet (Face ID), not a browser; Google completes and comes back; Facebook completes or fails with a friendly message.
4. Reader (0.7): yesterday, today and tomorrow; the page fits and scrolls; a tap toggles full screen; links don't leave the reader; the bookmark sticks.
5. Home and motion: the carousel swipes smoothly; the streak haptic once; light and dark; with Reduce Motion on, nothing slides.
6. "I did it": in today's study, stay on the Practice section about 20 s, the button unlocks; share it to a group with a note; the Pixel sees it and gets a push.
7. Push via APNs: from the Pixel post in a shared group (Discussion, then Prayer): the iPhone gets each, and a tap opens the right tab. The daily reminder set 2 minutes ahead fires.
8. Lou's updates: the Facebook, Clapper and Instagram videos play in the post with sound, one at a time.
9. Photo picker: a profile picture and a group picture (16:9 crop) show after reopening.
10. Camera QR: Groups → Scan a QR code; permission asked only there; scanning an invite shown on the Pixel opens the group with Join.
11. Invite link: tapped in Messages or Notes, it opens Grow365 Preview on the group; signed out, it opens after sign-in.
12. Journal, groups, Report and Block: write an entry; Report and Block are offered on a group post.
13. One Apple ID on both phones: the same Apple ID on the iPhone and the Pixel reaches the same account.
14. Last, with a throwaway Apple account: delete the account in the app; it signs out; in iOS Settings → Sign in with Apple, Grow365 Preview is gone.
The human's answers (2026-12-16):
- iPhone: "only briefly". So the steps that close the early tasks go first: 1 (0.3), 2 (1.3), 4 (0.7). The rest stays open in 6.1e.
- 0.3 iOS: "TestFlight opens" closes it (no dev build with live reload on the iPhone).
- 0.1: "except for expo organisation, supabase organisation and ministry google account, we have everything else, and to be honest we can leave as is without any issues". So the D-U-N-S number and the Google Play Console organisation account are done (SETUP §1 ticked). Expo and the content Google account are already personal by D14's changes; the Supabase organisation isn't covered by D14 yet, and D14 still plans to move Expo and Google before 6.4/6.5. Recording "leave as is" means changing DECISIONS D14: asked the human.
- The human: "yes update D14, all three steps pass".
  - DECISIONS D14: new change entry (2026-12-16): Expo, Supabase and the content Google account stay personal, release included; the planned moves are dropped; a prod `INGEST_HMAC_SECRET` is still needed; give the ministry a way into Expo and Supabase before release. PLAN 6.5 and 6.1e and SETUP §1 updated to match.
  - iPhone (TestFlight build 12, cloud dev): step 1 install and open, step 2 sign-up (code, sign out and in, still signed in after a full quit; forgot password was "if there's time" and is counted in the human's "pass"), step 4 reader (three days, page fit and scroll, tap for full screen, links stay in, bookmark sticks): **all PASSED**.
  - Ticked in PLAN: 0.1 (SETUP §1–3 done or decided; tools logged above), 0.3 (iOS: TestFlight opens, the human's choice), 0.7 (iOS reader), 1.3 (iOS sign-up).
  - 6.1e stays open: checklist steps 3 and 5–14 need a longer iPhone session.
- The human, later the same day: "i can say 6.1e checks pass on both devices too". Checklist steps 3 and 5–14 PASSED on the iPhone (TestFlight build 12) and the Pixel. 6.1e ticked; stage E (export compliance, store records, privacy labels, screenshots, legal pages, demo account, prod build) stays with 6.4/6.5 as planned.

### 2026-12-16 · Fix: `InvalidCredentials` on group pushes · DONE
Human: "look into why this error might be happening, fix it, prove you've fixed and also make sure there are no additional bugs".
What the logs and database show (cloud dev, read only):
- `npx supabase logs --remote --service functions --since 24h`: 32 group pushes, **every one** had failures, all `InvalidCredentials`: 20 × sent 1 / failed 1, 10 × sent 1 / failed 3, 2 × sent 2 / failed 2. No other error code; the receipts checks removed nothing.
- `npx supabase db query --remote --read-only` on `push_tokens` (platform and dates only, no tokens): 5 phones: 4 Android (one person with 3, from 2 Dec, 12 Dec and 15 Dec; another with 1, from 15 Dec) and 1 iPhone (from 14 Dec).
Why (most likely):
- Expo's docs: `InvalidCredentials` means the push key for that app is missing or wrong (Android: the FCM V1 service-account key in EAS; iOS: the APNs key). It is not a problem with the phone or the code: the same message goes to every phone, and the phones that have their app's key get it.
- Expo keeps push keys per app identifier. On 2026-12-01 the FCM V1 key was uploaded with `eas credentials` for the development build (`net.grow365.app.dev`), and that's the only app a push has been seen arriving on. The test-build APKs are a different app (`net.grow365.app.preview`). If it has no FCM key, every tester's Android phone fails like this; up to 3 failures per push matches that.
- Not yet ruled out: the iPhone's APNs key (TestFlight, `net.grow365.app.preview`). The log can't say until the change below is deployed.
- The function only threw away Expo's explanation (which names the app) and the phone's platform, so the log couldn't say which.
Changed (no change to who gets pushes, or to tokens):
- `expo.ts`: a push-key error (`InvalidCredentials`, `MismatchSenderId`) keeps Expo's explanation, cleaned: push tokens → `<token>`, `@account` → `@<account>`, plain characters only, at most 300 (`credentialDetail`). Other errors keep no message (DeviceNotRegistered's names the token). Receipts the same.
- `handler.ts`: the `sent` log adds `failures` (grouped by error, platform and explanation, with a count of phones) and `sentTo` (phones per platform that got it); the `receipts` log adds `failures` (receipt errors weren't logged at all before). Only `DeviceNotRegistered` still removes a token.
- `index.ts`: reads each token's `platform` (already stored).
- `docs/SPEC.md` §6 notify-group-post: what its log may hold.
Proof:
- 6 new Deno tests failed first (50 passed, 6 failed), then pass: explanation kept and cleaned (tokens, account, `<script>`), capped at 300, only for push-key errors, receipts too; the log groups failures by platform with phone counts, keeps the token, and never holds a token.
- `deno check` of `index.ts` clean; `npm run test:functions` 251 passed (was 245); `npm run verify:fast` 95 suites, 1,616 passed; Prettier clean.
Not done (needs the human):
1. Put the FCM V1 key on the test-build app: expo.dev → the grow365 project → Credentials → Android → `net.grow365.app.preview` → FCM V1 service account key → choose the key already uploaded (or `eas credentials -p android`, the `preview` profile → Google Service Account → push key (FCM V1) → use the existing key). Do the same for `net.grow365.app` so store builds don't have the same problem later. No rebuild needed; phone tokens stay the same.
2. OK to deploy `notify-group-post` to cloud dev, so the log names the failing app and platform.
3. Then post in a group with testers. Proof of the fix: the function log shows `failed: 0` (or names what's left), and a tester's APK phone gets the push.
- Update (the human, expo.dev Credentials): Android lists only `net.grow365.app` and `net.grow365.app.dev`; **`net.grow365.app.preview` isn't there at all**, so it has no FCM key. This confirms the cause for the test-build APKs (they're built on this PC, so EAS never made an entry for that app). Fix per Expo's FCM docs: Credentials → Android → **Add application identifier** `net.grow365.app.preview` → Service credentials → FCM V1 service account key → **Add a service account key** → choose the key already uploaded (or upload the same Firebase JSON). No keystore is needed there: the APKs are signed on this PC.
- The expo.dev wizard for a new Android app identifier insists on a keystore, so the human used `eas credentials -p android` (APP_VARIANT=preview, profile `preview`) → Google Service Account → FCM V1 key, with no keystore, and confirmed "i've added the key".
- **Proof (cloud dev function log):** the post before the key, 19:57:30 UTC 2026-12-15: `sent 1, failed 1, errors [InvalidCredentials]`. The human's post after the key, 20:50:27 UTC: **`sent 5, failed 0, errors []`**: every phone, the test-build ones included.
- Deployed (the human: "yes deploy it"): `npx supabase functions deploy notify-group-post` (the CLI needed `--yes` in agent mode). Check: a POST without the secret → 401. The next failure, if any, now names its platform and app.
- Device (2026-12-16): the human: "yes the test build phone got the notification". DONE.
- Store builds, for later (6.4 / Phase 7): iOS credentials on expo.dev list only `net.grow365.app.dev` and `.preview`. `net.grow365.app` doesn't need adding by hand: EAS makes it at the first production iOS build. At that build, say yes to push notifications and reuse the existing APNs key (one key serves every app on the team). Then check that expo.dev shows a push key on iOS `net.grow365.app` and an FCM V1 key on Android `net.grow365.app`, before release.
4. If the iPhone still fails after step 1: on expo.dev check the iOS `net.grow365.app.preview` push key, or `eas credentials -p ios` to make a new one.

### 2026-12-16 · Test build 2.6.0 (versionCode 9): TestFlight build 12 and APK · DONE (built and uploaded); Apple processing and export compliance pending
Human: "make a new test build 2.6.0, do the test flight build first then the .apk". Recipe and log: `docs/TEST_BUILDS.md`.
- `app.config.ts`: version 2.6.0, versionCode 9 (`5e5da29`, on top of everything pushed: 6.1s–6.1x and the push-token fix). Cloud dev already has every migration and `link-preview` these need; 6.1w and 6.1x are app-only.
- iOS: `eas build --platform ios --profile testflight` → build `53018a5b` FINISHED, 2.6.0, build number 12. `eas submit --profile testflight --id 53018a5b…` → submission `3b7611b1`, uploaded to ASC app 6845868042.
- Android: Preview prebuild, `assembleRelease` with the cloud dev values (BUILD SUCCESSFUL in 18m 37s; `artifacts/logs/apk-2.6.0.log`). Checked: `aapt` → `net.grow365.app.preview`, versionCode 9, versionName 2.6.0; `apksigner` SHA-1 `5e8f16…f625`; the bundle has the cloud dev URL and no `10.0.2.2` or `:54321`. Copied to `artifacts/apk/Grow365-Preview-2.6.0.apk`. `android/` regenerated for the dev variant afterwards.
- `npm run verify:fast`: 95 suites, 1,616 passed. (A run during the APK build had 9 moderation tests time out under the load; the moderation file alone passed 13/13, and the full run passed once the build was done.)
Not verified: the APK installed on the emulator (not started, to spare memory) and the TestFlight build on an iPhone (no iPhone here).
Next (human): when Apple's email arrives, answer export compliance as before; testers update in TestFlight. Share the APK with Android testers (installs over 2.4.0, keeps their sign-in). Lou's phone needs this build for 6.1s–6.1v.

### 2026-12-16 · 6.1x "I did it" starts locked again when a study comes round next year · DONE
The human: on the Pixel this morning yesterday's card's "I did it" was fully unlocked and today's a quarter of the way: "is this the intended effect or a bug? i want it to be so that next year when these cards come around they are locked and have to be started over".
- What they saw is as designed (6.1h, the human's decisions 2026-12-14): the 20 seconds add up across scrolls and visits, so yesterday's study, read in Practice yesterday while it was today's, stays unlocked, and today's keeps the time spent in it yesterday while it was tomorrow's.
- The problem was next year: the time was kept under the study id alone, and since 6.1m (R1a) the same study (same id) comes back every year, so it would have come back already unlocked unless the phone had since forgotten it (it keeps the 100 most recent).
- `practiceReads.ts`: `practiceKey(studyId, forDate)` (`<id>@<date>`); time is kept per study and the day it's for this time; saved time without a date is dropped when read. `usePracticeReads.ts`: `usePracticeRead(studyId, forDate)` and `usePracticeTimer(studyId, forDate, active)` (nothing read or counted until the date is known). Home cards pass the page's date (a special: its date this year, from `home_specials`); the reader passes `get_study`'s date (the day the study is for, R1a). No server change.
- Side effect: time saved on phones before this change is dropped once (it can't say which year it was for), so a study part-read in Practice before this needs its 20 seconds again.
- Proof: Jest `practiceReads.test.ts` (the key; next year's key has no time, read or part-read; id-only saved time dropped), `HomeDidIt.test.tsx` (last year's time and id-only time → today's card still locked, three padlocks), `StudyReaderScreen.test.tsx` (the same in the reader; this year's 20 seconds are saved under this year's day). Run against the old code first: two suites couldn't load (`practiceKey` doesn't exist) and the third had a failing test. `npm run verify:fast`: 95 suites, 1,616 passed; Prettier clean.
- Not yet: Maestro `practice` + smoke (the emulator wasn't started: memory, as for 6.1w).
- Device checklist (Pixel dev build, after a reload):
  1. Home: every card's "I did it" is locked again (the time saved before this change is dropped once).
  2. Open today's study, stay in Practice for 20 seconds: it unlocks; back on Home, today's card is unlocked too.
  3. Tomorrow: yesterday's card (today's study now) is still unlocked.
- Device (Pixel, dev build, cloud dev, 2026-12-16): the human: "those pixel checks work". Check 3 can only be seen tomorrow. Still open for the tick: Maestro `practice` + smoke. Human (2026-12-16): leave Maestro for later (for 6.1w and 6.1x, with the full-suite rerun).
- Closed 2026-12-16: Maestro full run (`2026-12-16_081812`, 28/30; the two failures were Home and Profile links, see the entry above) passed I did it; screenshots checked in light and dark (the local seed has no two posts in a row, so the seam itself is proven by Jest and the Pixel). The human: "6.1w and 6.1x can be marked as sucessful and checked".

### 2026-12-16 · 6.1w The fading line between every post · DONE
The human: "there needs to be a seperator between posts in Lou's updates group - i think we did this for the other groups but i don't see it here. i'm talking about something purely visual. implement!", then "make sure the fading line is in between every single post", then "change the color of the dot to the same color as the seperator".
- Why it was missing: 6.1r's seams are there, but between two posts by the same person on the same day the feed drew only the small orange bead (so a run of one person's posts read as one). Nearly every update in Lou's updates is by the same poster, so between big video cards there was only a 6 px dot (seen in `artifacts/screens/groups-lou-facebook-dark.png`).
- First pass (Lou's updates only) replaced the same day by the human's second message: every group feed now draws the bead and fading line between every two threads, whoever wrote them; the day label where the day changes, as before. Replies stay on their rail (no seam between a post and its replies); the journal is unchanged.
- `feedSeams.ts`: `feedSeam` returns only the day label (or none); who wrote the posts no longer matters. `Seam.tsx`: the bead-only kind removed; `roomy` (12 pt above and below instead of 4) used by Lou's updates for its big posts. `GroupHome.tsx`: `feed-seam-line` / `feed-seam-day`. SPEC §8 "Seams between posts" updated.
- The dot: in group feeds the bead is now the line's colour (`colors.border`) instead of Warm Orange (`Seam` `quiet`). The journal keeps the orange bead, since it sits on the journal's orange margin rule.
- Proof: Jest `feedSeams.test.ts` (same day → line; same person again → still the line; older day → the day; UTC+14 / UTC-10) and GroupDiscussion (a group: line, line, day, day for Bob/Bob/Carol/Carol/me; Lou's updates: three updates by one poster → line, line; the feed's bead has the border colour); the Lou's updates test failed first (two bead-only seams). `npm run verify:fast`: 95 suites, 1,613 passed; Prettier clean.
- Not yet: Maestro (`lou`, `discussion` + smoke) and light/dark screenshots: not started, the PC ran out of memory on the emulator last night; waiting for the human's go-ahead. The Pixel is on Metro 8081, so it has the change after a reload.
- Device checklist (Pixel dev build, after a reload):
  1. Lou's updates: an orange bead and a fine line fading to the right between every two posts, with a little more space; a day label where the day changes.
  2. Another group with several of your own posts in a row: the line between each of them too; replies still hang off their post on the rail.
  3. The dot before each line is the same grey as the line in groups; the journal's dot is still orange.
  4. Light and dark themes both look right.
- Closed 2026-12-16: Maestro full run (`2026-12-16_081812`, 28/30; the two failures were Home and Profile links, see the entry above) passed Lou's updates and Groups discussion; screenshots checked in light and dark (the local seed has no two posts in a row, so the seam itself is proven by Jest and the Pixel). The human: "6.1w and 6.1x can be marked as sucessful and checked".

### 2026-12-15 · 6.1v Videos start as they scroll into view in Lou's updates · DONE
The human: "can we make it so that the videos start playing automatically as the user scrolls. so if the user scrolls to the next post, the previous post that was on the page if there is a video stops playing and the new screen's post if it has a video starts playing". Asked first: data → "Wi-Fi and mobile data" (no network check, no new dependency); sound → first "Muted, tap for sound", then later the same evening (queued until their usage reset): "videos autoplay with sound ON rather than off … after building that - go on to do a full emulator flow e2e of the whole suite".
- YouTube's Required Minimum Functionality allows autoplay once more than half the player is on screen, one autoplaying player at a time (https://developers.google.com/youtube/terms/required-minimum-functionality). A post counts as in view at 70% for 250 ms; cards are at most half the screen, so that is always reachable and most of the player shows.
- `videoStore.ts`: besides `playing`, it knows the feed's posts in view (`setVisible`), the feed cards and their posts (`join`/`leave`), and a `held` card (stopped by someone: full screen, "Watch on …", a player error; it waits for a tap until it has left the view). `pickVideo`: a video still in view carries on (tapped or not); otherwise the topmost card in view starts; none in view → stop; videos outside the feed (composer, full screen) are left alone; with Reduce Motion nothing starts on its own.
- `GroupHome`: `onViewableItemsChanged` (thread and its replies' ids, in order) with `viewabilityConfig`; Reanimated `useReducedMotion`; leaving the group stops its video. Only Lou's updates' cards join (other groups have no video cards; the composer's card doesn't join). Shared card hook `useInlineVideo`.
- Sound: a video that starts on its own starts exactly as after a tap, with sound (each player's own controls pause and mute it). The first, muted version (a "Turn sound on" button under the video, players started muted and unmuted by an injected script) was built, proven (lou,smoke 4/4) and then removed whole when the human chose sound on: no muted state, no sound button, no sound-on scripts are left.
- Proof: Jest `videoStore.test.ts` 10 (topmost starts; scroll hands over; a video still in view carries on; none in view; a tapped video keeps playing in view, stops out of view; a stopped one waits until it has left; Reduce Motion; cards joining late and leaving; composer untouched; one at a time); `player.test.ts` (YouTube's page has autoplay and no mute anywhere); GroupDiscussion 3 (the feed reports the post in view → the Instagram reel starts with the with-sound start script, no sound button, stops out of view; Reduce Motion: nothing starts, a tap plays with sound; a YouTube video that starts on its own has no mute). `npm run verify:fast` 95 suites, 1,612 passed; Prettier clean.
- Maestro, full suite (the human asked for it): NOT RUN TO THE END. After a local `db reset`, `npm run e2e` started on the emulator; "Auth session" failed after 4 m (home screen not seen), then Claude Code stopped the emulator, Metro 8082, `functions serve` and the suite because the PC ran critically low on memory, and the remaining 29 flows failed in under a second each with no device (30/30 failed, none of it about the app). Not restarted, as the memory note says. The earlier sound-off build passed `lou,smoke` 4/4 (see below); the sound-on change hasn't been through Maestro yet. Next: rerun the full suite once memory allows (close other apps first; the emulator needs about 4 GB). Human (2026-12-16): not now; saved for later, run it when they say.
- Earlier, sound-off build, Maestro `lou,smoke` 4/4 in 9 m 31 s: the top video started on its own, scrolling on stopped the reel and started the next post's video (`artifacts/screens/groups-lou-video-light.png`, `groups-lou-facebook-dark.png`, `groups-lou-autoplay-next-light.png`).
- Device checklist (Pixel dev build, after a Metro reload):
  1. Open Lou's updates: the top video starts on its own, with sound.
  2. Scroll down: the video that left the screen stops and the next post's video starts, with sound. Scroll back up: the earlier one starts again.
  3. Tap play on a video lower down while another plays: only the tapped one plays.
  4. "Watch on …" or full screen, then come back: that video doesn't restart on its own until you scroll away and back.
  5. The phone's volume buttons and each player's own mute/pause work; with the phone on silent/vibrate, check it's acceptable that videos still make sound (Android plays media sound on silent).
  6. Turn on Remove animations (Settings › Accessibility): nothing starts on its own; a tap still plays.
  7. Scrolling stays smooth; leaving the group stops the video; other groups unchanged.
- Lou's phone needs the next test build (2.6.0).
- Device (Pixel, dev build, cloud dev, 2026-12-16): the human checked the list (autoplay with sound, scrolling hands over, one at a time, held videos, Reduce Motion) and said "all works". DONE.

### 2026-12-15 · 6.1u Instagram videos inline in Lou's updates · DONE
The human: "now in Lou's updates group i also want Instagram reels links to videos to also be played inline … here is a sample instagram reel link: https://www.instagram.com/share/GI4NGLnCP".
- Found first: the share link redirects (302) to `/tv/CVyZ5ZOhCYI/`. Instagram's embed page for the post (`/p/<code>/embed/captioned/`) answers every client tried, including the function's own user agent (1.6 s, 238 KB), and holds the post's type (`GraphVideo`), shape (720 × 1280), caption and poster. Unlike Clapper, Instagram answers Supabase's servers: cloud dev already holds a page card the server read from another Instagram share link today. The video files themselves are signed and expire, so the app plays Instagram's own embed rather than saving a file. Checked on the emulator in Chrome (through its DevTools port): the embed plays inline; started from a script, its video plays and Instagram's overlay goes away; with the video styled to fill the page, a tap shows the phone's own controls and nothing opens. The page sets no viewport (980 px layout) and all its links open new windows.
- Database: migration `20261215102020_instagram_video_previews` adds `link_previews.instagram_code` (`^[A-Za-z0-9_-]{5,40}$`) and widens `link_previews_inline_video` to exactly one of Facebook, Clapper or Instagram with its shape. Types regenerated. Seed: the Acts 28 reel (no picture).
- `link-preview`: `links.ts` `instagramCode` (reel/reels/p/tv, also after an account's name; share links name none), `mayBeInstagramVideo`, `instagramEmbedUrl`, `isInstagramPoster` (cdninstagram.com / fbcdn.net). `handler.ts`: the Facebook redirect follower is now `resolveNamed` (shared); `readInstagramEmbed` (the post itself must be `GraphVideo` with this code, shape 0.25–4; caption's first line; Instagram's own poster); `instagramPreview` (anything else falls back to a page card); a saved page card for an Instagram link that may be a video is read again; `index.ts` reads and saves `instagram_code`.
- App: `lib/instagram.ts` (embed address from the code only; a script that gives the page the phone's width and lets the video alone fill the player; a start script with sound and the phone's controls; navigation: the embed and its frames load, anything else opens outside). `InstagramPlayer` (WebView like Facebook's: incognito, no messages, no file access), `InstagramCard`, `InlineVideoCard` takes `Instagram` ("Instagram · Reel" when upright, else "· Video"), `PostText` and `ComposeLinkPreview` show it, `linkPreviews.ts` reads `instagramCode` (anything else dropped). No new dependency.
- Proof: pgTAP `instagram_video_previews.test.sql` 12 (plus Clapper and Facebook files: 40 passed); `npm run test:db` 41 files, 1,614 passed (after a local reset; see below). Deno link-preview 56 (10 new: share link followed, embed only for post links, photo/carousel/other post/bad shapes → page card, refused embed, sign-in redirect, off-site redirect, poster and no caption, saved page card read again); the reader also checked against the real embed page (0.5625, "Today’s Bible study from Acts 28", Instagram's poster; another code → nothing); `npm run test:functions` 245 passed. Live local run as the test poster: the reel link 200 in 1.4 s and the share link 200 in 0.5 s, both a video with code `CVyZ5ZOhCYI`; repeat from the saved copy 0.03 s. Jest `instagram.test.ts` 7 and GroupDiscussion Instagram 5 (plays in the embed with the scripts; "Watch on Instagram"; a wide video says Video; a bad code → ordinary card; composer); `npm run verify:fast` 94 suites, 1,598 passed; Prettier clean.
- Maestro `lou,smoke`: 4/4 in 8 m on the third run. The first failed at the "Did its today" step (`I_DID_IT_TODAY`: mod had already said "I did it" in the 20:15 run; the flow runs once a day without a local reset); the second failed at sign-in because the emulator keyboard showed a clipboard chip from the PC with a character Maestro can't read (I set the PC clipboard to plain text). Screenshots checked: `artifacts/screens/groups-lou-instagram-light.png`, `-dark.png` (card, own poster, "Instagram · Reel", title), `-playing-light.png` (the reel fills the card whole, no Instagram header or footer), `-controls-light.png` (a tap shows pause, 0:12 / 1:21, volume, full screen, seek).
- `npm run test:db` straight after the `lou` run failed 3 `group_posts` tests (6 extra posts in Lou's updates from the flow); it passes after a local reset: a test-state dependence that was already there, noted in memory.
- Cloud dev (the human: "push and deploy and restart pixel dev build"): `db push` applied `20261215102020_instagram_video_previews` (dry run first; `instagram_code` and `link_previews_inline_video` confirmed); `functions deploy link-preview` done (still 401 without a sign-in). Pixel dev build restarted from Metro 8081 (in front). Lou's phone needs the next test build (2.6.0): until then the 2.4.0 builds show his Instagram posts as an ordinary card with the poster and title.
- Device checklist (Pixel dev build, cloud dev, after the deploy):
  1. As a poster, start an update in Lou's updates and paste `https://www.instagram.com/share/GI4NGLnCP`. Within a second or two the composer shows the Instagram card with the poster and "Today’s Bible study from Acts 28". Post it.
  2. One tap plays it in the update with sound, filling the card; a tap on the video shows pause, seek and full screen.
  3. Only one video plays at a time (start the Clapper or Facebook one: the reel stops); leaving the screen stops it.
  4. "Watch on Instagram" opens it in Instagram or the browser.
  5. Light and dark; scrolling stays smooth.
- Device (Pixel, dev build, cloud dev, 2026-12-16): the human checked the list (the Instagram reel plays inline) and said "all works". DONE.

### 2026-12-15 · Where things stand (end of session, before compacting)
**The human asked to be reminded of the device checks after compacting: list them first thing.** Pending on the Pixel dev build: 6.1s Facebook (open `/share/r/1CpdAsbuF9/` in a new update → reel card; one tap plays with sound, Facebook's controls work; only one video plays at a time, leaving stops it; "Watch on Facebook" opens Facebook; light/dark and smooth scrolling) and the push fix's feel check (screens load quicker). iPhone: update to TestFlight build 11 once Apple has processed it and export compliance is answered.
Uncommitted on `main` (last commit `0d29169`, pushed): 6.1s Facebook, 6.1t Clapper, the push-token loop fix, the `clapper-page` log line in `link-preview`, version 2.4.0 / versionCode 8, docs. Cloud dev has both migrations (`20261215074517_facebook_video_previews`, `20261215090635_clapper_video_previews`) and the latest `link-preview` (phone-read Clapper details).
- 6.1t Clapper: the human confirmed on the Pixel ("ok that works"). Not yet ticked in PLAN or committed. Maestro `lou,smoke` passed before the poster-phone change; the change only adds the composer's phone read (covered by Jest and Deno), so it needs no new screenshots.
- 6.1s Facebook: still AWAITING DEVICE CHECK (its 5-step checklist in its entry).
- Push-token loop fix: shown working on the Pixel (1 registration per opening vs ~740 in 33 s on 2.2.0). It's in TestFlight build 11 and APK 2.4.0.
- Test build 2.4.0: TestFlight build 11 uploaded (submission `bcff205c`; the human answers export compliance when Apple's email comes) and `artifacts/apk/Grow365-Preview-2.4.0.apk`. Neither has the poster-phone Clapper reading.
Next (6.1u Instagram added later the same day: see its entry above):
1. The human checks 6.1s (Facebook) on the Pixel; then tick 6.1s and 6.1t in PLAN, mark both DONE here, and commit locally (one commit per task, or one for both, plus `fix(notifications): stop the push-token registration loop` and `chore(release): test build 2.4.0`). Never push without asking.
2. Test build 2.6.0 (versionCode 9) when the human asks, so Lou's phone reads Clapper pages: TestFlight first, then the APK (recipe in `docs/TEST_BUILDS.md`).
3. Follow-up: `notify-group-post` logs `InvalidCredentials` for one phone on each group push (a push key problem for one platform, seen 08:39 and 08:43 UTC); look into it.
4. Optional: the `clapper-page` log line can stay (it logs only Clapper's status, never the link).

### 2026-12-15 · Test build 2.4.0 (versionCode 8): TestFlight build 11 and APK · DONE (built and uploaded); Apple processing and export compliance pending
Human: "make test build 2.4.0 with the fix - do the new test flight build first then the apk". Recipe and log: `docs/TEST_BUILDS.md`.
- `app.config.ts`: version 2.4.0, versionCode 8. Built from `0d29169` plus the uncommitted changes (push-token loop fix, 6.1s Facebook, 6.1t Clapper); cloud dev already has both migrations.
- iOS: `eas build --platform ios --profile testflight` → build `15fda9d9` FINISHED, 2.4.0, build number 11, EAS credentials (team CFW7LM4TK2). `eas submit --profile testflight --id 15fda9d9…` (without `APP_VARIANT`) → submission `bcff205c`, uploaded to ASC app 6845868042.
- Android: Preview prebuild, `assembleRelease` with the cloud dev values (BUILD SUCCESSFUL in 21m 16s). Checked: `aapt` → `net.grow365.app.preview`, versionCode 8, versionName 2.4.0; `apksigner` SHA-1 `5e8f16…f625`; the bundle has the cloud dev URL and no `10.0.2.2` or `:54321`; installed on the emulator and opened to Welcome. Copied to `artifacts/apk/Grow365-Preview-2.4.0.apk`. `android/` regenerated for the dev variant afterwards.
- `npm run verify:fast` passed on this code (93 suites, 1,580 tests).
Not verified: the TestFlight build on an iPhone (no iPhone here).
Next (human): when Apple's email arrives, answer export compliance as before; testers update in TestFlight. Share the APK with Android testers (installs over 2.2.0, keeps their sign-in). Both stop the push-token loop once installed.

### 2026-12-15 · 6.1t Clapper on cloud dev: Clapper refuses the server (403) · decided: the poster's phone reads the page (below)
- The human posted the Clapper link from the Pixel: no card, just the link. `link-preview` answered 200 with no preview (09:31 and 09:40 UTC); nothing saved.
- Deployed (with the human's OK) a `link-preview` that logs why a Clapper page gave no video, without the link or the page (`{"fn":"link-preview","event":"clapper-page","status":…}`; new Deno test, link-preview 42 passed). The next try logged **`status: 403`**: Clapper's site (behind Cloudflare) refuses Supabase's servers, while phones and this PC get the page.
- No other way in for the server: `v.clapper.us` share links only redirect to the App Store, there's no public API or oEmbed (`/api/video/<id>` 404, `/oembed` 400), and the page's own scripts call no separate API. Disguising the server as a browser to get past Clapper's bot block was not tried, on purpose.
- Proposed (needs the human's decision, and an app build to reach posters): the poster's phone reads Clapper's page while they write (it's a public page they're linking anyway) and sends the video file, poster, title and shape to `link-preview`, which checks them (only an https .mp4 on myclapper.com, the poster on myclapper.com, a believable shape, a cleaned title) and saves them as now. Readers still never fetch the page. SPEC R16 changes ("nobody's phone fetches the page" gets this one exception, for posters).
- The human asked whether it would slow things down: no for readers (they read the saved preview as now); for posters, the phone reads Clapper's page (0.26–0.87 s for 44 KB, timed from here) instead of the server, once per link while writing. The human: "ok go ahead with the poster-phone approach".
- Built: app `clapper.ts` (`clapperVideoId`, `readClapperPage`, `fetchClapperDetails`: only `https://www.clapperapp.com/video/<id>` from the checked id, 6 s, quiet on failure) and `useFetchLinkPreview` sends `{ url, clapper }` for a Clapper link. `link-preview` takes optional `clapper` details (zod, strict; body up to 8 KB): file must be Clapper's .mp4, a foreign poster is dropped, a bad shape is 9:16, the title is cleaned, nothing is fetched; without usable details it reads the page itself as before. Checked from here that Clapper answers app-style requests (okhttp and iOS: 200; only a bare `curl` gets 403).
- Proof: Deno link-preview 46 (4 new: phone details saved with nothing fetched; foreign poster and bad shapes; bad files never saved; details on other links ignored; plus the bad-input and 8 KB cases); `npm run test:functions` 235 passed. Jest: `clapper.test.ts` +4 (link ids, page reading with entities, foreign file and poster, fetch only Clapper's page and give up quietly) and 2 GroupDiscussion tests (the composer reads Clapper's page and sends it; on failure the link goes alone). `npm run verify:fast`: 93 suites, 1,586 passed.
- Cloud dev (the human's go-ahead): `functions deploy link-preview` done (still 401 without a sign-in). Pixel dev build restarted from Metro 8081. Lou's phone needs the next test build (2.6.0) for this; until then his Clapper posts show the plain link.
- Device (Pixel, dev build, cloud dev): the human tried the Clapper link with the poster-phone reading and said "ok that works" (2026-12-15).

### 2026-12-15 · Fix: push-token registration loop (why every build felt slow) · DONE
Human: the TestFlight build is slow too ("takes a while to load the text in a group page"); is the database different from the one TestFlight uses?
- Not a schema difference: TestFlight build 10 (2.2.0, `5fad700`) uses cloud dev like the snappy 2.2.0 APK; the migrations since only add (practice totals, posters and link previews, Facebook columns); nothing 2.2.0 reads was renamed or removed. A mismatch would show errors or empty screens, not slowness.
- Found on cloud dev (read-only `pg_stat_statements`, since 2026-11-21): `register_push_token` called **1,222,110 times** (≈ 3.4 h of database time; next busiest app call ≈ 790). Sampled live: 371 calls in 23 s from one Android phone registered today, stopping when that app left the screen. App calls otherwise 1–110 ms on average.
- Cause: `PushRegistration` registered again on every `addPushTokenListener` event, and expo-notifications reports the device token to that listener every time the token is fetched (`PushTokenModule.kt`: `promise.resolve(token); onNewToken(token)`; iOS: `registerForRemoteNotifications` → `onDevicePushToken`). Register → fetch → event → register, about 10 a second while the app is open with notifications allowed, each with a call to Expo's token service and to Supabase. On every build since 5.4.
- Fix (`NotificationsRoot.tsx`): only a device token different from the last one reported counts as a renewal; the first report is this opening's own fetch. The test mock now behaves like the real module (a fetch reports the token to listeners, a moment later), which is why the tests never saw it.
Proof:
- New Push test "fetching the token is not a renewal: one registration per opening, no loop": **failed before the fix with 1,002 registrations in one simulated second**, passes after; "registers a renewed token" still passes. Notifications Jest 58/58. `npm run verify:fast`: 93 suites, 1,580 passed.
- On the Pixel (cloud dev, read-only counts against the phone's own usage log, `dumpsys usagestats`, AEDT = UTC+11): the dev build reloaded from Metro 8081 with the fix was on screen 20:31:31–20:33:00 and made **1** registration (and 1 more when it came back at 20:33:38). The 2.2.0 Preview APK on the same phone, opened 20:33:03–20:33:36, made **~740** in those 33 s, stopping the moment it left the screen. So the fix works on the phone, and the loop is in the shipped builds.
- TestFlight build 10 and the 2.2.0 APK keep looping whenever they're open until a new test build replaces them (the human's call: `eas build` needs their OK).
Device checklist (Pixel, dev build):
1. Use the dev build normally for a few minutes (Home, Lou's updates, a group): screens load quicker than before.
- Device (Pixel, dev build, cloud dev, 2026-12-16): the human checked the list (the app feels quick) and said "all works". DONE.

### 2026-12-15 · 6.1t Clapper videos inline in Lou's updates · DONE
Human: "for the Lou's updates group, i also want links from the platform: "ClapperApp", sample link: https://www.clapperapp.com/video/b4JopkxYn30zgQKm?m=co&fbclid=… --- i want these links to play natively through the app as well -- look at what you need to do in order to make it happen and do so!"
- What Clapper offers: no embedded player, but each video page names its file in `og:video` (a plain public .mp4 on `d-1.myclapper.com`, byte ranges, cached a year), its size (`og:video:width/height`, 375 × 666) and a poster on `v13.myclapper.com`. So the app plays the file itself in a bare HTML video player inside a WebView: no new native dependency, no rebuild. (expo-video would be the native-player alternative later; it needs a new build.)
- Migration `20261215090635_clapper_video_previews`: `link_previews.clapper_video_url` (https .mp4 on myclapper.com only, no `..`, ≤ 2048); the "both or neither" rule became `link_previews_inline_video`: a video that plays in the app has exactly one of Facebook id / Clapper file, with its shape. Local seed: Lou's Genesis 41 video.
- `link-preview`: `clapperapp.com/video/<id>` links (sharing extras ignored) read Clapper's own page for that id only until its video and poster tags are in; the file is kept only if it is an https .mp4 on myclapper.com (else a page card from the same page); shape from the tags (9:16 when missing); title without hashtags, U+FFFC marks and " - Clapper". `meta.ts` exposes `metaTags`.
- App: `InlineVideoCard` (the Facebook card's layout, shared), `FacebookCard` and new `ClapperCard` wrap it; `ClapperPlayer` (our page with `<video controls autoplay playsinline>`, started with sound, Clapper's poster, no referrer, private browsing, no messages, navigation locked like the YouTube player); `clapper.ts` checks the file and poster again before they go into the page. In posts and the poster's composer; a bad saved file is dropped and the link gets an ordinary card.
Proof:
- pgTAP `clapper_video_previews.test.sql` 14/14 (with the 11 Facebook tests still passing); `npm run test:db` 40 files, 1,602 tests PASS.
- Deno: link-preview 41 (3 link tests, 5 handler tests: extras dropped and only Clapper's page fetched, no shape → 9:16, bad files → page card from the same page with nothing else fetched, unreadable page, titles); `npm run test:functions` 230 passed. Live run on the human's link: 200 in 789 ms, title "Grow365 Bible study from Genesis 41", Clapper's poster, the .mp4, shape 0.563.
- Jest: `clapper.test.ts` (5: files, posters, player page, fallbacks, refusal) and 4 GroupDiscussion tests (plays inline from the file, Watch on Clapper stops it and opens the link, a foreign file is never played, composer). `npm run verify:fast`: 93 suites, 1,580 passed.
- Maestro `lou,smoke` (emulator, Metro 8082, after `db reset`): 4/4 passed in 8m 2s. Checked `artifacts/screens/groups-lou-clapper-light.png` and `-dark.png` (Lou's poster tall and centred on the blurred bands, title, "Clapper · Video", open button; dark theme right) and `groups-lou-clapper-playing-light.png` (the video playing inline: a later frame with Clapper's @DoctorLou mark).
- Cloud dev (the human's OK, 2026-12-15): `supabase db push --remote` applied `20261215090635_clapper_video_previews` (dry run first: only that migration; the column and `link_previews_inline_video` checked); `functions deploy link-preview` done (still 401 without a sign-in). Pixel reloaded from Metro 8081.
Device checklist (Pixel):
1. As a poster, write an update with the Clapper link (sharing extras and all): the composer shows the Clapper card with Lou's poster and title; post it.
2. One tap plays it right there, with sound; the video's own controls (pause, seek, full screen) work.
3. Play a YouTube or Facebook video, then the Clapper one: only one plays. Leave the screen: it stops.
4. "Watch on Clapper" opens it in Clapper (or the browser).
5. Light and dark; scrolling past a playing video feels smooth.
- Device (Pixel, dev build, cloud dev, 2026-12-16): the human checked the list (the Clapper video plays inline) and said "all works". DONE.

### 2026-12-15 · 6.1s Facebook videos and reels inline in Lou's updates · DONE
Human: "especially within updates by lou's group - can we make facebook reels/videos/clips also viewable inline?" with two sample links (a regular video and a reel; both are `/share/r/` links that redirect to `/reel/<id>`, both vertical 1080 × 1920).
- Migration `20261215074517_facebook_video_previews`: `link_previews.facebook_video_id` (digits) and `video_aspect` (0.25–4), both or neither, only on a video. Local seed: the human's first link as a reel preview (no picture).
- `link-preview`: Facebook video links (direct, share, fb.watch) followed hop by hop while on Facebook until they name a video; Facebook's embedded player page gives the shape (none: not embeddable → page card); title = the post's first line without "N views · N reactions |"; Facebook page cards drop the counts too.
- App: `FacebookCard` (poster or brand poster when Facebook's signed picture is missing or expired; reels centred on a blurred poster, at most half the screen high; "Facebook · Reel/Video"; "Watch on Facebook") and `FacebookPlayer` (Facebook's player page straight in a WebView: Facebook ignores autoplay, so a small script starts the video with sound once it's there, one tap; a viewport tag before load so it's laid out at the card's width on Android and iOS; private browsing; no messages; Facebook's own links open outside). Shown in posts and in the poster's composer.
Proof:
- pgTAP `facebook_video_previews.test.sql` 11/11 (failed before the migration); `npm run test:db` 39 files, 1588 tests PASS; coverage 26 tables, 140 functions, 3 buckets.
- Deno: link-preview 32 (6 new handler tests, 3 new link tests); `npm run test:functions` 221 passed. Live run of the handler on both of the human's links: each resolved to its video id, shape 0.5625, a clean title and a poster.
- Jest: `facebook.test.ts` (player address, numeric ids only, navigation, start and viewport scripts, sizes) and 5 GroupDiscussion tests (plays inline in Facebook's player, Watch on Facebook stops it and opens the link, wide video and own poster, not-embeddable page card, composer). `npm run verify:fast`: 92 suites, 1570 passed.
- Emulator: found and fixed that Facebook ignores `autoplay` (two taps) and that its page laid out at 980 px (tiny controls); checked in the page itself (WebView debugger) that the video plays unmuted at the card's width. The grey gear seen in scratch runs was the Expo dev client's tools button, not the player.
- Maestro `lou,smoke`: 4/4 passed in 6m 3s. Checked `artifacts/screens/groups-lou-facebook-light.png`, `-dark.png` and `groups-lou-facebook-playing-light.png`.
- Cloud dev (the human's OK, 2026-12-15): `supabase db push --remote` applied `20261215074517_facebook_video_previews` (dry run first: only that migration; both columns checked); `functions deploy link-preview` done (still 401 without a sign-in). The human's two sample links had no saved preview. One older link (`/share/r/1CXtv2AL7S/`) is saved as a page card from before the change: the human deleted that post themselves and asked to leave it. Pixel reloaded from Metro 8081.
- Speed (the human: posting a video link is slow, 2026-12-15): Facebook's preview took 1.2–1.5 s from here (redirect, then player page, then 512 KB of the reel page, one after another). Now the player page and the reel page are fetched side by side and the reel page is read only until its title and poster are in (about 4 KB): about 0.6 s, same titles and posters (live run on both links). New Deno test: the page stops being read once the tags are in; `npm run test:functions` 222 passed. Deployed to cloud dev with the human's OK (still 401 without a sign-in).
Device checklist (Pixel):
1. As a poster, write an update with `https://www.facebook.com/share/r/1CpdAsbuF9/`: the composer shows the reel card with its title; post it.
2. In Lou's updates the reel stands tall and centred with "Facebook · Reel"; one tap plays it right there, with sound; Facebook's controls (pause, sound, full screen) work.
3. Play a YouTube video, then the reel: only one plays. Leave the screen: it stops.
4. "Watch on Facebook" opens it in the Facebook app (or browser).
5. Light and dark; scrolling past a playing reel feels smooth.
- Device (Pixel, dev build, cloud dev, 2026-12-16): the human checked the list (the Facebook video and reel play inline) and said "all works". DONE.

### 2026-12-15 · 6.1r Seams between posts and entries · DONE
Human: a purely visual, minimal, modern way to tell successive posts apart in group feeds and the journal; expand and implement.
- `src/components/Seam.tsx`: a Warm Orange bead plus a hairline that fades right (CSS gradient, no new dependency). `daySeamLabel` in `src/lib/dates.ts`; `feedSeam` in `src/features/groups/lib/feedSeams.ts`.
- Group feeds (`GroupHome.tsx`): seams between threads (day label / line / bead alone for the same person that day); replies on a 2 pt rail with rounded elbows (`ThreadRail`, `ReplyElbow`); the reply's own left border removed (`PostItem.tsx`, avatar sizes exported).
- Journal (`JournalScreen.tsx`): same-day rows share an unbroken rule (square ends at joins, disc lead-in) and the day is written once; a seam between days.
Proof:
- Jest: feedSeams 4/4; dates (daySeamLabel incl. UTC+14, UTC-10, DST); journalLogic 21/21; GroupDiscussion 119/119; journal suites 49/49. `npm run verify:fast`: 91 suites, 1552 passed.
- Emulator (scratch data, then `db reset`): feed and journal screenshots checked in light and dark; fixed a doubled reply line, short elbows and visible rule joins.
- Maestro `discussion,journal,lou,smoke`: 7/7 flows passed in 22m 19s (Auth session, Groups discussion, Lou's updates, Health, Journal, Launch, I did it). New screenshots checked: `artifacts/screens/group-thread-rail-light|dark.png` (reply rail continuous after squaring its ends) and `journal-same-day-light|dark.png` (one rule, the day once).
- Emulator and test Metro (8082) stopped; the Pixel reloaded on the 8081 Metro.
Device checklist (Pixel):
1. A group with several posters: beads, lines and day labels between posts; your own run of posts shows only beads.
2. A post with replies: the rail runs from the avatar into each reply with a smooth elbow; light and dark.
3. Journal with two entries on one day: one continuous orange rule, the day number once; a bead and fading line before the previous day.
4. TalkBack: day labels read as headings; plain seams are silent.
Device result (2026-12-15): the human confirmed every check passes on the Pixel (also 6.1q's).

### 2026-12-15 · 6.1q "Did its today" on Lou's updates · DONE
Human: a modern statistic at the top of Lou's updates with today's total of everyone's "Did it"s, updated each time anyone completes one; expand the idea, implement everything.
- Migration `20261215041043_practice_day_totals`: `practice_reports.practiced_on` (the sayer's own day, set by a trigger, backfilled); `public.practice_day_totals` (day, total ≥ 0) kept by a trigger (insert +1, delete −1, never below 0), backfilled, RLS read-only for signed-in accounts, in the `supabase_realtime` publication; `practice_totals()` (the caller's last seven days ending on their today), allowlisted in `security.test.sql`. Types regenerated.
- App: `DidItsToday` card under Lou's updates' name (brand-blue panel): bolt + "Did its today" + "Live" while the Realtime link is up; the big number (rolls when it changes, a "+N" rises and fades, the bolt strikes and the Live dot pings once; Reduce Motion just changes it); "person/people put a study into practice today" or "Nobody yet today. Be the first."; seven bars (today's orange) with weekday letters; "N this week"; "You're one of them" or "Add yours" (opens today's study). Loading skeleton, offline and error with Try again; pull to refresh and returning to the app ask again. Only in Lou's updates. `weekdayOf` in `src/lib/dates.ts`. SPEC R16, §4 tables/RLS, §6 RPC; PLAN 6.1q.
Proof:
- pgTAP `practice_day_totals.test.sql`: failed before the migration; 26/26 after (UTC+14 and UTC-10 days, a sent-in day ignored, totals up/down, delete frees the day, account deletion, never below 0, seven days incl. a DST change, NOT_ALLOWED for another user, signed-in read and no writes, anon refused, Realtime publication, triggers server-only). `npm run test:db`: 38 files, 1577 passed; coverage 26 tables, 140 functions, 3 buckets.
- Jest: `practiceTotals.test.ts` (parsing, live changes, outside days, words), `dates.test.ts` (`weekdayOf`), GroupDiscussion +7 (number, week, chart label, Live and the channel; live moves with "+3", a UTC+14 day ignored, an earlier bar moves, junk ignored; Add yours opens today's study and leaving stops listening; one of them; offline + Try again; server error after a retry; nothing on an ordinary group). `npm run verify:fast`: 90 suites, 1541 passed.
- Maestro `--include-tags lou,smoke` (emulator, Metro 8082): 4/4 passed in 6m 21s. The new `scripts/did-it.js` says "Did it" as the moderator from the PC and the app's number moved live to the server's total. Screenshots checked: `groups-lou-did-its-light`, `groups-lou-did-its-dark` (1 today, Live, the bars, Add yours, 1 this week).
Device checklist (Pixel, after the cloud push):
1. Open Lou's updates: the "Did its today" card sits under the name, with "Live".
2. On another account or phone, say "Did it": the number rolls up within a second or two, a "+1" rises and the bolt strikes. Smooth, nothing janky; with Remove animations on it just changes.
3. Without today's "Did it": "Add yours" opens today's study. With it: "You're one of them".
4. Dark mode and the other themes look right; pull down refreshes it.

### 2026-12-15 · 6.1p Lou's updates: posters, links, YouTube and previews · DONE (the human's Pixel sign-off, 2026-12-15)
Human: only the accounts with nadun.c.97@gmail.com and lou@grow365.net post in Lou's updates; they can post links, YouTube links play in the app, other links get a neat, modern preview. Choices: addresses in the migration; YouTube inline with a switch to full screen; links tappable in every group.
- Migration `20261215031746_everyone_posters_and_links`: `private.everyone_poster_emails` (the two addresses); trigger `on_auth_user_poster` on auth.users (after insert/update of email or confirmation) adds a named account to `group_posters` once its address is confirmed and takes it off if it moves address; existing confirmed named accounts added. `public.link_previews` (RLS: every signed-in account reads; only the service role writes; https only; length checks).
- Edge Function `link-preview` (user JWT, posters only): public https only (no IP literals, local names, other ports, user:password@), redirects by hand (≤ 4, each checked), 6 s, 512 KB, HTML only; YouTube via oEmbed + thumbnail; 7-day cache; `{ preview }` or `{ preview: null }`. `config.toml` and `test:functions` list it.
- App (`src/features/links/`): links tappable in every group's posts and "Did it" notes (short form, underlined, in-app browser). In Lou's updates the first link also shows: YouTube → thumbnail + play, plays inline in YouTube's privacy-enhanced player (WebView from `https://<app id>` per YouTube's embed rules, ≥ 200 high, nothing over it), one at a time, stops off screen, full-screen button carries on from the same second (`/video/[id]`), "Watch on YouTube" if it can't play; web page → card (picture 1.91:1, site, title, 2-line description) from `link_previews`. Posters see "How the link will look" while writing. SPEC R16, §5 tables/RLS and §6 function; PLAN 6.1p.
Proof:
- pgTAP `everyone_posters_links.test.sql` failed before the migration, 26/26 after. `npm run test:db`: 37 files, 1551 passed; coverage 25 tables, 136 functions, 3 buckets. Types regenerated.
- Deno link-preview 23/23 (`links`, `meta`, `handler`); `npm run test:functions`: 212 passed.
- Jest: link finding, YouTube ids, player page/messages/navigation, route params; GroupDiscussion +9 (video plays, full screen at 37 s, can't-play fallback, one at a time, page card opens, no-preview link, poster's compose preview and its notes, ordinary groups, non-posters). `npm run verify:fast`: 89 suites, 1523 passed.
- Maestro `--include-tags lou,smoke`: 4/4 passed (6m 50s). Screenshots checked: `groups-lou-video-light`, `groups-lou-link-light`, `groups-lou-link-dark`, `groups-lou-video-playing-light` (the video playing in the update), `groups-lou-video-full` (full screen, title, Close, YouTube's controls; it carried on to the end). The local seed holds two previews for this flow.
Cloud dev (the human's OK, 2026-12-15): `supabase db push --remote` applied `20261215031746_everyone_posters_and_links` (dry run first: only that migration); `functions deploy link-preview` done. Checked: the function answers 401 without a sign-in; `group_posters` on cloud dev now holds 2 rows (count only). Pixel reloaded from Metro 8081.
Device checklist (Pixel, after the push and deploy):
1. Signed in as nadun.c.97@gmail.com: Lou's updates shows "Post an update…".
2. Write an update with a web link: "How the link will look" shows a card within a few seconds. Post it: the card is in the feed; tap opens the page in the app.
3. Post an update with a YouTube link: tap play, it plays in the update; tap the full-screen button, it carries on; Close comes back.
4. Start one video, then another: the first stops.
5. Signed in as anyone else: no "Post an update…"; links in other groups' posts open in the app.
Device result (Pixel 10 Pro, the human, 2026-12-15): all five checks pass.

### 2026-12-15 · Tips for Home's streak and "Did it" chips · DONE (the human's Pixel sign-off, 2026-12-15)
Human: "Add tooltips for the streak and did it (thunderbolt) icons on the home screen too. Make them relevant and short to the point".
- A tap on either chip shows a dark bubble under the pair, right-aligned, for 3 s (`CHIP_TIP_MS`), one at a time (a second tap replaces it); fades in and out (Reduce Motion: no movement anyway). Text = the chip's screen-reader label: "You’ve put 3 studies into practice."; "5-day streak. You’ve read today’s study.", "5-day streak. Read today’s study to keep it going.", "No streak yet. Read today’s study to start one." The chips sit in a `Pressable` hidden from screen readers (the chip already says it), testIDs `practice-chip-tap` / `streak-chip-tap`; the header is above the cards (`zIndex`) so the bubble can overlap them. SPEC R13 note updated.
Proof:
- Tests first (3 failed): StreakChip (tap shows the streak line, gone after 3 s; no streak line), PracticeCount (tap shows the count line; a streak tap replaces it, one tip). `npm run verify:fast`: 87 suites, 1480 passed (the a11y scan asked for the wrappers' testIDs).
- Maestro `practice.yaml` taps both chips. First runs failed at the tip: drawn outside the header, Android reported it as an empty box (uiautomator: bounds [344,456][992,420]), so Maestro and TalkBack couldn't see it. Fixed by drawing the tip as a layer over the Home screen, under the header (bounds [569,420][1172,474]). Then `--include-tags practice`: 1/1 passed (9m 6s); smoke 3/3 passed. Screenshots `home-chip-tip-practice-light`, `home-chip-tip-streak-light` checked: the bubble sits under the chips, on top of the card.

### 2026-12-15 · Bug: a replaced study's cover kept showing the old picture · DONE (the human's check, 2026-12-15)
Human: "when i try to replace a bible study by submitting another study for the same exact date using the google form. all the fields changed except for the cover image, investigate why".
Cause: `ingest-study` saved every cover of a date under the same name (`<date>.<ext>`), overwriting the file. `cover_path` and so the public URL the app loads never changed, so phones (expo-image's disk cache) and the Storage CDN (uploaded with a 1-hour cache) kept serving the old picture, while the title and other fields came fresh from the database.
Fix (`supabase/functions/ingest-study`, no Apps Script change): every cover is saved as `<name>-<8 hex>.<ext>`, fresh each time; an uploaded file goes to `incoming/<name>.<ext>` and `finalise_cover` moves it to its versioned name (the live cover stays until then); the study's previous cover file is removed after (a failure only logs `old_cover_not_removed`). SPEC §R11 and §6 updated.
Proof:
- Deno tests first (failed to compile against the old handler): ingest-study 62 passed, including: a new uploaded cover replaces the old under a new name and the old file goes; a pre-fix `<date>.jpg` cover is replaced and removed; the new cover is kept when removing the old file fails; a new link's og:image gets a new name and the old file goes; name helpers. `npm run test:functions`: 189 passed.
- Local stack, through the served function and real Storage (scratch script, signed like Apps Script): two uploaded covers for 2031-03-03 → upload path `incoming/2031-03-03.jpg` both times; `cover_path` `2031-03-03-233caed8.jpg` then `2031-03-03-03f6f93f.jpg`; bucket root holds only the new one; `incoming/` empty; new cover served 200 with the new bytes; old one 400. Test row and file removed.
Cloud dev (human's OK): `functions deploy ingest-study --yes` deployed; an unsigned POST is refused (401). Not yet: the human re-submits a cover for a date; the app shows the new one. A study replaced before the deploy keeps its stale picture on phones until its cover is replaced again (re-sync the row with a cover file, or a new link).

### 2026-12-15 · Greyed-out "Did it" says why when tapped · DONE (the human's Pixel sign-off, 2026-12-15)
Human: "when a user taps on "did it" while its greyed out (after the user has completed a "Did it" for the day) - all the rest of the now greyed out did its will show something like a tooltip saying something like : You've already practiced today".
- Home cards and the reader tile: greyed-out ("used") buttons stay pressable; a tap opens nothing and shows "You’ve already practiced today. Come back tomorrow." in the same 3 s bubble as the locked hint (reader: with a tick, testID `reader-did-it-practiced`; Home: `home-did-it-hint-<key>`). "Done today" stays unpressable. Screen readers keep the existing hint. SPEC R13 reader note updated.
Proof:
- Tests changed first (3 failed): HomeDidIt (greyed buttons not disabled, tap shows the bubble, Done today shows none, all-greyed case), StudyReaderScreen (tap shows `reader-did-it-practiced`, not the locked hint). `npm run verify:fast`: 87 suites, 1477 passed; Prettier clean.
- Maestro `practice.yaml`: taps tomorrow's greyed card and asserts the bubble and no sheet before `practice-home-used-light`. The flow failed twice at `reader-did-it-awake` before reaching it: the failure screenshot shows the last swipe carried the Practice heading to 7% from the top, above the band where Practice counts. The flow now scrolls back a little if the tile hasn't woken in 40 s. Rerun `--include-tags practice` → passed (9 min 33 s); screenshot practice-home-used-light checked (the bubble above tomorrow's greyed-out button).

### 2026-12-15 · "Did it" note is optional · DONE (the human's Pixel sign-off, 2026-12-15)
Human: "in the did it sheet, the text the user has to enter can be optional … make it clear to the user as well that this field is optional - have that modern effect where the text box says or includes the text (optional) but disappears when the box is in focus".
- Sheet: the box shows "Optional: a few words on how it went" until it's focused (gone the moment it's tapped, back on blur if still empty); screen readers hear "How did you put this into practice? (optional)". New `optional` prop on `TextField`. Description now "It’s saved to your journal. Add how you put “<title>” into practice, if you like." Blank or only spaces saves with no words.
- Server (migration `20261215013730_practice_note_optional`): `record_practice` saves a missing, empty or blank note as `''`; `practice_reports.note` allows `''` or real words; `group_posts_body_check` allows an empty body only on a practice post. Editing a post still needs words (adding words later is fine). `INVALID_INPUT` message now "Keep your note to 1,000 characters or fewer."
- No words shown: journal row shows the study title in its place; the journal page, group card, More sheet and reply screen show no empty quote; the push says just "Amy did it".
Proof:
- pgTAP `practice_note_optional` 15/15 (failed 13/15 before the migration). `practice.test.sql`'s "an empty note is refused" now checks the new rule (a blank note reaches the one-a-day check). `npm run test:db`: 36 files, 1525 passed; coverage 23 tables, 135 functions, 3 buckets. Types unchanged.
- `npm run test:functions`: 185 passed (new: no-words push is "Bob did it").
- `npm run verify:fast`: 87 suites, 1477 passed (new: placeholder hides on focus, saves with no words ×2, journal row/page with no words, group card/More sheet/reply with no words). Prettier clean.
- Maestro `--include-tags practice,smoke`: Auth session, Health, Launch passed; I did it failed once at `reader-did-it-awake` (reader bars didn't come back after scrolling to Practice; reader unchanged, passed earlier today); rerun `--include-tags practice` → passed (8 min 41 s). Screenshots checked: practice-sheet-light/dark ("Optional: a few words on how it went" in the box), practice-sheet-focused-light (box focused, text gone).
- Cloud dev (human's OK): `db push` (dry run listed only this migration; now up to date); `functions deploy notify-group-post` (human's OK). Pixel reloaded, no JS errors.
Pixel checklist: 1) Did it sheet shows the optional text in the box; tapping the box hides it at once. 2) Save with no words → journal row shows the study title. 3) (another day) share with no words to a group → card has no empty space; push reads "<name> did it".

### 2026-12-15 · "I did it" is called "Did it" on screen · DONE (the human's Pixel sign-off, 2026-12-15)
Human: "change the "I did it" to "Did it" appwide". Everything people see or hear now says "Did it": the reader's tile and Home's card buttons (and their screen-reader names), the journal chip, "Show only “Did it”s", its rows' and page's names, "Delete this “Did it”?" / "This “Did it” no longer exists.", "Delete your “Did it”?" in a group, the "“Did it” notifications" switches in Group info and Profile → Notifications, the one-a-day message, and the Android notification category "Group “Did it”" (renamed on the next launch). Code comments, docs and push texts ("Amy did it: …") unchanged. SPEC R13 notes the on-screen name.
Proof:
- Tests changed first: 27 failed before the app change, all pass after. `npm run verify:fast`: 87 suites, 1472 passed; Prettier clean.
- Maestro (emulator, local Metro on 8082) `--include-tags practice,smoke` → 4/4 passed in 13 min 49 s. Screenshots checked: practice-bar-asleep-light ("Did it" tile with the padlock), practice-home-card-awake-dark ("Did it" button), journal-did-it-list-light ("Did it" chip).
Not yet: the Pixel (not connected; no database change, so a reload of Grow365 Dev shows it), commit.
Pixel checklist: reload Grow365 Dev → Home's cards, the reader's bar, the journal chip and Profile → Notifications say "Did it".

### 2026-12-15 · Test build 2.2.0 (versionCode 7): TestFlight build 10 and APK · DONE
Human: "make the new app version, but do the testflight build first, then do the apk as well, focus on finishing the testflight version as soon as possible". Recipe and log: `docs/TEST_BUILDS.md`.
Changed: `app.config.ts` version `2.2.0`, `android.versionCode` 7 (commit `5fad700`). Code is everything up to 6.1o (`b890746`). Cloud dev needed nothing: every migration is pushed (6.1o today), and the functions changed since 1.6.0 (`notify-group-post`, `ingest-study`) were deployed with 6.1f and 6.1g.
Proof:
- iOS: `eas build --platform ios --profile testflight` → build `e9ec3e88` FINISHED, version 2.2.0, build number 10, credentials from EAS (team CFW7LM4TK2). `eas submit --profile testflight --id e9ec3e88…` (without `APP_VARIANT`, as before) → submission `1a177fd5`, uploaded to ASC app 6845868042. The human answered export compliance; TestFlight is ready for testers.
- APK: `APP_VARIANT=preview` prebuild, `gradlew assembleRelease` with `.env.cloud` and `NODE_ENV=production` → BUILD SUCCESSFUL in 19m 51s (`artifacts/logs/apk-preview-2.2.0.log`). `aapt`: `net.grow365.app.preview`, versionName 2.2.0, versionCode 7, "Grow365 Preview", ABIs arm64-v8a, armeabi-v7a, x86_64. `apksigner`: SHA-1 5e:8f:16:06:…:f6:25 (the expected key). Bundle: cloud dev URL present, no `10.0.2.2` or `:54321`. Installed on the emulator: version 2.2.0, opens on Welcome with Apple, Google, Facebook, Create account and Sign in (screenshot checked). Copied to `artifacts/apk/Grow365-Preview-2.2.0.apk` (104 MB). `android/` regenerated for the dev variant; emulator stopped.
Not verified: the TestFlight build on an iPhone (no iPhone here).
Next (human): share the APK with Android testers (installs over 2.0.0 and keeps their sign-in); iPhone testers update in TestFlight.

### 2026-12-15 · Task 6.1o "I did it" in the journal · DONE
Update (2026-12-15): the human checked it on the Pixel ("works well, tick and commit and push to github"). Ticked in PLAN, committed and pushed to GitHub at their request.
Asked for by the human (2026-12-15): no group chosen to start with in the "I did it" sheet; every "I did it" saved to Journal → Entries, shared or not, styled differently from notes; "feel free to imagine and expand". Decisions in PLAN 6.1o.
Changed:
- Migration `20261214215613_journal_practice.sql`: `journal_feed` (private body + public wrapper) lists the caller's notes and "I did it"s together, newest first, with a kind filter, one item by id, one cursor, and for an "I did it" the groups it's showing in. No new table: `practice_reports` stays the one record.
- Sheet (`DidItSheet`): no group chosen to start with, "Share with your groups — Optional", "Save to journal" / "Save and share with N groups", success view "Saved to your journal" / "Saved and shared with N groups" plus "See it in your journal".
- Journal tab (`JournalScreen`): reads `journal_feed`; chips All / Notes / I did it (the last list stays up while switching); an "I did it" row has a bolt in an orange disc on the margin rule and a card ("Put into practice", the words, the study, "Shared with …" or "Just for you"); empty states per filter; empty journal copy mentions "I did it"s.
- New page `journal/practice/[id]` (`JournalPracticeScreen`): the bolt pill, the day, "You put it into practice", the study card ("Today’s study" etc.; opens it), the words, "Shared with" chips (open the group) or "Just for you", the person's total, Delete with confirmation (`delete_practice`). Loading, not found, error and offline states.
- `useDeletePractice`; saving, deleting and group post edits/deletes refresh the journal.
- SPEC R7, R13, §4 allowlist, §6 `journal_feed`; PLAN 6.1o.
Proof so far:
- pgTAP `journal_practice.test.sql` 26/26; `npm run test:db` 35 files, 1510 passed; coverage: 23 tables, 135 functions, 3 buckets. `npm run gen:types` done.
- Jest: DidItSheet 13, journal 46 (new: feed parsing, wording, Entries rows, filters, empty filter, the page, links, Delete, not found, offline). `npm run verify:fast`: 87 suites, 1472 passed. Prettier clean. The Jest tests were written alongside the code, not before it; the two they caught (filter chips vanishing while switching, the date shown twice on the page) were fixed.
- Supabase advisors (local, security): nothing new (only the known server-only tables without policies and the test helpers).
- Maestro, emulator, local Metro on 8082: `--include-tags practice,journal,smoke` → 5/5 passed in 15 min 37 s (Auth session, Health, Journal, Launch, I did it).
- Screenshots checked: practice-sheet-chosen-light (no group was chosen until tapped; "Save and share with 1 group"), practice-done-light ("Saved and shared with 1 group", "See it in your journal"), journal-did-it-page-light/dark (bolt pill, day, "You put it into practice", "Today’s study" card, the words with the orange rule, "Shared with" chip, the total, Delete), journal-did-it-list-light/dark (chips, the bolt disc on the margin rule, the card with "Put into practice" and "Shared with Practice Partners").
- Cloud dev: the human said yes (2026-12-15). Dry run listed only `20261214215613_journal_practice.sql`; pushed; a second dry run says up to date. Pixel reloaded from the 8081 Metro; app in front, no JS errors.
Not yet: the Pixel check, tick and commit.
Pixel checklist:
1. Use "I did it" on a study (once its Practice section has had 20 seconds; one a day, so on an account that hasn't done today's): no group is chosen at first; tap one, the button says "Save and share with 1 group". Or tap none: "Save to journal".
2. After saving, tap "See it in your journal": its page shows the day, the study (tap opens it), your words and the group (tap opens it).
3. Journal → Entries: it's listed with your notes, with the orange bolt on the margin line and its card; the chips All / Notes / I did it filter the list.
4. Optional: delete it from its page; it goes from the journal, from the group's Discussion and from the count on Home.

### 2026-12-15 · Tasks 6.1g–6.1n · DONE (the human's device sign-off)
The human checked the Pixel after the last reload (2026-12-15) and wrote "works well, tick and commit everything". That closes the open device checks of 6.1g (specials), 6.1h (one a day, the bolt, Home buttons), 6.1i (unread counts), 6.1j (Save), 6.1k (Done today), 6.1l (Lou's updates), 6.1m (studies repeat yearly) and 6.1n (the padlock). All their migrations are on cloud dev.
Ticked in PLAN; committed locally as one commit (the tasks share files, so they can't be split cleanly); not pushed.
Still open, not blocking: the full Maestro suite after 6.1m (deferred by the human until they ask; every flow passed in the 6.1j–6.1l full run, and the 12 flows 6.1m touches passed after it); who may post in Lou's updates (the human will say).

### 2026-12-15 · Task 6.1n "I did it" unlocks with a padlock · AWAITING DEVICE CHECK
Asked for by the human (2026-12-15): a padlock while "I did it" is locked, bursting into the bolt when it unlocks, "like a power up in a video game - but don't make it too video game like". Decisions in PLAN 6.1n (kept the bolt; it's the mark everywhere).
Changed:
- `PracticeMark`: new `locked` (padlock: `lock.fill` / Material `lock`) and `active` props. On unlocking, the padlock swells and bursts away (220 ms), the bolt strikes in 120 ms later (320 ms) and six short sparks in the mark's colour fly out and fade (420 ms); UI thread, transform and opacity only. If it unlocks while its screen is out of sight, the padlock waits and bursts when the screen is back. Reduce Motion: a 150 ms cross-fade, no sparks. No new haptic (the reader's light one on waking stays).
- `CardDidItButton` (Home): padlock while asleep, in the muted colour (was the dim orange bolt); bursts when Home is in focus (`useIsFocused`). Reader's `DidItButton`: padlock while asleep or counting. The greyed "used" state keeps its bolt. Screen-reader hint: "Unlocks after 20 seconds in … Practice section" (was "Wakes up …").
- SPEC R13 and §7; PLAN 6.1n.
Proof:
- Jest: `PracticeMark.test.tsx` +6 (padlock while locked; burst with sparks on unlock; waits out of sight then bursts; never-locked shows the bolt with no sparks; "used" keeps the bolt; Reduce Motion no sparks), written first: 6 failed before the change. HomeDidIt (three padlocks while locked; two once today's was read before Home opened) and StudyReaderScreen (padlock while asleep; after waking no padlock and the sparks) extended. `npm run verify:fast`: typecheck and lint clean, 87 suites, 1457 passed. Prettier clean.
- Maestro, emulator, local Metro on 8082: `--include-tags practice,smoke` → 4/4 passed in 11 min 47 s (Auth session, Health, Launch, I did it).
- Screenshots checked: practice-home-card-asleep-light (padlock on today's and tomorrow's buttons), practice-bar-asleep-dark (padlock on the reader tile), practice-bar-awake-light (bolt on orange), practice-home-card-awake-dark (bolt on orange; tomorrow still a padlock). The burst itself is motion: screenshots show end states only.
Not yet: Pixel check (the Pixel wasn't connected to reload), tick and commit.
Pixel checklist (reload Grow365 Dev first; no database change):
1. Home: every "I did it" shows a padlock until its study has had 20 seconds in Practice.
2. Open today's study and stay on Practice: after 20 seconds the reader's tile turns orange and the padlock bursts into the bolt with a few sparks (and one light buzz). Smooth, quick, not over the top?
3. Go back to Home: today's button bursts the same way once Home is showing; tomorrow's still has its padlock.
4. With Reduce Motion (Settings → Accessibility → Remove animations) the padlock just fades into the bolt.

### 2026-12-15 · Task 6.1m Studies repeat every year · AWAITING DEVICE CHECK
Asked for by the human (2026-12-15); plan approved the same day. Decisions in PLAN 6.1m and SPEC R1a: the study for a day is the one sent for that date, else the latest earlier year's for the same day and month; specials repeat yearly too (human's choice); 29 February shows only a 29 February study (**the human will add one through the Form and asked to be reminded**); a read counts per year.
Changed:
- Migration `20261214201155_yearly_studies.sql` (local only): `studies.month_day` (generated) + index `studies_daily_month_day`; server-only helpers `study_on`, `study_days`, `study_date_for`, `study_open` (replaces `study_in_window`, dropped); `study_views.read_on` (backfilled with each study's own date; primary key now `user_id, study_id, read_on`); `can_access_study`, `home_studies`, `home_specials`, `get_study`, `my_library`, `list_journal_entries`, `practice_post_studies`, `group_today`, `streak` and `record_study_view` use the repeating dates. No RPC signature changed; the app needed no logic change (it shows the dates the server sends). Types regenerated.
- Tests: new `supabase/tests/yearly_studies.test.sql` (69: exact date, repeats, replaced by a later year, never before its own date, unpublished, new year, leap years, UTC+14, UTC−10, Sydney summer time, Home, access, reader date, specials, reads per year, streak, group today, My Studies, journal, "I did it", helpers server-only). Written first: all failed before the migration. Older files updated for the new column (`read_on` in direct inserts: groups, helpers, specials, streak; `columns_are` in studies and study_views); specials.test's `study_in_window` check moved to `study_open` with the same 7 cases, and its "nothing ahead → no rows" case now expects Christmas 2027 (with yearly repeats there's always a next one, by design).
- SPEC: new R1a; R4 (days with a study, read for that day), R14 (specials repeat), the `studies` and `study_views` rows. PLAN: task 6.1m.
Proof:
- `npm run test:db`: 34 files, 1484 passed; every object named in a pgTAP test (23 tables, 133 functions, 3 buckets).
- `npm run verify:fast`: typecheck and lint clean, 87 suites, 1451 passed.
- Supabase advisors (local): nothing new (only the known "RLS on, no policy" notes for server-only tables and the test helpers' search_path).
- Maestro, emulator, local Metro on 8082: the human chose a tagged run to save time (the full suite later, when they say): `--include-tags home,reader,practice,specials,streak,journal,library,discussion,unread,smoke` → **12/12 passed** in 30 min 28 s (Auth session, Groups discussion, Groups unread counts, Health, Home, Journal, Launch, Saved studies and My Studies, I did it, Reader, Specials, Streak). A full run had started and passed Auth session before it was stopped at the human's request.
- Screenshots checked: home-today-light (today's card and date), home-summary-sheet-dark ("Today, Monday 14 December"), specials-card-light ("Open until Monday 4 January"), library-light ("Saved", Tuesday 15 December), streak-after-dark (streak 1 after reading). Each test account has its own time zone, so Alice's today is the 14th and the streak account's the 15th (R1, unchanged).
Cloud dev (human's OK, 2026-12-15: "everything else you can do - go ahead"): dry run listed only `20261214201155_yearly_studies.sql`; pushed with `--yes`; a second dry run says "up to date". This migration must never be edited now. Grow365 Dev relaunched on the Pixel from the cloud Metro (8081); no JavaScript errors in the log (the phone was on its screensaver, so not yet seen).
29 February: the human added a study through the Form; a read-only query on cloud dev shows it: dated 2028-02-29, published, daily (`month_day` 229). It shows on 29 February 2028 and in later leap years.
Not yet: full Maestro suite (deferred by the human until they ask), Pixel check, tick and commit.
Pixel checklist (after the cloud push and reload):
1. Home shows yesterday's, today's and tomorrow's studies with this year's dates, as before.
2. Open today's study and read it: the streak goes up as before.
3. My Studies and the journal still show your saved studies and entries with their dates.

### 2026-12-15 · Tasks 6.1j "Save", 6.1k "Done today", 6.1l "Lou's updates" · AWAITING DEVICE CHECK
Update (2026-12-15, human's OK): both migrations pushed to cloud dev (dry run listed exactly the two; a second dry run says "up to date"). Grow365 Dev reloaded on the Pixel from the cloud Metro (8081); the app came to the front with no JavaScript errors in the log.
Asked for by the human (2026-12-14); decisions in PLAN 6.1j–6.1l and SPEC R13, R16.
- 6.1j: "Bookmark" → Save / Saved everywhere people see it (reader tile, dialogs, errors, My Studies, delete account).
- 6.1k: migration `20261214101509_practice_today_study.sql` (local only): `practice_status` adds `today_study_id`. That study's card and reader tile say "Done today" with a tick; every other card keeps "I did it", greyed out and disabled.
- 6.1l: migration `20261214102108_everyone_group.sql` (local only): `groups.everyone`, "Lou's updates" (id …a000, no owner), every account joined (backfill + sign-up), `group_posters` (empty; **the human names the posters later**), read-only trigger, CANT_LEAVE, hidden member list, no 200 cap. App: first in My groups with a brand-blue outline, read-only page, trimmed Group info (Mute, Report group, can't-leave note), never offered in the "I did it" sheet. Local seed makes Bob a poster for `groups-lou.yaml`.
- Found by the emulator run and fixed:
  - Reopening a group within 30 seconds didn't show posts that arrived meanwhile (feed reused from cache). The Groups list's live listener now marks that group's posts out of date (`api/unread.ts`). New test in GroupDiscussion.test, failed before the fix.
  - Follow-up (2026-12-15, the human asked): that listener only runs while the Groups list is on screen, so a post that came while the app was on another tab or in the background still left the old copy. Now a tab with unread posts always fetches again when opened (`useGroupFeed`'s `hasUnread`, from the counts that pushes and coming back to the app refresh). Second test in GroupDiscussion.test (push refreshes the counts, reopen within 30 s), failed before, passes after.
  - "Everyone's in this group" ran past the tile's edge; it now wraps (`GroupTile` `factText: flexShrink 1`). Test extended in GroupsScreens.test, failed with the style removed.
  - Flow fixes (not app bugs): practice.yaml answers Home's one-time reminder offer ("Not now") and taps the carousel dots instead of swiping (a fast swipe flew past tomorrow to the Christmas special); groups-create/groups-join count Lou's updates as the first tile.
Proof:
- `npm run test:db`: 33 files, 1415 passed; every object named in a pgTAP test (23 tables, 130 functions, 3 buckets). New `everyone_group.test.sql` 50/50.
- `npm run verify:fast`: 87 suites, 1451 passed (after the follow-up above); typecheck, lint and Prettier clean.
- Maestro, emulator, local Metro on 8082: full run 28/30 passed (failures: Groups unread counts, I did it, both above); after the fixes Groups unread counts, I did it and Lou's updates all passed. So all 30 flows have passed.
- Screenshots checked: groups-lou-tile light/dark (outline, wrapped fact), groups-lou-page light/dark (read only, Bob's update, no Reply), groups-lou-info-light, practice-home-chip light/dark ("Done today" with tick), practice-home-used-light (tomorrow greyed), practice-bar-done light/dark (reader "Done today", "Save").
Not yet: cloud dev push of both migrations (ask), Pixel check (checklist below), tick and commit.
Pixel checklist (after the cloud push and reload):
1. Groups: Lou's updates is first, outlined, and its page has no write box, tabs or Reply; Group info has Mute and Report group, no Leave.
2. Share an "I did it" on today's study: that card and its reader tile say "Done today" with a tick; yesterday's and tomorrow's cards show "I did it" greyed out and do nothing when tapped.
3. The reader's middle tile says "Save" / "Saved"; My Studies says "Saved".

### 2026-12-14 · Task 6.1i Unread counts on groups · IN PROGRESS (built and tested locally; Maestro, cloud and device steps open)
Asked for by the human (2026-12-14); plan approved the same day ("yes go ahead, add it to the groups tab too"). Decisions are in PLAN 6.1i and SPEC R15.
Changed:
- Migration `20261214091049_group_unread_counts.sql` (local only): `group_reads` (server only; per member, group and tab; cascades with the membership), `private.group_tab`, `private.unread_in_tab` (server-only helper), `group_unread_counts()` and `mark_group_read(p_group_id, p_tab)` with `assert_caller`, and a backfill giving every existing member all three tabs read. Checked the backfill by applying the migration to the running local database before a reset: 6 memberships, 18 marks, none missing. Allowlist + 2, types regenerated.
- Theme: `badge`/`onBadge` (#D32F2F, white 5.0:1) and `badgeMuted`/`onBadgeMuted` (#5F6B7A, white 5.4:1) in every theme, with contrast rules in `themes.test.ts`.
- App: `src/features/groups/api/unread.ts` (counts per group and tab, optimistic marking, Realtime refresh, refresh on app foreground and group pushes, only while signed in); `UnreadBadge`; tiles in My groups show the total on the top-right corner (grey when muted, "99+", "N unread" for screen readers), the lock moved to the top left; the group's tabs show their own counts; the group home marks the tab on screen read once loaded, on each refresh and on leaving; the Groups tab in the bottom bar shows the total of groups that aren't muted (NativeTabs badge), fed by `GroupsUnreadWatcher` through a small store so the tab bar's layout holds no query.
- `.maestro/groups-unread.yaml` (tags groups, unread, backend) and `scripts/group-post.js` takes an optional KIND.
- Test harness: `Push.test.tsx` sends TanStack Query's updates on a microtask. Found while building this: renderRouter switches fake timers on and each test installs a new clock, so a Query update queued as a sign-out test ended (the cache is cleared at sign-out) sat on the old clock and the next test's app never rendered at all (proved: an empty tree, no root layout, until the scheduler changed; 9/9 twice after). Making it the default for every file broke 84 tests in three files that watch loading states, so it stays in this file with a comment. No assertion changed. The 6.1h "wait for Profile" lines stay (they match what a person does).
Proof so far:
- pgTAP: new `group_unread.test.sql` (44; written first and failing before the migration); `npm run test:db` 32 files, 1362 tests passed; `check:db-coverage` every object named (22 tables, 126 functions).
- Jest: `unread.test.ts` (10), GroupsScreens "unread counts" (8: tile count, grey when muted, 99+, lock moved, live refresh, pull to refresh, the tab total without muted groups, quiet on failure), GroupDiscussion "unread counts in a group" (6: tab counts and marking on open, on switching, on leaving, on new posts, not while offline, grey when muted). Written after the code, so each group was checked to fail with the feature switched off (5 of 8 and 4 of 6 failed; the rest don't depend on that part). `npm run verify:fast`: typecheck and lint clean, 87 suites, 1437 tests passed.
Cloud dev (human's OK, 2026-12-14): `db push --remote --dry-run` listed only `20261214091049_group_unread_counts.sql`, then pushed with `--yes`; `migration list --remote` matches. This migration must never be edited now. Signed-out calls to `group_unread_counts` and `mark_group_read` are refused (401, 42501). Grow365 Dev reloaded on the Pixel from the cloud Metro (the phone was locked, so not yet seen).
Fix (human's report, 2026-12-14: at zero the Groups tab still showed a red "0"): expo-router only honours the badge's `hidden` when it has no text, so the badge is now left out at zero. New Jest test reads the value the native tab bar gets (it failed with "0" before the fix); the tab total test also checks "3" reaches it; the pull-to-refresh test checks a tile has no badge and no "unread" in its label at zero (tiles already rendered nothing). `npm run verify:fast`: 87 suites, 1438 tests passed.
Not yet: the Maestro flow, smoke and full suite (the tab bar changed), light and dark screenshots, the Pixel check.

### 2026-12-14 · Task 6.1h "I did it": one a day, the thunder icon and Home buttons · IN PROGRESS (built and unit-tested; Maestro, cloud and device steps open)
Asked for by the human (2026-12-14); plan approved the same day with their decisions: one per person per local day, enforced on the server; deleting that day's share frees the day; the 20 seconds in Practice add up and are kept on this phone only; existing counts stay.
Changed:
- Migration `20261214081749_practice_one_a_day.sql`: `record_practice` refuses a second share on the person's local day (`I_DID_IT_TODAY`, profile time zone via `private.local_date`); new `private.practice_done_today` (server-only helper) and RPC `practice_status() → (practice_count, done_today)`. The 10-an-hour limit stays (deleting frees the day, so it still stops delete-and-share-again from flooding pushes; noted in PLAN). Types regenerated.
- SPEC R13, §6 (RPC and error code), §7 (reader tile), §10 (four new matrix rows). PLAN task 6.1h added.
- App: `practice_status` replaces `practice_count` in the app (`usePracticeStatus`, `usePracticeCount`), keyed by the phone's local day; a share sets "done today" at once. `I_DID_IT_TODAY` message.
- The 20 seconds: `src/features/practice/lib/practiceReads.ts` (per account, AsyncStorage, the 100 most recent studies) and `hooks/usePracticeReads.ts` (counts each second while Practice is on screen, the reader in front and the app in the foreground).
- The bolt replaces head, heart and hands everywhere (`PracticeMark`: one symbol, strikes when it wakes). Filled on both phones: SF Symbols `bolt.fill` on iOS; on Android, Material Symbols' font only has the outlined bolt, so it's drawn from `assets/images/icons/bolt-fill.svg` (Material's filled bolt, Apache 2.0) through expo-image with the caller's colour (human's request, 2026-12-14; `PracticeMark.test.tsx` 2 tests; seen filled on the Pixel).
- Home chip: bursts when the count goes up (bolt strike, bounce, eight sparks, about 500 ms, one success haptic, an announcement; an orange flash only with Reduce Motion), using the streak's growth logic and its own seen store.
- Reader tile: asleep → counting (thin orange fill, "Stay with Practice a little longer…") → awake at 20 s (bars come back, one light haptic) → "Done today" (disabled).
- Home cards: `CardDidItButton` left of Read more on Yesterday, Today, Tomorrow and each open special (not the empty card): asleep (a tap shows how to wake it), awake (opens the same sheet, so sharing to groups works from Home), "Done today" (disabled) on every card once today's is done.
- Maestro `practice.yaml` reworked: Home card asleep, reader counting then awake, sharing from the Home card, the burst and "Done today" on Home and in the reader.
- `Push.test.tsx`: the three sign-out tests now wait for Profile to show before tapping Sign out (Profile now loads one more query, and tapping during its loading let the sign-out run on into the next test). No assertion changed.
Proof so far:
- pgTAP: `practice.test.sql` 84 (was 66; written first and failing for I_DID_IT_TODAY before the migration), `security.test.sql` allowlist + `practice_status`; `npm run test:db` 31 files, 1318 tests passed; `check:db-coverage` every object named (120 functions).
- `npm run verify:fast`: typecheck and lint clean, 85 suites, 1401 tests passed. Jest: new `practiceReads.test.ts` (6), `HomeDidIt.test.tsx` (5), burst tests in `PracticeCount.test.tsx` (4), reader "I did it" tests rewritten for 20 s and Done today (9), error messages.
Cloud dev (human's OK, 2026-12-14): `db push --remote --dry-run` listed only `20261214081749_practice_one_a_day.sql`, then pushed with `--yes`; `migration list --remote` matches (29 of 29). This migration must never be edited now. A signed-out call to `practice_status` is refused (401, 42501). No function changed, so nothing to deploy. Older app builds (Preview 2.0.0) keep working; a second share in a day shows their generic "We couldn't share it".
Not yet: Maestro (`practice` flow + smoke, and the full suite since Home changed), light and dark screenshots, the Pixel check.

### 2026-12-14 · Task 6.1g Special studies · AWAITING DEVICE CHECK (reader label and a daily study with Special "No"; full Maestro suite not rerun)
What changed
- Plan: PLAN 6.1g with the human's decisions (quiet card when none is open, streak daily only, ±14 days set on the server, a card for each overlapping special). The Form question is optional, not required: Google Forms can't preselect "No", and blank means "No".
- Database (`20261213223221_special_studies.sql`, not yet on cloud dev): `studies.special_label`; one daily study per date and one special per date and label (partial uniques, replacing `studies_study_date_key`); `app_config.special_window_days` = 14 (held to 0–60); `private.study_in_window` used by `can_access_study` and `my_library.accessible`; specials left out of `home_studies`, the streak and `group_today`; new `home_specials()` (open ones, nearest first, plus the next one); `special_label` added to `get_study`, `my_library` and `practice_post_studies`. SPEC: R14, §4, §6, §10.1a matrix.
- Ingest: Apps Script sends the "Special" column; `ingest-study` stores the label ("No", "None" or blank = daily), finds a study by date and label, and names special covers `<date>-<label>.<ext>`. It now inserts or updates by id: the old `upsert … onConflict study_date` can't work without the dropped constraint, so **the migration and this function must reach cloud dev together**. `apps-script/README.md`: the Form question and how to post a Christmas special beside the daily study.
- App: Home shows a card per open special after Tomorrow (cream badge with the label, "Special" for Other; "Open until <date>"), or one quiet card ("No special study right now", "Next: Easter, from <date>"). The dots follow. The reader's header names the special; Library, the "I did it" sheet and Discussion's "I did it" card say "Christmas special" or "the Christmas special" instead of a day. Removing the bookmark of an open special doesn't warn as if it had left Home. Seed: a Christmas special 7 days ahead and an Easter one 60 days ahead.
- Tests: the Push sign-out tests now wait for Welcome before ending. Each had been ending mid sign-out, and with Home's extra query the leftover work broke the next test. They check more than before; the app was fine.

Commands
- `npm run test:db`: PASS, 31 files, 1300 tests (specials.test.sql: 55, covering UTC, UTC+14, UTC−10, Sydney summer time, unpublished, anon, someone else, paywall on). `check:db-coverage`: every object named.
- `npm run test:functions`: 184 passed (ingest-study 58, 9 new).
- `npm run verify:fast`: typecheck and lint clean, 83 suites, 1380 tests passed.
- Maestro `--include-tags specials`: 1/1 passed (twice; the second run was after the badge change).
- Full Maestro suite, first try (10:53): stopped by the PC running out of memory. Claude Code closed the emulator, the cloud Metro and the run at about 11:25. The first 8 flows passed (Auth session through Groups invites); the other 20 failed in under 2 s each with no device. To run again when the human says.
- Human (14:00): skip the full suite for now. Pixel: dev build reloaded from the cloud Metro (production mode); Preview APK 1.8.0 built, checked and installed (docs/TEST_BUILDS.md).
- Cloud dev (human's OK, 2026-12-14 ~16:00): `db push --remote --dry-run` listed only `20261213223221_special_studies.sql`, then pushed with `--yes`; `migration list --remote` matches (28 of 28). This migration must never be edited now. On the Pixel, Preview 1.8.0 shows the fourth card, "Special studies, 4 of 4", as the quiet empty card (cloud dev has no specials yet).
- Cloud dev (human's OK): `functions deploy ingest-study --yes` deployed to Grow365-data right after the migration (the old copy's `onConflict: 'study_date'` no longer matched). An unsigned POST is refused (401). A signed sync from the Form is the human's check below.
- Human (Pixel, Preview 1.8.0): Form question added and new Code.gs pasted; the Christmas special synced and shows on Home. **Bug:** its Read more said "This study isn't on Home any more." The summary sheet (`StudySummarySheet`) looked only among the three days. Fixed: it also looks among the open specials (eyebrow "Christmas special, open until <date>"), waits for both lists before saying a study is gone, and Try again reloads both. Tests first (2 new in `HomeScreen.test.tsx`, failing before the fix); `verify:fast` 83 suites, 1382 tests passed. The Maestro specials flow tapped the card, never Read more, which is why it missed this.
- Preview 1.8.0 still has this bug (the APK holds its own JS). The dev build gets the fix from Metro.
- Pixel, dev build reloaded from Metro: the Christmas card's Read more opens the sheet with "Christmas special, open until Friday 8 January", the title, reference, summary, Open study and Close (screenshot checked, dark theme).
- Preview 2.0.0 (versionCode 6) built with the fix: checks passed (net.grow365.app.preview, 2.0.0/6, upload-key SHA-1, cloud URL, no `10.0.2.2` or `:54321`), installed on the Pixel (`Success`, versionName 2.0.0). android/ restored to dev. A `verify:fast` run during the APK build had 26 timeouts (5 s) in `Notifications.test.tsx` from the busy PC. Rerun after the build: `verify:fast` 83 suites, 1382 tests passed, typecheck and lint clean.
- Human (Pixel, Preview 2.0.0): "read more works now".
- Human: commit and push now, without the Maestro flows. Committed and pushed at the human's request. Not ticked in PLAN: the full Maestro suite has not been rerun since the out-of-memory stop (8 of 28 passed then), and two device checks are still open: the reader shows "Christmas special" above the title, and a daily study sent with Special "No" syncs with the daily cards unchanged.

Screenshots checked (light and dark)
- `artifacts/screens/specials-card-{light,dark}.png`: the Christmas card after Tomorrow, cream badge, "Open until Sunday 3 January", the 4th dot selected. The first run's brand-blue badge vanished on the blue no-cover panel, so it was changed to cream with navy text.
- `artifacts/screens/specials-empty-{light,dark}.png`: the quiet card with "Next: Easter, from Tuesday 29 December".
- `artifacts/screens/specials-reader-light.png`: "Christmas special" above the title in the reader header.

Still to do (step 6, needs the human)
1. OK to push the migration to cloud dev and deploy `ingest-study` together (the old function breaks once the migration is in).
2. In the dev Form: add the dropdown question **Special** (No, Christmas, Easter, Other), optional; paste the new `apps-script/Code.gs`.
3. Pixel check: submit a Christmas special dated within 14 days, then check its card on Home, the reader header, the bookmark, and "I did it" in a group.

Not verified: iOS (no Apple account yet); the Form and Apps Script against the real Sheet.

### 2026-12-14 · App feels slow on the Pixel (investigation, data reuse fix) · DONE (feel check on the Pixel open)
Human: "the app is slow, check for any issues?"
Found (Pixel 10 Pro, dev build `net.grow365.app.dev` on the cloud Metro):
- Drawing is healthy: `dumpsys gfxinfo` → 17,447 frames, 1.76% janky, 50th/90th/99th percentile 7/10/38 ms. The slowness is on the JavaScript side, not the screen.
- Debug JavaScript costs a lot: with the reader open the app used 856 MB (PSS; native heap 442 MB, one WebView). Reloaded with production-mode JavaScript (`npm run start:cloud -- --port 8081 --no-dev --minify`) it used 391 MB on Home (native heap 205 MB, no WebView); not yet compared by feel.
- The study page itself is heavy: Adobe's page loads editor code ("EditorServices", add-ons panel), ad trackers and logs "tile memory limits exceeded" in the WebView renderer (≈360 MB). Not our code; `reader_mode = static` may be lighter (not measured).
- Another app (Kayo Sports) was on top with a picture-in-picture video while testing, competing for the phone.
- Code: TanStack Query uses the default `staleTime: 0` (every screen mount refetches its queries); one Realtime channel per open group (expected); Metro warns that `Protected`'s `redirectTo="/"` is a link (deprecated; "the protected screen shows empty until the redirect runs").
Human: "make the two code fixes".
- Fix 1 (kept): `createQueryClient` sets `staleTime: 30_000` (screens reuse data fetched in the last 30 s; invalidations still refetch at once). Finishing a study now also invalidates every group's "read today" (`groupsKeys.allToday()`), since that no longer refreshes on reopening. Tests first: `src/lib/__tests__/queryClient.test.ts` (4) and 2 reader tests, failing before, passing after. `npm run verify:fast` → 81 suites, 1354 passed.
- Fix 2 (undone): `redirectTo="(auth)"` / `"(app)"` (route names, as the SDK 58 docs recommend) broke sign-in and sign-out on the emulator: the full Maestro run failed its first 6 flows (Auth session: no Welcome after signing out; the others: still on Sign in after signing in, as the (auth) group came back with its old history). Stopped the run and reverted `src/app/_layout.tsx`; the deprecated links stay (a development-only warning). Unit tests hadn't caught it (expo-router's test renderer).
The human chose to keep the Pixel on production-mode JavaScript.
- With fix 1 only, full Maestro suite on a fresh `db reset` → **27/27 passed** (1h 35m).
Next: the human compares the feel with production-mode JavaScript (or the Preview 1.6.0 release app on the same phone). If it's still slow there, profile the specific screens they name, and consider a `staleTime` default and the `redirectTo` fix.

### 2026-12-14 · Task 6.1f "I did it" · DONE (steps 1–8; Pixel check passed)
Human: "restart the metro server, and let's go with the bar layout - ideally all icons are on one row", then (Pixel unplugged) "can you run everything all the way up to step 8 without my pixel?". The cloud Metro was restarted on 8081 with a cleared cache (2026-12-13); the Pixel wasn't visible to adb afterwards.
Changed:
- Step 4, reader bar and sheet: the bar is three equal tiles in one row, an icon over a short word (Journal, Bookmark, I did it). "I did it" (head, heart and hands mark, `src/features/practice/components/PracticeMark.tsx`) sleeps until the Practice section is on screen; a tap while asleep shows "Scroll down to Practice to say you did it" for 3 s. It wakes in brand orange, the three marks lighting one after another (colour only with Reduce Motion); the first wake in an opening brings the bars back with one light haptic (`useImmersive` gained `show()`). Awake, it opens the form sheet `study/did-it/[id]` (`DidItSheet.tsx`): the day, "You did it!", the note (1–1,000), the person's groups as chips, all ticked, "Share with N groups" / "Save it", offline and error messages (`practiceErrorMessage`), and a celebration with the count. `api/practice.ts`: `usePracticeCount`, `useRecordPractice`.
- Step 5, Discussion: migration `20261213114335_practice_post_studies.sql` (`practice_post_studies`: which study an "I did it" post is about, for posts the caller can see; members can't read `studies`), types regenerated, allowlist updated. The Discussion tab reads `message` and `practice` posts (`kindsInTab`); a share is a card (`PostItem` `PracticeCard`): the mark on an orange pill, "Amy put yesterday’s study into practice" (`practiceStudyLabel` in `src/lib/dates.ts`), the note and the study link, with Reply, Edit and More (Report, Block, Delete). The author's Delete asks "Delete your “I did it”?" and says it leaves every group and the count; deleting refreshes the count.
- Step 6, the count: `PracticeChip` on Home, left of the streak (hidden at 0, while loading and on an error); Profile's header card has a third number, "Put into practice" ("1 time", "3 times", a dash when it can't load).
- Step 7, switches: Profile → Notifications "“I did it”" (`notification_prefs.group_practice`); Group info → Notifications "“I did it” notifications" (`group_members.notify_practice`; greyed out while the group is muted), through shared member-switch hooks in `discussion.ts`; Android channel `group-practice` ("Group “I did it”").
- Maestro: `.maestro/practice.yaml` now uses a fresh account with its own group (deleted at the end), shares to it, and checks the card, the Home chip, Profile, both switches, light and dark. `subflows/show-reader-bars.yaml` retries its tap on the page up to 3 times (now and then a tap doesn't reach the page's tap script; reader.yaml still checks the tap itself). `groups-join.yaml` scrolls to Leave (the new switch pushed it below the screen). `practice.yaml` brings the bars back before checking the three tiles (tapping the Home card alone took Maestro 7.5 s, past the bars' 5 s), gives one more gentle swipe so the Practice heading is clearly inside the band, and pauses 1.5 s after each switch to dark.
- Docs: SPEC R13 (bar, card, count, switches), §6 `practice_post_studies`, §10 rows; SPEC §7 bar description; `.claude/rules/reader.md` names the `section` message.
Proof:
- `npm run verify:fast` → typecheck and lint clean, Jest 80 suites / 1348 passed (new: `DidItSheet.test.tsx` 10, reader "I did it" 6, `PracticeCount.test.tsx` 7, share cards 4, group switch 2, `practiceStudyLabel` 4 incl. UTC+14, UTC−10 and a Sydney DST change, prefs and channels).
- `npx supabase test db` → 30 files, 1245 passed (`practice.test.sql` 66, incl. 7 for `practice_post_studies`: member, non-member, blocked author, missing post, 101 ids, someone else, anon); `check:db-coverage` → every object named (21 tables, 113 functions, 3 buckets). `npm run test:functions` → 175 passed.
- Emulator by hand (local stack, Metro 8082): three tiles on one row; the locked hint; Practice wakes the tile and brings the bars back; the sheet shares to a group ("Shared with 1 group", "That’s your first time…"); dark bar and sheet. A temporary log of the page's `section` messages on opening a study showed only `false` at the top (no false "on Practice" while the page lays out); the log was removed.
- Maestro `--include-tags practice` → passed (8m 1s): fresh account, group, share, card, Home chip, Profile, both switches. Screenshots checked: `practice-bar-asleep/awake-light/dark`, `practice-locked-hint-light`, `practice-sheet-light/dark`, `practice-done-light` (Shared, the count), `practice-group-card-light` (card, mark, headline, note, study, Reply/Edit/More), `practice-home-chip-light/dark` (chip left of the streak), `practice-profile-light` (three numbers), `practice-group-switch-light` and `practice-notifications-light` (switches on). `practice-group-card-dark` and `practice-group-switch-dark` were taken before the screen repainted (light colours under a dark status bar); switching the emulator to dark by hand repainted correctly within 2 s, so the flow now pauses 1.5 s after each switch to dark. Retaken and checked: `practice-group-card-dark` (card, orange pill, note, study link on dark), `practice-group-switch-dark` (both switches), `practice-notifications-dark`.
- Full Maestro suite (fresh `npx supabase db reset`) → **cut short**: 17 passed (Auth session, Change password, Delete account, Group push offer, Groups admins/create/discussion/invites/picture, Health, Home, Journal, Large text, Launch, Bookmarks and My Studies, Moderation, Notifications); Groups join failed (Leave below the screen, flow fixed, not re-run); then the PC ran critically low on memory and Claude Code stopped the emulator (and the full run, and the background task holding the cloud Metro; both Metros still listen on 8081 and 8082), so Password reset, I did it, Profile links, Profile, Reader, Sign up, Social sign-in and Terms, Streak and Themes didn't run. With the human's OK the emulator was restarted and the rest run on a fresh `db reset` (`--include-tags practice,reader,profile,sign-up,social,streak,theme,groups,auth --exclude-tags admins,discussion,invites,pictures,notifications,smoke`): 12 passed (Change password, Delete account, Groups create, Groups join, Password reset, Profile links, Profile, Reader, Sign up, Social sign-in and Terms, Streak, Themes), I did it failed (the Practice heading stopped just below the band; then, on the rerun, the bars had slid away before the tile check: both flow timing, fixed as above). I did it alone, fresh `db reset` → **passed (7m 22s)**. Every one of the 27 flows has now passed on this code.
- Cloud dev (human's OK, 2026-12-14): `db push --remote --dry-run` listed only `20261213060902_i_did_it.sql` and `20261213114335_practice_post_studies.sql`, then pushed with `--yes`; `migration list --remote` matches (27 of 27). These two migrations must never be edited now. `functions deploy notify-group-post` → deployed to Grow365-data (the CLI labels it "production"; it is the dev project `.env.cloud` points at).
- Pixel: the cloud Metro (8081) had lost its console when Claude Code stopped it for memory and the phone's bundle download stalled; restarted (`npm run start:cloud -- --port 8081`), `adb reverse tcp:8081 tcp:8081`, app reopened → bundled, Home loads signed in (streak 2, no "I did it" count yet, as expected).
Device check (human):
1. Reconnect the Pixel by USB and run `adb reverse tcp:8081 tcp:8081`; open today's study → three tiles on one row, "I did it" dimmed; tap it → "Scroll down to Practice to say you did it".   [x] Android
2. Scroll down slowly to Practice → the tile turns orange, the three marks light up in turn, one light buzz; if the bars had slid away they come back. Smooth, nothing janky.   [x] Android
3. Tap "I did it", write a note, share with a group you're in with another account or person → "Shared with N groups" and your count; the other phone gets one push "<you> did it: …" that opens the group's Discussion.   [x] Android
4. In the group: the card reads "<you> put today’s study into practice" with your note; Edit (within 15 minutes) changes it in every group; Delete removes it everywhere and the Home count goes down.   [x] Android
5. Home shows the mark and count left of the streak; Profile shows "Put into practice"; Profile → Notifications and Group info each have the "I did it" switch; turn the group's off and share again from the other account → no push.   [x] Android
6. iPhone: not until the Apple account (the bar, sheet and switches use expo-symbols' SF Symbols there).   [ ] iPhone
Device result (human, 2026-12-14): "all checks passed on the pixel" (steps 1–5). They also said the app feels slow on the Pixel; looked into separately (next entry).
Not verified / risks: the 27 flows passed across three runs (a memory stop split the full run), not in one go; push delivery on a real phone; the haptic and the wake animation's feel; iOS. The Bookmarks flow can still miss a tap when Maestro takes ~10 s a step on the reader (seen before 6.1f, PROGRESS 2026-12-13).
Next: the Pixel check above. The cloud dev database needs the two new 6.1f migrations and the updated `notify-group-post` function before step 3–5 work on the Pixel: `supabase db push` and `functions deploy` need the human's OK. Then tick PLAN 6.1f and commit locally.

### 2026-12-13 · Task 6.1f "I did it" · IN PROGRESS (steps 1–3 done: Practice detection, database, push)
Human: "is it built? can i preview on my pixel? if not start 6.1f". The Pixel's dev build was rebuilt and installed first (`npx expo run:android -d 57021FDCH0031G --no-bundler` → BUILD SUCCESSFUL in 5m 24s; the install was cut short by a USB reconnect, so `adb install -r` of the same APK → Success, 16:53). It loads from the human's cloud Metro (8081).
Changed:
- Step 1, reader: `SECTION_SCRIPT` in `src/features/reader/lib/pageScripts.ts` (injected with the others), and a `section` message (`{type:'section', practice:boolean}`) in `messages.ts`. Read-only; listens passively to scrolls of any element (capture) and re-checks every 750 ms; sends only on change.
  - Found on the emulator (dev build, WebView over Chrome DevTools): in Adobe's page mode the window never scrolls (document height = viewport) and each section is a card moved with CSS transforms, so the headings aren't in document order on screen. A first version that ran each section to the next `<h2>` would not have worked there. The section is now the largest box around the `Practice` `<h2>` holding no other `<h2>` (the card); pages without such boxes fall back to "to the next `<h2>`". On while the card is shown, its heading is above the bottom fifth (static mode's card starts ~350 px above its heading, behind a photo) and the card hasn't gone above the top 15%.
- Step 2, database: migration `20261213060902_i_did_it.sql` (`practice_reports`, server only; kind `practice` and `group_posts.practice_id`; `record_practice`, `practice_count`, `delete_practice` with thin public wrappers; `edit_group_post` and `delete_group_post` keep a share together; the 10-an-hour limit `I_DID_IT_LIMIT`, deleted shares included; `notification_prefs.group_practice` and `group_members.notify_practice`, both default on; one push call per share instead of one per post). Types regenerated. `security.test.sql` allowlist + 3 bodies. SPEC: R13, §4, §5, §6, §7, §10.4 rows.
- Step 3, push: `notify-group-post` takes `{practice_id}`: each person hears once, from the first of the share's groups (by id) where they'd be told; "Amy did it: …" on a new Android channel `group-practice`, opening Discussion. `practice` follows the person's switch and the group's switch; the other kinds ignore them.
Proof so far:
- Step 1 tests first: 9 failed before the code (8 script, 1 parser), then reader suites 10/10, 150 passed (35 in the two files, incl. the page-mode card, hidden card and static-mode cases added after the emulator check).
- Emulator, real study page in the app (a recorder wrapped round the page's `ReactNativeWebView` over DevTools; nothing else changed): page mode, 22 swipes down and 5 up → `true` only while the Practice card was on screen, `false` at Peek and Ponder, in both directions. Static mode (`?page-mode=static`, scrolled from DevTools) → `true` from the Practice heading at 623 px of 952 to the card leaving the top; `false` above and below. Screenshot of the end of the Practice card matched "on".
- Step 2: `supabase/tests/practice.test.sql` 59 passed; `npm run test:db` → 30 files, 1238 passed; `check:db-coverage` → every object named (21 tables, 111 functions, 3 buckets).
- Step 3: Deno, tests first (type errors before the code); `npm run test:functions` → 175 passed, 0 failed (166 → 175), `deno check` clean.
Not verified yet: the app side (steps 4–7: bar button and sheet, group card, Home and Profile count, switches, the Android channel), the Maestro flow and the device check (step 8).
Next: step 4, the reader button and sheet.

### 2026-12-13 · Review follow-ups: Expo packages, deno.lock, Prettier, reader spike removed · DONE (Android emulator); Pixel dev build needs a rebuild
Human: "fix the deno.lock, prettier and expo package issues. also let's remove the reader experiment, we don't need it anymore" (findings 3, 4, 5 and 8 of the review below).
Changed:
- `npx expo install --fix`: expo 58.1.0 → ~58.1.3, react-native 0.88.1 → 0.88.2, expo-router ~58.0.33 → ~58.1.0, @expo/ui ~58.0.30 → ~58.1.2, react-native-screens ~4.30.1 → ~4.31.0, expo-camera, expo-dev-client, expo-notifications, expo-secure-store and expo-status-bar patches. expo-status-bar 58.0.6 brings a config plugin that `expo install` can't add to a TypeScript config, so `app.config.ts` lists `'expo-status-bar'` (no options; the app sets the style at runtime; Expo docs checked).
- `deno.lock`: back in step with `package.json` (it was missing `@sentry/react-native` since 6.3, and now has the new versions), so `npm run verify` no longer dirties the tree.
- Prettier: `scripts/check-db-coverage.js`, `src/__tests__/check-db-coverage-script.test.ts`, `src/features/journal/__tests__/journalLogic.test.ts`, `src/test/cameraMock.js` reformatted (layout only).
- Reader spike (task 0.7) removed: `src/app/(app)/spike-reader.tsx`, `src/features/reader/spike/`, its test, `.maestro/spike-reader.yaml`, the route in `(app)/_layout.tsx`, Profile → Developer's "Open the reader spike" row and icon, and the spike-only `scroll` and `metrics` messages in `src/features/reader/lib/messages.ts` (the reader now accepts only `content` and `tap`, a narrower surface for the untrusted page). Tests: the parser now ignores `scroll` and `metrics` (written first; they failed before the change), Profile asserts the spike link is gone, and the root layout's signed-out check uses `/moderation` in place of `/spike-reader`. PLAN 0.7 has a status line: the iPhone check moves to the real reader in 6.1e stage D.
- `.claude/rules/reader.md`: path `src/app/study/**` corrected to `src/app/(app)/study/**` (the old path never matched, so the rules didn't load for the route file); the spike path dropped; the message example now names `content` and `tap`.
Proof:
- `npx expo install --check` → "Dependencies are up to date"; `npx expo-doctor` → 20/20 checks passed.
- `npx prettier --check .` → exit 0.
- `npm run verify` → exit 0: Jest 78 suites / 1298 passed (was 79 / 1304: the spike's test file had 1 test; the parser lost 2 accept tests and 5 scroll/metrics rows and gained 2 "ignores" rows), pgTAP 29 files / 1179 passed, Deno 166 passed. `git status` afterwards: `deno.lock` changed only by the intended sync.
- `npm audit`: 24 moderate, the same set as after 6.3 (the review's 22 was with `--omit=dev`); nothing new.
- New dev build: `npx expo prebuild -p android --no-install`, then `npx expo run:android -d emulator-5554 --no-bundler` → BUILD SUCCESSFUL in 10m 22s, installed 13:49.
- Full Maestro suite (Pixel_10_Pro emulator, fresh `npx supabase db reset`, local Metro on 8082 because the human's cloud Metro held 8081) → **24/26**. Re-run alone: Bookmarks and My Studies (`--include-tags library`) → 1/1 passed (it had timed out waiting for `reader-bookmark-on`; the flow's own comment notes the reader bars can hide before Maestro looks); Groups picture → passed (the fresh-emulator photo-indexing delay, as in the review run). So 26/26 on the new packages.
Device check (human):
1. Rebuild the Pixel's dev build before using the cloud Metro with this code: `npx expo run:android -d 57021FDCH0031G --no-bundler` (the JS now expects React Native 0.88.2 and the new native modules). Then open a study, a group and Profile → Notifications → expected all work as before.   [ ] Android
2. iPhone: nothing to do now; the next TestFlight build carries the update.   [ ] iPhone
Not verified / risks: iOS (no device); the next Preview APK and TestFlight builds include the update and need their usual checks.
Next: the human's "I did it" feature (plan first).

---

### 2026-12-13 · Whole-project review (code at 7de7cfb) · DONE (review only; findings below are notes for later, nothing fixed)
Human: "do a complete code review of the project so far. just make sure everything is working as expected, note it for later if there are any errors."
Changed: this entry only. No code changed.
Proof:
- `npm run verify` → exit 0: typecheck clean, lint clean, Jest 79 suites / 1304 passed, pgTAP 29 files / 1179 passed (`check:db-coverage` OK), Deno 166 passed / 0 failed.
- `npx jest --ci --detectOpenHandles --runInBand` → 1304 passed, no open handles reported.
- Full Maestro suite on the `Pixel_10_Pro` emulator (local stack after `npx supabase db reset`, local Metro on 8082, `-e METRO_URL=http://10.0.2.2:8082` because the human's cloud Metro held 8081) → **26/27**. Delete account failed at `"Photo taken on.*" is visible` (the known fresh-emulator photo-indexing issue); run alone afterwards → passed. Screenshots in `artifacts/screens/` (checked `theme-system-light-home.png` and `theme-system-dark-home.png`: contrast fine, orange only behind dark text, nothing clipped).
- Local Security Advisor: only INFO "RLS enabled, no policy" on the 8 server-only tables (checked: anon and authenticated have no table privileges on any of them) and WARN mutable search_path on `tests.*`/`test_overrides.*` helpers (local test schemas only). Performance Advisor: 2 unused indexes (INFO; tables are empty locally).
- Database rules checked live: no SECURITY DEFINER function outside `private`, all with `search_path=''`; anon can execute only `public.health` (intended, `health.test.sql`). Generated types match `src/types/database.types.ts`. All 25 migrations applied and none edited after its first commit.
- Code read: session encryption (`src/lib/auth/*`), the Supabase client, `src/lib/dates.ts`, the reader's WebView props, navigation allowlist, message parser and wiring, route guards, sign-out cache clearing, journal drafts, Sentry setup, every Edge Function's caller check (`sameSecret`, HMAC, `createSupabaseContext`), ingest-study's fetch guards, Apps Script's secret handling. Sweeps: no `new Date()`/`Date.now()` in app code (two inside the injected page script, which is fine), no hex colours outside `src/theme/`, no `any`, no `console.*`, no secrets in tracked files, no TODO/FIXME, no `.only`/`.skip`.

Findings (notes for later, most important first):
1. **Sentry isn't in the privacy paperwork** (before 6.4). Nothing in `docs/STORE_COMPLIANCE.md`, `docs/SPEC.md`, `docs/DECISIONS.md` or the `docs/legal/` privacy policy drafts mentions Sentry. The App Store privacy label ("Crash Data"/"Diagnostics"), the Play Data safety form and the privacy policy need to name crash reporting by a third party. A DECISIONS entry should record the human's 2026-12-12 choice.
2. **Native crashes skip the scrubbing.** `beforeSend` only runs for JavaScript errors; Android and iOS native crash events don't pass through it (Sentry docs, checked through Context7). The risk is small: `sendDefaultPii` is off, `enableMemoryIntrospection` is off by default, and breadcrumbs are scrubbed in JS before they reach the native side. But the comment in `src/lib/crashReporting.ts` ("Every string in a report passes through scrubText") is not true for native crashes. Correct the comment and the privacy wording to match.
3. **`deno.lock` is out of date.** The 6.3 commit added `@sentry/react-native` to `package.json` without updating `deno.lock`, so every `npm run verify` (`deno test`) rewrites it and leaves the tree dirty. Commit the one-line lock update. (Restored after this review.)
4. **Expo packages are a patch behind SDK 58.** `npm run doctor` fails: 10 packages, e.g. expo 58.1.0 → ~58.1.3, react-native 0.88.1 → 0.88.2, expo-camera, expo-dev-client, expo-notifications, expo-secure-store, expo-status-bar, expo-router. Fix with `npx expo install --fix`; this changes native code, so rebuild the dev builds and run the full e2e suite.
5. **Prettier fails on 4 files:** `scripts/check-db-coverage.js`, `src/__tests__/check-db-coverage-script.test.ts`, `src/features/journal/__tests__/journalLogic.test.ts`, `src/test/cameraMock.js`. `format:check` isn't part of `verify`, so it slipped through; consider adding it to `verify:fast`.
6. **A temporary SecureStore error signs the person out.** In `src/lib/auth/encryptedStorage.ts` `getItem`, a key read that throws is handled like a missing key: the session and key are wiped. Rare, but a thrown read could return null without clearing, so a later read can succeed.
7. **ingest-study image fetch (low).** `og.ts` rejects IP literals, localhost and single-label names, and redirects are refused, but a public hostname that resolves to a private address would still be fetched. Only a Grow365 editor can choose the page, so the risk is low. Restricting cover downloads to Adobe's image hosts would close it.
8. **The Phase 0 reader spike is still in the app.** `src/app/(app)/spike-reader.tsx` redirects in prod builds but ships in dev and Preview builds. It's safe (fixed sample URL, same WebView props); remove it before 6.4.
9. **Delete account e2e is timing-sensitive** on a freshly booted emulator (photo picker not indexed yet). Consider waiting for the picker to show the photo in `subflows/set-avatar.yaml` instead of asserting once.
10. Minor: Jest sometimes prints "A worker process has failed to exit gracefully" in parallel runs (none found serially); Supabase CLI 3.2.0 → 3.6.0 is available; `npm audit` is still the 22 moderate build-tool advisories accepted in 6.2.

Not verified: iPhone (no device), real push delivery, and the cloud dev project (nothing was run against it).
Next: the human decides which findings to fix and when. 1, 2 and 8 belong with 6.4; 3–5 are quick fixes.

---

### 2026-12-12 · Test build 1.6.0 (versionCode 4): APK and TestFlight build 9 · DONE (built and uploaded); Apple processing and the human's export-compliance answer pending
Human: "google button is back now, can we build the new version of the preview apps on android and apple", then "yes ok" to the EAS iOS build and the TestFlight submit. Recipe and log: `docs/TEST_BUILDS.md`.
Context: the Pixel dev build had no Google button because `npx expo run:android` (my 6.3 checklist line, missing `--no-bundler`) started a second Metro on 8082 with `.env`. I pointed the Pixel back at the human's cloud Metro (8081, `adb reverse` and the dev-client link) and corrected the 6.3 line; the human confirmed the Google button is back.
Changed: `app.config.ts` version `1.6.0`, `android.versionCode` 4. Code is c2d969d (6.3) plus this bump. Cloud dev needs nothing: no migrations since 1.4.0, and the only function change since then (`apple-token`, c39b436) was deployed on 2026-12-10.
Proof:
- APK: `APP_VARIANT=preview` prebuild, `gradlew assembleRelease` with `.env.cloud` and `NODE_ENV=production` → BUILD SUCCESSFUL in 20m 31s (`artifacts/logs/apk-preview-1.6.0.log`). `aapt`: `net.grow365.app.preview`, versionName 1.6.0, versionCode 4, label "Grow365 Preview", minSdk 24, ABIs arm64-v8a, armeabi-v7a, x86_64. `apksigner verify` exit 0, SHA-1 5e:8f:16:06:…:f6:25 (the expected key). Bundle: cloud dev URL present, no `10.0.2.2` or `:54321`, Google Web client ID present. Installed on the emulator: opens on Welcome with Continue with Apple, Google and Facebook (checked the screenshot). Copied to `artifacts/apk/Grow365-Preview-1.6.0.apk` (104 MB). `android/` regenerated for the dev variant afterwards.
- iOS: `eas build --platform ios --profile testflight` → build `b090bf39` FINISHED, version 1.6.0, build number 9, EAS preview environment (APP_ENV, Google iOS and Web client IDs, Supabase URL and publishable key). `eas submit --profile testflight --id b090bf39` → submission `72667f9a`, uploaded to ASC app 6845868042. With `APP_VARIANT=preview` set, submit failed ("API Keys cannot be set up in --non-interactive mode"): the API key is still filed under `net.grow365.app.dev` (the 2026-12-11 quirk); without it, submit used key W75X2T72US and succeeded.
- `npm run verify:fast`: the first run during the Gradle build timed out in 3 suites (103 tests, 5 s test timeouts while the PC was busy); rerun on an idle PC → 79 suites, 1304 passed (`artifacts/logs/verify-fast-1.6.0b.log`).
Not verified: the iOS build on an iPhone (no iPhone at hand). Sentry is in both builds but sends nothing (no DSN).
Next (human): when Apple's email arrives, answer export compliance in App Store Connect as for build 8 (standard encryption algorithms; not available in France), then testers update through TestFlight. Share the APK with Android testers; it installs over 1.4.0 and keeps their sign-in.
Follow-up (6.4/6.5): move the EAS Submit API key to the `net.grow365.app.preview` (and later production) credentials, so submits can run with the right `APP_VARIANT`.

---

### 2026-12-12 · Task 6.3 Accessibility, performance and resilience · AWAITING DEVICE CHECK (TalkBack and cold start on the Pixel) · Sentry waits for the human's account and DSN
Human: "yes start 6.3, include sentry".
Changed:
- Screen readers: `src/test/a11yScan.ts` and `src/__tests__/a11y-labels.test.ts` (new) scan every source file. Each Pressable, Touchable, TextInput and Switch must have a `testID` and an accessibility label, unless it is hidden on purpose (`accessible={false}`, or inside `importantForAccessibility="no-hide-descendants"`). The repo passes. A mutation check (removing the ConfirmDialog scrim's `accessible={false}`) made it fail, then it was put back.
- Offline and error states: the 4 places that had none now say "You're offline…" or "We couldn't load…" and offer Try again: Edit group (`edit-group-retry`), the member sheet (`member-retry`), the post actions sheet (`post-actions-retry`) and the study summary sheet (`study-about-retry`). Tests in `GroupDiscussion.test.tsx` and `HomeScreen.test.tsx`. Every other screen already handled offline and errors.
- Large text (Android's largest font size, 2.0):
  - `src/components/Icon.tsx` (new): expo-symbols on Android draws icons as a font glyph that grew with the text size and was cut off (the password eye, the reminder mark). Icon keeps the glyph at its size. All 20 files that used SymbolView now use Icon; a test stops new direct uses.
  - Home: the card's height now grows with the text size (`minCardHeight` in `StudyCard.tsx`, used by `StudyCarousel.tsx`). The cover title no longer overlaps the Today chip or cuts off Read more. The "Grow365" placeholder wordmark stays fixed.
  - `src/theme/largeText.ts` (new): `useLargeText()` is true from font scale 1.3. At that size InfoRow puts its value under its label ("Notifications / Reminder off" instead of "Notifica / tions"), and the Groups header puts its buttons under the title ("Groups" instead of "Grou / ps"). Wrapping a flex row didn't work on the phone, so the layout is chosen in code.
  - Group tabs shrink their label to fit (no more "Discuss…"). Member initials keep their size (`allowFontScaling={false}`; `maxFontSizeMultiplier={1}` left the line height scaled and pushed the letter down).
- Crash reporting (D18, the human's OK): `@sentry/react-native` ~8.28.1 via `npx expo install` (native module), its Expo plugin in `app.config.ts`, and `metro.config.js`. `src/lib/crashReporting.ts` starts it only when `EXPO_PUBLIC_SENTRY_DSN` is set and the app isn't local. It sends no personal data, screenshots, view hierarchy, replays, traces or console logs. Before sending, it removes the user, tokens, keys, emails and URL queries (12 tests). `src/lib/env.ts` validates the DSN (blank means off). Source maps upload only when `SENTRY_AUTH_TOKEN` is set. Docs: DECISIONS D18 and the cost table, STORE_COMPLIANCE (crash data in App Privacy and Data safety), `.env.example`, TEST_BUILDS.
- Maestro: `.maestro/large-text.yaml` (new, tag `largetext`) visits 22 screens and saves 24 screenshots. `npm run e2e:large-text` (`scripts/e2e-large-text.js`, 4 tests) sets the emulator's font scale to 2.0 and puts the old value back afterwards. Add `-e DARK_MODE=enabled -e FONT_SCALE=2.0-dark` for dark.
Proof:
- `npm run verify:fast` → 79 suites, 1304 passed (`artifacts/logs/verify-fast-6.3c.log`).
- Full `npm run e2e` (emulator, local stack, Metro 8082; `artifacts/logs/e2e-6.3-full.log`) → **27/27 passed** in 1h 23m. Run in full because Icon and InfoRow are shared components.
- Large text, light: `npm run e2e:large-text` → passed (`artifacts/logs/e2e-large-text-5.log`). All 24 screenshots in `artifacts/screens/text-2.0/` were opened and checked for nothing cut off, overlapping or off screen. Runs 1–4 found the problems fixed above.
- Large text, dark: passed (`artifacts/logs/e2e-large-text-dark.log`). Checked in `artifacts/screens/text-2.0-dark/`: sign in, home, reader, journal editor, groups, group home and profile.
- Normal size: `npm run e2e -- --include-tags largetext` → passed (`artifacts/logs/e2e-text-1.0.log`). Home, Groups and Group home in `artifacts/screens/text-1.0/` look as before.
- Cold start, Preview 1.4.0 release build on the emulator (`adb shell am start -W -S`, 10 runs, `artifacts/logs/cold-start-6.3.log`): first frame median **1.10 s** (1.03–1.50 s; the first run is slowest). That build predates Sentry, and with no DSN Sentry isn't started.
- `npm audit`: 24 moderate (2 new, through @sentry/bundler-plugins → glob, used only at build time).
Device check (human, Pixel; VoiceOver waits for the iPhone):
The Pixel needs a new dev build first, because Sentry adds a native module: with `npm run start:cloud` running, `npx expo run:android -d 57021FDCH0031G --no-bundler`. Without `--no-bundler` it starts its own Metro on `.env` (local settings), and the phone shows no Google button and can't reach the backend (2026-12-12, corrected).
1. TalkBack on (Settings → Accessibility → TalkBack). Swipe through Welcome, Sign in, Home, the study's About sheet, the reader, Journal and an entry, Groups, a group (tabs, a post, its ⋯ menu), Group info, and Profile with its settings pages → every control reads a clear name and role; no unlabelled "button"; the order makes sense   [ ] Android
2. With TalkBack on, double-tap Read on Home, Post in a group, and Report on a post → each works   [ ] Android
3. Settings → Display → Font size at the largest, Display size at the largest. Open the same screens → nothing cut off or overlapping. Inside the reader the study page follows its own design   [ ] Android
4. Airplane mode, then open a group, Edit group, a member and a post's menu → "You're offline…" with Try again; airplane mode off, Try again → it loads   [ ] Android
5. Cold start: close Grow365 Preview fully, then open it 3 times → the first screen appears in about 1–2 seconds   [ ] Android
Not verified / risks:
- TalkBack was not run by me: the emulator can't judge how it sounds. The scan only checks that labels exist, not that they read well.
- VoiceOver and iOS large text: waits for the iPhone.
- Sentry: no account or DSN yet, so no test crash was sent. The scrubbing is unit-tested only.
- Cold start was measured on the emulator with the 1.4.0 Preview, not on a phone, and not with the new build.
- Follow-up (affects every text size): on Profile the content scrolls under the status bar, so the clock overlaps the rows.
- `npx prettier --check` warns on 4 files committed before 6.3 (`check-db-coverage` script and test, `journalLogic.test.ts`, `cameraMock.js`). Not changed here.
Next (human):
- Run the device checklist above.
- For Sentry: create a free Sentry account (Developer plan) and a React Native project, choosing the US or EU data region. In the project, turn on Data Scrubber and "Prevent Storing of IP Addresses". Then send me the DSN: it goes into `.env.cloud` and, with your OK, into the EAS environments.
- Later: `SENTRY_AUTH_TOKEN` as an EAS secret, with `SENTRY_ORG` and `SENTRY_PROJECT`, to upload source maps. `@sentry/cli`'s install script also has to be allowed in npm.

### 2026-12-12 · Task 6.2 continued: cloud dev advisor, secure password change · DONE (local and cloud dev; prod items stay on the 6.5 checklist)
Human: "Ok run the security scan. I choose secure password change".
Cloud dev Security Advisor (`npx supabase db advisors --remote --type all --level info`, read-only, Grow365-data): no ERROR. One WARN, `auth_leaked_password_protection` (HaveIBeenPwned check off; needs the Pro plan, on the 6.5 prod checklist). INFO `rls_enabled_no_policy` on the same 8 server-only tables as locally (by design), INFO `unused_index` ×5 (performance).
Secure password change:
- `supabase/config.toml`: `secure_password_change = true` (auth container shows `GOTRUE_SECURITY_UPDATE_PASSWORD_REQUIRE_REAUTHENTICATION=true`).
- Probe on the local stack (scratch script, a throwaway user): fresh session changes the password → OK; the session aged past 24 hours → refused `reauthentication_needed` (400); the app's flow (sign in again with the current password, then update) on that old session → OK; `reauthenticate()` emails a 6-digit nonce; a wrong nonce → refused `reauthentication_not_valid` (422); the emailed nonce → OK; the new password signs in. So Change password needs no new step: it already starts a fresh session. A stolen session older than 24 hours can no longer change the password without the emailed code (a session under 24 hours still can: that is how Supabase's setting works).
- `src/lib/errors.ts`: friendly messages for `reauthentication_needed` and `reauthentication_not_valid` (fallback only); 2 new rows in `errors.test.ts` (failed first, then passed). `authMutations.ts`: comment on why the flow never needs the nonce.
- PLAN 6.5: "secure password change on" for prod.
Proof:
- `npm run verify:fast` → 72 suites, 1257 passed (`artifacts/logs/verify-fast-6.2c.log`).
- Full `npm run e2e` (fresh emulator, Metro 8082; `artifacts/logs/e2e-6.2.log`): **stopped by Claude Code for low system memory** after 11 flows. 10 passed: Change password, Delete account, Group push offer, Groups admins, create, discussion, invites, join and picture, and Health. Auth session failed at its first step, `setDarkMode`, with "Connection timed out: connect" (Maestro couldn't reach the freshly booted emulator; no app screen was involved). Not run: the rest of the suite (Forgot password, Sign up, Social sign-in, Launch, Home, Journal, Library, Profile, Reader, Streak, Themes, Moderation, Notifications…). The emulator and local Metro were stopped to free memory; the cloud Metro (8081) is still up.
Cloud dev (the human's OK, "Push the config", 2026-12-12): a full `supabase config push` was NOT run, because `supabase config diff` showed 13 updates, including turning off Apple, Google and Facebook sign-in and TOTP MFA and replacing the redirect URLs. Instead a scratch config.toml that declares only `[auth.email] secure_password_change = true` was diffed (1 update, 25 undeclared and left alone) and pushed with `--workdir`: "1 property pushed". Re-diff: that file 0 updates; the full local file 12 updates (was 13), so nothing else on cloud dev changed.

- Maestro re-run (the human's choice: the sign-in flows plus smoke instead of the full suite; fresh emulator, local stack, Metro 8082; `npm run e2e -- -e METRO_URL=http://10.0.2.2:8082 --include-tags auth,smoke`, `artifacts/logs/e2e-6.2-auth.log`) → **8/8 passed** in 18m 25s: Auth session, Change password, Delete account, Health, Launch, Password reset, Sign up, Social sign-in and Terms. With the earlier partial run, the groups flows passed too; the rest of the full suite (Home, Journal, Library, Profile, Reader, Streak, Themes, Moderation, Notifications) was not re-run: this change touches no code they use and the next phase gate runs everything.
- The emulator and local Metro were stopped afterwards; the cloud Metro (8081) is still up.

### 2026-12-12 · Task 6.2 Security review · Local parts DONE · BLOCKED: prod project (6.5) for the prod auth settings; cloud dev Security Advisor waits for the human's OK
Changed:
- `supabase/tests/helpers.test.sql` (new, 104): direct tests of every private helper and trigger function that no test named before (assert_caller, the validators, normalise/social display name, is_social_provider, is_valid_timezone, contains_blocked_term and its trigger, group_members_count, group_role, is_group_manager, user_is_moderator, visible_prayer_request, join_rate_limited, streak, set_updated_at, handle_new_user, profiles_guard, hand_over_groups, handle_deleted_user) plus `trigger_is` for all 11 triggers.
- `supabase/tests/group_wrappers.test.sql` (new, 17): the 7 public group wrappers no test called (update_group, set_group_password, remove_group_member, transfer_group_ownership, leave_group, delete_group, group_today) act as the signed-in caller: a member is refused, the owner succeeds, anon can't call them.
- `scripts/check-db-coverage.js` (+ `.d.ts`, Jest `src/__tests__/check-db-coverage-script.test.ts`, 8): fails if a table, view or function in public/private, or a Storage bucket, isn't named in runnable SQL of some pgTAP file. `test:db` now runs it after `supabase test db` (SPEC §9 updated). Before the two new files: 30 of 125 objects unnamed; after: 0.
- `package-lock.json`: cross-spawn 7.0.6 → 7.1.2 (`npm update cross-spawn`, lockfile only) for the one critical audit finding.
Proof:
- Mutants (each applied to the local database, run, restored): assert_caller ignoring the caller → caught by "a signed-in user may not act for someone else"; contains_blocked_term without escaping → caught by "punctuation is literal"; join_rate_limited at 4 failures → caught by "four failures are allowed". 3/3.
- `npx supabase db reset` then `npm run verify` (`artifacts/logs/verify-6.2.log`) → Jest 71 suites, 1254 passed; pgTAP 29 files, 1179 passed (was 1058); coverage "Every object is named in a pgTAP test (20 tables, 102 functions, 3 buckets)"; Deno 166 passed, 0 failed.
- Security Advisor, local (`npx supabase db advisors --type all --level info`): no ERROR; WARN only `function_search_path_mutable` in the `tests` and `test_overrides` schemas (the vendored test helpers the test runner installs locally; not in any migration, never on a cloud project); INFO `rls_enabled_no_policy` on 8 server-only tables (apple_auth_tokens, blocked_terms, group_join_attempts, group_post_removals, group_secrets, prayer_marks, push_receipts_pending, studies: RLS on, no policies, no client grants, reached through RPCs, by design); INFO `unused_index` ×4 (performance, no traffic locally).
- `npm audit`: was 1 critical + 22 moderate; now 22 moderate. The critical (cross-spawn, Windows command injection) was in build tooling (eslint, @expo/cli, jest); fixed. The 22 moderate are jest, babel-jest, glob, minimatch and @expo/fingerprint: development and build tools that don't ship in the app; npm's suggested "fix" downgrades to expo 52 / jest-expo 56, so not applied. Review again with each SDK upgrade.
- Secrets: `git grep` of tracked files for sb_secret_, service_role, private keys, JWTs, AuthKey .p8, Google API keys, HMAC secrets → only guard strings, docs, fake test PEMs and GRANT statements. Whole git history (104 commits): no real key; the 64-hex strings are a SHA-256 test vector, deno.lock hashes and the HMAC test fixture; no .env, .p8, keystore or google-services.json was ever committed. `eas.json` and `app.config.ts` hold no secrets.
- App bundles (Android and iOS Hermes, `expo export` with the cloud dev settings): `sb_secret_` once (the guard string in `src/lib/env.ts`), the publishable key and cloud URL as expected, no service_role, private key, JWT, 10.0.2.2, 127.0.0.1:54321 or Mailpit; the env files hold only EXPO_PUBLIC_ variables.
- Reader (`.claude/rules/reader.md`) re-checked: https-only study URL validated with zod; `READER_WEBVIEW_PROPS` (multiple windows off, file access off, mixed content never, link preview off, debugging only in `__DEV__`); `decideNavigation` allowlist; `onMessage` checks the sender and parses with zod; no app data injected (the scripts are constants). Edge Functions: delete-account and apple-token verify the user in code; ingest-study (HMAC), notify-report and notify-group-post (constant-time shared secret) refuse requests when their secret is unset.
Findings for the human:
1. Prod auth settings (acceptance item) can't be set until the prod project exists (6.5): leaked-password protection (Pro plan), auth rate limits, OTP expiry ≤ 1 hour, custom SMTP. Added to the 6.5 checklist in PLAN.
2. Password change: the app re-checks the current password before `updateUser`, but the server doesn't require it (`secure_password_change = false`), so a stolen session could change the password without it. Options: Supabase's secure password change (asks for an emailed code when the sign-in is older than 24 hours), or accept the risk (the session is encrypted at rest). Decision needed.
3. The dev-only reader spike (`src/features/reader/spike/`, redirected only in prod, so it ships in dev and preview builds) had no sender check on messages. Fixed: it now uses `isMessageFromStudy` like the real reader (new `SpikeReaderScreen.test.tsx`, fails without the fix). Still to be deleted after the iPhone reader check (0.7), before 6.4.
Not verified: the cloud dev project's Security Advisor (needs the human's OK: read-only `npx supabase db advisors --remote`); EAS environment variables (`eas env:list` needs the human's OK).
Verifier (2026-12-12): **FAIL for closing the task**, on the two open acceptance items (prod auth settings; Security Advisor on a cloud project) and finding 2; every local claim re-checked and held: verify:fast 1254, test:db 29 files / 1179 plus coverage OK, Deno 166; coverage 30 → 0 uncovered; 2/2 of its own mutants caught (is_group_manager, valid_group_password); DB grants and RLS re-queried; `npm audit --omit=dev` 0 high or critical; bundle and history greps clean; reader and functions OK. Its gaps, and what was done:
- Four wrapper tests accepted any P0001 error: now pinned to NOT_GROUP_ADMIN / NOT_OWNER (17/17 pass).
- The spike's message check: fixed (finding 3).
- Local `otp_expiry = 3600` with 30 verifications per 5 minutes per IP is too generous for prod: the 6.5 checklist now asks for a much shorter code expiry (e.g. 15 minutes).
- "Named in a test" is a tripwire, not proof of meaningful coverage: it doesn't list RLS policies, storage.objects policies, auth.users triggers or pg_cron jobs (each is tested in its area file today; `helpers.test.sql` checks the auth.users triggers with `trigger_is`). Kept as a tripwire; reviews still read the tests.
- The moderate audit packages are dependencies of expo and expo-router at install time, but none is in either Hermes bundle (checked by name).
After these fixes: `npm run verify:fast` → 72 suites, 1255 passed; `npm run test:db` → 29 files, 1179 passed, coverage OK (`artifacts/logs/verify-fast-6.2b.log`).
Next: the human's OK for the cloud dev advisor run and a decision on finding 2; then 6.3.

### 2026-12-12 · UI refresh 3: buttons · DONE (Android; iPhone pending)
Human: "can we improve the look and feel of the buttons, right now they kind of look "stock" … maybe we can go with a more minimalistic, modern, cool looking buttons".
Changed:
- `src/components/form/Button.tsx`: corners now match the text fields (14 pt, `radii.lg - spacing.xxs`) instead of a full pill (the stock Material filled-button shape). Filled buttons (primary, danger) get light from above: a soft sheen fading out by 70% and a one-point highlight along the top edge, with a tight contact shadow plus a wide tinted glow on light pages (red under danger) and only a soft dark drop on dark pages. Labels on filled buttons in Lexend SemiBold with slight tracking. Secondary keeps its soft wash and gains a fine inner edge. Link buttons unchanged. Press feedback unchanged (0.97 settle and shade, shade only with Reduce Motion). The look is worked out in `buttonSurface()`, exported for the tests. No haptics added (app-code rule: rare and meaningful).
- `SocialSignInButtons.tsx`: Continue with Apple / Google / Facebook use the same corners, height and label weight (brand fills unchanged; the native iOS Apple button's `cornerRadius` follows).
Proof:
- `src/components/__tests__/Button.test.tsx` (new, 7): sheen, edge and tinted shadow on light pages; no coloured glow on dark; danger's shadow is red; disabled drops the shadow; secondary flat with an edge, link flat; presses; busy shows a spinner, is busy and disabled and ignores presses. `npm run verify:fast` → 70 suites, 1246 passed.
- Maestro full `npm run e2e` (emulator, local stack, Metro 8082; `artifacts/logs/e2e-buttons.log`) → 25 passed, 1 failed: Delete account at "Photo taken on.*" (the photo picker on a freshly booted emulator, as in UI refresh 2). Re-run `--include-tags auth --exclude-tags smoke` → 5/5 passed including Delete account (`artifacts/logs/e2e-buttons-2.log`).
- Screenshots checked, light and dark: scratch shots of the group preview, Welcome, Sign in and Reset password, plus artifacts/screens/ confirm-dialog-light/dark (red Block), report-sheet-light, group-password-sheet-light, group-push-offer-light, member-sheet-admin-dark, change-password-wrong-dark, appearance-olive/retro, delete-account-light (disabled), delete-account-ready-light/dark, social-sign-in-light. Labels readable, the glow stays subtle, disabled buttons flat.
Device check (human, Pixel; already hot-reloaded on `npm run start:cloud`):
1. Welcome: Continue with Apple / Facebook, Create account and Sign in have the same rounded-rectangle shape; Create account has a soft sheen and a blue glow under it.   [ ] Android
2. Press and hold any blue button: it settles slightly and darkens; release springs back; nothing janky.   [ ] Android
3. Dark mode (Profile → Appearance → Dark): light-blue buttons without a coloured glow; Olive and Retro look right too.   [ ] Android
4. Profile → Delete account: the red button is faded until DELETE is typed, then solid with a red glow (don't press it).   [ ] Android
Device result (2026-12-12): the human's Pixel check, steps 1–4: "all good". iPhone: not checked (no device).

### 2026-12-12 · UI refresh 2: the brand hero on arrival screens, empty states, Profile · DONE (Android; iPhone pending)
Human: "there are still some screens that look quite empty … joining a group straight after tapping a group tile in the discover tab, a group with no password or picture … maybe the background of the app can be the gradient effect you have on the welcome screen … when you tap on new group … find other screens that may need improvement … only make a change if it would be better than what we have now." No new dependencies; tokens, `withAlpha` and RN's `experimental_backgroundImage` only.
Decision: Welcome's gradient is used as a hero at the top of "arrival" screens, with the content on a rounded panel rising over it, not as the background behind every screen. Text on it is `onScrim`, which the theme tests check against `brandPanel` and `scrim` in all five themes; reading and writing screens (Home, reader, journal, group conversation) stay on plain pages for legibility.
Changed:
- `src/components/BrandHero.tsx` (new): `brandHeroBackground(colors, angle)` (Welcome's layered gradient, now shared), `HeroHeader` (transparent native header with a light Back button and light status bar; turns the hero's colour once the page scrolls (`useHeroScroll`) so text never runs under Back; puts the plain header back only when the screen goes, not on a theme change), `HeroPanel`, `HeroMonogram` (a letter in Welcome's frosted ring), `HeroStatusBar`.
- Group page before joining (`GroupScreen`): the group's picture, or its letter in the frosted ring on the hero lit at the same angle as its Discover tile (`panelAngle`, now exported); then the panel with the name, two chips (member count; "Open to everyone" with a globe or "Asks for a password to join" with the lock), the description, a full-width Join (the password hint under it), an "In a group you can" card (read together, talk it through, leave any time) and Report centred. The letter settles in once (480 ms; none with Reduce Motion).
- Group info without a picture: the same letter hero as a banner (was a small letter tile); facts as the same chips (`GroupFacts.tsx`: `GroupFactChips`, `GroupLetterHero`).
- New group: compact hero with a live preview of the group (letter, name as typed, open or password) and the password option and fields in one outlined card (outlined so the cream fields stand out in light themes).
- Sign in, Create account, Check your email, Reset password (both screens), Finish sign-up: `AuthScreenLayout hero`, a compact hero (title and subtitle on the gradient, form on the panel), kept about as tall as the old header and title. A first version with the logo was too tall: Sign up's Terms message ended up under the keyboard (caught by Maestro Sign up). Sign in has a subtitle now ("Welcome back. Pick up the daily study where you left off.").
- Empty states (`src/components/EmptyMark.tsx`): a small daybreak tile with a symbol replaces the orange rule on Groups (My groups, Discover, no match), Journal, My Studies, and beside the group tabs' empty text (messages, questions, prayer).
- Profile: photo (orange ring), name and email on the hero running up under the status bar (light status bar while Profile shows, hero colour above when pulled down); the two streak numbers in one raised card over the hero's edge.
Proof:
- Jest: `src/components/__tests__/BrandHero.test.tsx` (8: gradient, header over the hero, plain header back on leave, kept on a theme change, solid once scrolled and clear at the top, decorative empty mark) and `GroupsScreens.test.tsx` (+2: "In a group you can", the letter hero without a picture and none with one; the New group preview follows the name and the password box, hidden from screen readers). `npm run verify:fast` → 69 suites, 1239 passed.
- Maestro, full `npm run e2e` (emulator, local stack, Metro 8082; `artifacts/logs/e2e-ui-hero.log`) → 24 passed, 2 failed: Delete account (the system photo picker showed "No photos yet" on the freshly booted emulator; environment, the screen was unchanged) and Sign up (Terms message under the keyboard: real, fixed with the compact hero). After the fix: `--include-tags auth,groups,smoke` → **15/15 passed** (`artifacts/logs/e2e-ui-hero-2.log`), including Sign up and Delete account.
- A last fix after that run (the header turns solid on scroll; the plain header comes back only when the screen goes, after the dark-mode switch left a plain light header on New group in a scratch check). Then `--include-tags auth,groups,smoke,theme` on a reset database → **16/16 passed** (`artifacts/logs/e2e-ui-hero-3.log`).
Device check (human, Pixel: the dev build on `npm run start:cloud` has hot-reloaded these changes):
1. Groups → Discover → an open group without a picture: gradient top with its letter, the panel with name, chips, Join, "In a group you can", Report. Scroll: the header turns blue, nothing under Back.   [ ] Android
2. A locked group: "Join with password" with the hint under it. A group with a picture: the picture on top, Back readable over it.   [ ] Android
3. New group: the preview on the hero follows the name and the password box; the password fields sit in an outlined card.   [ ] Android
4. Group info of a group without a picture: the letter banner; chips under the name.   [ ] Android
5. Sign out → Sign in / Create account / Forgot password: blue top with the title, form on the white panel; Create account with an empty form: the Terms message shows above the keyboard.   [ ] Android
6. Journal, My Studies and Groups empty states, and an empty Questions or Prayer tab: the small blue tile with an icon.   [ ] Android
7. Profile: photo, name and email on the blue top, light status bar, streak card over its edge; pull down: blue above, no white gap.   [ ] Android
8. Repeat 1, 5 and 7 in Dark and one of Olive or Retro (Profile → Appearance).   [ ] Android
Not verified: iPhone (no device); motion feel on a real phone (the letter's settle).
- Screenshots checked light and dark (artifacts/screens/: group-preview-light, group-locked-light, group-create-form-light, groups-empty-light, journal-empty-light, library-empty-light, profile-header-light/dark, auth-sign-up-errors-light/dark, auth-verify-email, social-sign-in-light, plus scratch shots of the scrolled New group in both themes): text on the hero readable, no overlap under Back, fields distinct from cards.
Device result (2026-12-12): the human's Pixel check, steps 1–8: "all good". iPhone: not checked (no device).

### 2026-12-11 · Task 6.1e resumed, step 1 TestFlight setup · AWAITING human (App Store Connect access and app record, tester route, first iOS build)
Human: "let's resume task 6.1e".
Changed: `eas.json`: build profile `testflight` (store distribution, preview identity `net.grow365.app.preview` / "Grow365 Preview", EAS `preview` environment, so cloud dev; build number auto-incremented by EAS) and an empty submit profile `testflight` (EAS asks for the Apple login and the App Store Connect app on first submit; `ascAppId` goes in once known).
Proof: `eas config --platform ios --profile testflight` → bundle `net.grow365.app.preview`, name "Grow365 Preview", distribution store, environment preview (APP_ENV, Google iOS and Web client IDs, Supabase URL and publishable key loaded), `APP_VARIANT=preview`. Icon `assets/images/placeholder/icon.png` is 1024×1024 RGB with no alpha (Apple rejects an icon with alpha). `src/__tests__/eas-json.test.ts`: `testflight` added to the planned profiles, plus a test that it is a store build of the preview variant on the preview environment with auto-increment and a submit profile; `npm run verify:fast` → 67 suites, 1223 passed.
Open questions for the human: App Store Connect role (Admin or App Manager); the tester route for a borrowed iPhone (internal testing needs the tester to be an App Store Connect user on the ministry team; external testing needs Apple's beta review of the first build, usually about a day, then an email or public-link invite); the export-compliance answer when App Store Connect asks (stage E: the ministry's legal statement).
Next (human): check App Store Connect access; run the first build in their own terminal (interactive Apple sign-in and 2FA).
Update 2026-12-11: first `eas build --platform ios --profile testflight` stopped at Apple sign-in: "Your developer account needs to be updated. Please visit Apple Developer Registration." The Apple ID signing in is an invited team Admin, not the Account Holder. Likely cause: that Apple ID has not finished its developer profile or agreement at developer.apple.com, or the Account Holder has an agreement waiting. BLOCKED: human to sign in at developer.apple.com/account with the invited Apple ID and finish any prompts; ministry Account Holder to accept any pending agreements. Fallback: an App Store Connect API key (EXPO_ASC_* env vars) instead of the Apple ID sign-in.
Update 2026-12-11: unblocked after the human finished the developer profile at developer.apple.com. EAS set up iOS credentials (distribution certificate, provisioning profile, APNs key for push). Build FINISHED: profile `testflight`, distribution STORE, `net.grow365.app.preview`, version 1.4.0, build number 8 (checked with `eas build:list`). `eas submit --profile testflight --latest` FAILED at "create App Store app": (a) submit loads `app.config.ts` without the build profile's env, so `APP_VARIANT` fell back to development and it tried to create "Grow365 Dev" / `net.grow365.app.dev` (that bundle ID is now registered on team CFW7LM4TK2; harmless, dev builds need it later); (b) Apple asked for `companyName` because this is the team's first app. Fix: the human creates the "Grow365 Preview" app record by hand in App Store Connect (bundle ID `net.grow365.app.preview`); its Apple ID goes into `submit.testflight.ios.ascAppId` so submit skips the lookup and creation step.
Update 2026-12-11: the human created the App Store Connect app "Grow365 Preview" (Apple ID 6845868042). `eas.json` `submit.testflight` = `{ "ios": { "ascAppId": "6845868042" } }`; `eas-json.test.ts` asserts it. `npm run verify:fast` → 67 suites, 1223 passed. Next (human): re-run `eas submit --platform ios --profile testflight --latest`.
Update 2026-12-11: submit SUCCEEDED. EAS made an App Store Connect API key (role Admin, key ID W75X2T72US, kept on EAS servers) and uploaded build 41b71416 (1.4.0, build 8) to ASC app 6845868042; Apple is processing it. Known quirk: submit still read the dev identity, so EAS filed the API key under `net.grow365.app.dev`'s credentials (the upload itself went to the right app through `ascAppId`). Harmless for now; later submits reuse the key. Follow-up: when store submits start (production), check the identity EAS submit resolves (for example, run it with `APP_VARIANT` set) so credentials are filed under the right bundle ID. Next (human): wait for Apple's processing email, answer export compliance if asked, then choose internal or external testing and invite the iPhone tester.
Update 2026-12-11: build 8 processed; TestFlight showed Missing Compliance. Technical facts behind the answer: besides the OS's HTTPS, the app runs AES-256-GCM itself (`@noble/ciphers`, in JS, `src/lib/auth/encryptedStorage.ts`) to encrypt the auth session at rest, and SHA-256 (`expo-crypto`) for the social sign-in nonce. Both are standard algorithms and neither is proprietary, so the accurate first answer is "Standard encryption algorithms instead of, or in addition to, using or accessing the encryption within Apple's operating system". Whether that counts as exempt is a legal answer that belongs to the ministry (stage E). Until stage E, `ios.config.usesNonExemptEncryption` stays unset (Apple asks on every build).
Apple then asked "Is your app going to be available for distribution in France?". Advice for this TestFlight build: No (the tester isn't in France; the answer applies to this build only). Stage E follow-up (ministry): decide store availability in France before the production release. If France is included, Apple asks for the French encryption declaration (ANSSI) documents, so answer compliance consistently for store builds.
Update 2026-12-11: step 1 DONE. Human: added as an internal tester; Grow365 Preview build 8 installed on the borrowed iPhone through TestFlight, "it seems like it worked well".
Next: step 2, the iPhone session on cloud dev (stage D). AWAITING DEVICE CHECK. Checklist (TestFlight build 8, cloud dev backend):
1. Sign-up (1.3): create a new account with email + password; the 6-digit code arrives and works; sign out and sign back in; close the app fully and reopen: still signed in.
2. Apple sign-in: the native Apple sheet (Face ID), not a browser; lands on Home. Try "Hide my email" once if you can.
3. Google sign-in: completes and comes back to the app (iOS client ID). Facebook: completes or fails cleanly with a friendly message.
4. Reader (0.7): open yesterday, today and tomorrow; the page fits and scrolls in page mode; tap toggles full screen; links don't leave the reader; bookmarks and the bar stay correct.
5. Home and motion: the carousel swipes smoothly; streak haptic is felt once (not repeated); the new sheets and confirm dialog look right in light and dark (iOS Settings → Display); with Reduce Motion on, nothing slides.
6. Push via APNs: allow notifications when asked; from another account (the Pixel) post in a shared group (Discussion, then Prayer): the iPhone gets each push and tapping opens the right tab. Then the daily reminder: set it 2 minutes ahead and confirm it fires.
7. Photo picker: set a profile picture and a group picture (16:9 crop); both show after reopening the app.
8. Camera QR: Groups → Scan a QR code; permission asked only there; scan an invite QR shown on the Pixel → opens the group page with Join. Deny permission once (reinstall or Settings) and check the "open Settings" message.
9. Invite link: share an invite link to the iPhone (Messages/Notes) and tap it → opens Grow365 Preview on the group page; tapped while signed out, it opens after sign-in.
10. Journal, groups, Report and Block: write a journal entry; join a group; Report and Block are offered on a group post.
11. One Apple ID on both phones: sign in with the same Apple ID on the iPhone and the Pixel; both work and reach the same account.
12. Account deletion (do last, with a throwaway Apple account): delete the account in the app; it signs out; then on the iPhone, Settings → [your name] → Sign-In & Security → Sign in with Apple: Grow365 Preview is gone (token revoked).
Update 2026-12-11: the human has no iPhone at hand (it was borrowed). Indirect evidence only, not a pass of any checklist step: the iPhone's owner tried the TestFlight build, and on cloud dev the human can see the account they created and a new group with no password made from the iPhone, which the human joined from the Pixel. So on iOS, sign-up (method unknown), group creation and the cross-platform group data at least ran. The checklist above stays open. Step 2 is DEFERRED until the human has an iPhone again (they will say when); 6.1e stays AWAITING DEVICE CHECK. Meanwhile, steps 3 (PKCE S256) and 4 (D7 wording, needs the human's OK) don't need a phone.

### 2026-12-11 · Task 6.1e steps 3 and 4: PKCE S256 and D7 wording · DONE (Android emulator; iPhone in stage D)
Human: "yes, do both - before you do that, commit and push to github any changes" (pushed `7ef4712..e82fc96` first).
Changed:
- `src/lib/auth/webCrypto.ts` (new): `installWebCrypto()` adds `crypto.getRandomValues` and a SHA-256-only `crypto.subtle.digest` backed by expo-crypto (already in the build, so no new native code), only where the runtime lacks them. `getSupabase()` calls it before creating the client. Effect: browser sign-ins (Facebook, Apple on Android) send `code_challenge_method=s256` instead of `plain`. Without any `crypto`, supabase-js would also have made the verifier with Math.random; now it uses native secure random.
- `docs/DECISIONS.md` D7 (human's OK): "Known gap" now reads closed on Android (2026-12-10, c39b436), with PKCE S256 since 2026-12-11; the iPhone side stays for 6.1e stage D.
Proof:
- `src/lib/auth/__tests__/webCrypto.test.ts` (6 tests): fills getRandomValues and SHA-256 (the "abc" test vector), refuses other algorithms, keeps existing implementations, fills only what's missing; with `globalThis.crypto` removed, real supabase-js `signInWithOAuth` gives `plain` and the WebCrypto warning without the shim, and `s256` with a challenge equal to base64url(SHA-256(stored verifier)) with it. The module was missing before the change, so the suite failed.
- `npm run verify:fast` → 68 suites, 1229 passed (typecheck and lint clean); Prettier clean.
- Full `npm run e2e` (auth code changed; Pixel_10_Pro emulator, local stack, Metro 8081; `artifacts/logs/e2e-pkce.log`) → **24 passed, 2 failed** of 26. Both failures were stale local data, not the app: this morning's run had left Carol's seeded question hidden by the Moderation flow (`hidden_at` set, no reset since), so Groups discussion saw "No questions yet" and Moderation had no post to act on (screenshots `artifacts/maestro/2026-12-11_210210/{Groups discussion,Moderation}/screenshots/`). After `npx supabase db reset` (local): `npm run e2e -- --include-tags discussion,moderation` → 2/2 passed (`artifacts/logs/e2e-pkce-rerun.log`). Social sign-in and Terms passed in the full run.
Not verified: the authorize URL on a real phone (the unit test runs real supabase-js; the dev build shows no console output, see memory). It goes on the stage D iPhone list and the next Pixel session: Facebook and Apple (Android) sign-in still complete.
Next: 6.1e stays AWAITING DEVICE CHECK (iPhone checklist above, when the human has an iPhone).
Pixel check (2026-12-11, Grow365 Dev, `npm run start:cloud` over USB, cloud dev, code d3107c4): Apple sign-in (browser sheet, now S256) → **"apple sign in worked, took me to home"**. That confirms the S256 code exchange on a real phone. Facebook → Meta's page "App not active: this app is not accessible right now…". That comes from Meta before any redirect; Supabase had already accepted the S256 authorize request and forwarded to Facebook. So it isn't this change: the Meta app "Grow365 Dev" is restricted or the Facebook account has no app role (it worked on 2026-12-01). Follow-up (human): developers.facebook.com → Grow365 Dev: required actions or restriction banner, App roles, mode; then retry Facebook.
Update: the human sorted the Meta app; Facebook sign-in on the Pixel (S256) → **"facebook sign in worked, took me to home"**. Both browser sign-ins pass with S256 on Android.

### 2026-12-10 · UI refresh (overnight): sheets, confirm dialog, buttons and fields, Welcome, offer cards · DONE (Android; iPhone pending the Apple account)
Human: "make the app feel modern, especially look at the menus and dialogs … (e.g. when you have to enter the password when joining a group) … introduce appropriate opaque elements … don't over do it … another place … the login/welcome screen." No new dependencies (no expo-blur); tokens and `withAlpha` only.
Changed:
- `src/components/Sheet.tsx` (new): `SheetFrame` (rounded top, Android grabber, loading in the same host view), `SheetHeader` (icon badge or avatar, title, eyebrow, description), `SheetActions`, `IconBadge`. `(app)/_layout.tsx`: `sheetCornerRadius` 28 on every formSheet.
- Six sheets moved onto it: join password, group password, report (and its sent state), post actions (author avatar, quoted post, icon rows, Delete in its own danger card), member, study summary.
- `src/components/ConfirmDialog.tsx` (new) + `useConfirm()`: the app's own dialog (navy scrim at 55%, card settling in over 220 ms, a fade only with Reduce Motion, icon badge, stacked full-width buttons, red for destructive, Back or scrim tap cancels). Replaces all 16 `Alert.alert` calls (group info, journal, moderation, edit profile, reader bookmark, member and post sheets, group password).
- `Button`: press scale 0.97 (120 ms, none with Reduce Motion), pressed shade layer, soft-wash secondary, light-theme shadow on filled buttons, `block` and `icon` props. `TextField`: focus border and ring, eye icons for Show and Hide (labels unchanged).
- `WelcomeScreen`: brand-blue hero (radial halo and warm glow over a linear gradient), logo in a translucent ring, a rounded panel rising over the hero with the sign-in choices; one entrance sequence (none with Reduce Motion).
- `src/components/OfferCard.tsx` (new): Home's reminder offer and the group push offer (icon badge, faint primary wash). `Notice`: info icon and tint. `StudyLinkPicker`: book badge, turning chevron, options in a card with the chosen row tinted.
- Tests: `ConfirmDialog.test.tsx` (9), `OfferCardNotice.test.tsx` (2); dialog helpers in `src/test/confirmDialog.ts`; group discussion, journal, moderation, edit profile and reader tests now answer the in-app dialog. Maestro: `android:id/button1` and text taps replaced with `confirm-dialog-confirm` in 12 flows; new screenshots `confirm-dialog-light/dark` and `group-post-actions-dark`.
Proof:
- `npm run verify:fast` → 67 suites, 1221 passed (typecheck and lint clean).
- `npm run e2e` (run 3) → **12 passed, 0 failed, 14 not run**: Auth session, Change password, Delete account, Group push offer, Groups admins, Groups create, Groups discussion, Groups invites, Groups join, Groups picture, Health, Home passed. Then Claude Code stopped the emulator, Metro and the run because the PC ran low on memory; Journal was cut off mid-flow ("device offline") and the remaining 13 failed in milliseconds with no device. Not run: Journal, Launch, Bookmarks and My Studies, Moderation, Notifications, Password reset, Profile links, Profile, Reader, Sign up, Social sign-in and Terms, Reader spike, Streak, Themes.
- 2026-12-11 `npm run e2e` (run 4, after `npx supabase db reset` and `docker start supabase_edge_runtime_grow365`; Pixel_10_Pro emulator, local Metro) → **23 passed, 3 failed** of 26. The 3 failures were the PC running out of memory, not the app: Auth session (the app fell back to the launcher mid sign-in, first flow on a cold emulator), Journal (the tap on `reader-journal` took 6.3 s, past the bars' 5 s auto-hide) and Social sign-in and Terms (its helper could not start the Supabase CLI: Windows exit 0xC0000142, out of resources). Claude Code's memory guard also stopped the shell wrappers mid-run; the runner itself carried on. Re-run on their own: `npm run e2e -- --include-tags journal,social` → 2/2 passed; `npm run e2e:smoke` → 3/3 passed (Auth session, Health, Launch). Every flow has now passed on this code.
- 2026-12-11 `npm run verify:fast` → 67 suites, 1221 passed (typecheck and lint clean).
- Screenshots checked (2026-12-11): auth-welcome-light/dark, journal-editor-from-reader-light/dark, moderation-queue-light/dark.
- Earlier runs, not counted: run 1 hit a stale local seed (studies ended 6 December, so no "today") and a stopped edge runtime (Delete account); fixed with `npx supabase db reset` (local) and `docker start supabase_edge_runtime_grow365`. Run 2 failed every flow in milliseconds because run 1's `maestro test` java was still holding the device; stopped it, smoke passed (3/3).
- Screenshots checked: confirm-dialog-dark (red Block, Cancel, badge, scrim over the post sheet), group-post-actions-light, join-wrong-dark (lock badge, error, full-width buttons), group-push-offer-light/dark (offer card), group-compose-light (picker with today's study). Earlier, on the emulator by hand: welcome-light/dark, join sheet, sign-in fields.
Device check (human):
1. Groups → a group with a password → Join: rounded sheet with grabber and lock badge; a wrong password shows the error. [ ] iPhone [x] Android
2. In a group, the ••• on someone's post → Block: the dialog appears over the sheet, Cancel and Back close it, Block works. [ ] iPhone [x] Android
3. Sign out → Welcome: blue hero, logo ring, panel; motion is smooth; with Reduce Motion on it appears without movement. [ ] iPhone [x] Android
4. Buttons press down slightly; text fields show a blue ring when focused. [ ] iPhone [x] Android
Device result (2026-12-11): the human ran checks 1–4 on the Pixel (dev build, cloud dev Metro): all good. iPhone not checked (no Apple account yet).
Not verified / risks: the 14 flows above (Journal, Reader and Moderation use the new dialog; Sign up and Themes cover Welcome). iOS not run: the dialog is an RN Modal shown from a formSheet (iOS presents it from the sheet), the native grabber plus our corner radius, and gradients. On Android the native header above a sheet greys in dark theme; that is the platform's sheet dim and was there before.
Follow-up: the reader flows' tap-after-show (`subflows/show-reader-bars.yaml`) can miss the 5 s auto-hide when the emulator is slow; it passed on re-run, but a longer hide delay in e2e builds would steady it.
Next: iPhone checks 1–4 once the Apple account and a device are available; otherwise back to the paused 6.1e stages.

### 2026-12-10 · D7 gap fix: Android Apple sign-ins store Apple's refresh token for revoking at deletion · DONE (Android; Pixel check passed)
Human: "yes go ahead" (plan: app hands the token to apple-token, server checks it with Apple, delete-account revokes it), added the `APPLE_SERVICES_ID` secret on cloud dev, and OK'd deploying `apple-token`.
Changed:
- `src/features/auth/api/socialSignIn.ts`: after the browser sign-in, for Apple only, a non-empty `session.provider_refresh_token` goes to `apple-token` as `{ refreshToken }`; best effort, never logged.
- `supabase/functions/_shared/apple.ts`: `servicesId` from the optional `APPLE_SERVICES_ID` (format-checked); `checkRefreshToken()` uses the token once with Apple (`grant_type=refresh_token`) and returns the ID token's `sub`.
- `supabase/functions/apple-token/handler.ts`: second body kind `{ refreshToken }`; client ID always the Services ID from the secret (never the request); caller must have an Apple identity and Apple's `sub` must match it; stored with the Services ID. Mixed bodies → `INVALID_INPUT`; no Services ID → `APPLE_NOT_CONFIGURED`. iPhone path unchanged.
- `delete-account`: no change (revokes with the stored client ID); new test for a Services ID token.
- Tests: Jest 4 new (token sent for Apple only, nothing without a token, never Facebook's, a failed call doesn't stop sign-in) + `fakeSupabase.emitAuth`; Deno: config, `checkRefreshToken` (success and 5 failure replies), handler (stores; other Apple ID 403; no Apple identity 403 before Apple; no session 401; not configured 503; Apple refusal 502; 8 malformed or mixed bodies 422; iPhone path works without the Services ID), delete-account revoke with the Services ID.
- Docs: SPEC `apple-token` contract; SETUP Apple step 6 and the secrets table (`APPLE_SERVICES_ID`).
Proof:
- Tests first: the new Jest and Deno tests failed before the code (2 Jest failures; Deno type errors for the missing function and field).
- `npm run verify:fast` → 65 suites, 1210 passed; `npm run test:functions` → `deno check` clean, 165 passed. After the verifier's test-gap notes: `apple-token` Deno 18 passed, social sign-in Jest 42 passed (adds: `{ refreshToken, clientId }`, empty and null tokens, iPhone path without `APPLE_SERVICES_ID`, sign-in finishes after the hand-off).
- `verifier` subagent: code, security and tests PASS (no way to store a token against another account or Apple ID; client ID not choosable; nothing logged or returned; bounds; sign-in and deletion fail safe; no iPhone regression). FAIL only because this PROGRESS entry wasn't written yet (fixed here). Its other notes: DECISIONS D7's "Known gap" sentence is out of date (needs the human's OK to update); one token row per person, so someone who signs in with Apple on both an iPhone and Android keeps only the latest token (whether revoking one ends the other in the grouped App ID is unproven); Apple may throttle refresh-token checks done more than about once a day (fails safe: nothing stored).
- Cloud dev (the human's OK): `supabase functions deploy apple-token --yes` → deployed to Grow365-data (the CLI labels the hosted project "production"; it is the dev project `.env.cloud` points at). `APPLE_SERVICES_ID` set by the human.
Device check (human, Pixel, Grow365 Dev on `npm run start:cloud`):
1. account.apple.com → Sign-In and Security → Sign in with Apple: Grow365 is listed (from the earlier test sign-ins).
2. On the Pixel: Continue with Apple → signed in (Terms if asked).
3. Profile → Delete account → the Welcome screen says the account was deleted.
4. Refresh account.apple.com: Grow365 is gone from the list.
- **Pixel (human): "step 4 passes"**: after an Apple sign-in on Android and deleting the account, Grow365 is gone from the Apple ID's Sign in with Apple list. So Apple's refresh grant does return an ID token for the Services ID, `apple-token` stored the token, and `delete-account` revoked it with Apple.
Not verified: an Apple ID used on both an iPhone and Android (one stored token per person; check in the iPhone session, 6.1e stage D). DECISIONS D7's "Known gap" sentence is now out of date; updating it waits for the human's OK.

### 2026-12-10 · D7 gap probe: does Supabase give the app Apple's tokens on Android? · YES (fix proposed, not started)
Human: asked what the deletion gap is, then "yes, set up the test".
Method: a temporary, uncommitted dev-only probe in `signInInBrowser` (`socialSignIn.ts`) after `exchangeCodeForSession`, reporting only yes/no for `session.provider_token` and `session.provider_refresh_token` (never the values); Metro on cloud dev (`npm run start:cloud`).
Result (human, Pixel, Grow365 Dev, Apple sign-in): **"access token: yes, refresh token: yes"**. Supabase's PKCE exchange returns Apple's refresh token (issued to the Services ID `net.grow365.app.dev.signin`), so accounts made on Android can be revoked at deletion like iPhone ones.
Cleanup: probe removed (`git checkout` of the file; `git status` clean), Metro stopped (its leftover node process on 8081 too; port free).
Found on the way:
- App `console.log`/`console.warn` lines from the Pixel did not reach the Metro terminal (only a supabase-js warning did), so the probe was shown with `Alert` instead.
- For 6.2: supabase-js on the phone warns "WebCrypto API is not supported. Code challenge method will default to use plain instead of sha256": the browser flows (Apple and Facebook on Android) use PKCE `plain`, not `S256`. Sign-in works; S256 is the recommended method. Follow-up: give supabase-js a `crypto.subtle.digest` (e.g. through expo-crypto) and check the authorize URL says `code_challenge_method=s256`.
Next: the human decides whether to build the fix (plan given in chat).

### 2026-12-10 · Task 6.1e stage C: Apple sign-in set up; works on Android · DONE (stage C) · iPhone parts wait for stage B/D
Human: did SETUP §4b Apple steps 1–6 (App IDs `net.grow365.app` primary with `.dev`/`.preview` grouped, Sign in with Apple key, Services ID `net.grow365.app.dev.signin`, client secret from `scripts/apple-client-secret.js`, Supabase Apple provider, the four `APPLE_*` function secrets).
Proof:
- Cloud dev `GET /auth/v1/settings` → `external.apple: true` (google and facebook still true).
- Cloud dev `GET /auth/v1/authorize?provider=apple&redirect_to=grow365-dev://auth/callback` → 302 to `appleid.apple.com/auth/authorize` with `client_id=net.grow365.app.dev.signin` and Supabase's `/auth/v1/callback` as `redirect_uri`.
- **Pixel (human): "it works, signed in with apple on the pixel"**: Continue with Apple → Apple's page in the browser sheet → signed in to the app. No new build was needed (browser flow, no native change).
- Pixel (human, later the same day): signed in a second time with no Terms screen (the existing account opened); deleted the account from Profile ("i think works"). Confirmed: a fresh Apple sign-in then asked for the Terms again, so the old account was gone and a new one was made. (No Apple token was stored for it, so nothing was revoked at Apple: the D7 gap below.)
Not verified: native Sign in with Apple and `apple-token` on an iPhone (stage D); the `APPLE_*` function secrets are only exercised by an iPhone sign-in or deleting an iPhone-made Apple account.
Follow-up (D7 known gap): accounts made with Apple on Android store no Apple token, so deleting one can't revoke Apple's access. Supabase's PKCE exchange may return `provider_refresh_token` for Apple; if it does, the app can hand it to the server at sign-in (with the Services ID as client ID) and close the gap. Proposed to the human as a small task; not started.
Reminder for the human: the client secret expires 180 days after it was made (around 2027-06-08); a calendar reminder a week before.

### 2026-12-10 · Task 6.1e stage C: Google iOS client IDs · DONE (app side) · Apple steps still with the human
Human: made the two Google iOS OAuth clients (`net.grow365.app.dev`, `net.grow365.app.preview`) in the same Google project as the Web client, added them to Supabase's Google Client IDs, and sent the IDs (public).
Changed:
- `.env.cloud` (gitignored): `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` = the dev iOS client.
- EAS environment variables (human's OK, plain text): `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` in development (dev client) and preview (preview client); `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` copied from `.env.cloud` into preview (iPhones need both IDs, so EAS preview builds, such as the 1.4.0 Appetize build, had no Google button).
Proof:
- Both IDs match the app's client-ID pattern; `APP_VARIANT=development` + `.env.cloud` → `expo config` resolves bundle `net.grow365.app.dev` with `react-native-nitro-google-signin` and `iosUrlScheme` `com.googleusercontent.apps.<dev client>`.
- `eas env:list`: development has `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`; preview has `APP_ENV`, `GOOGLE_IOS_CLIENT_ID`, `GOOGLE_WEB_CLIENT_ID`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`.
Found for 6.5 (not changed): the EAS **production** environment has `EXPO_PUBLIC_SUPABASE_ANON_KEY` (the app reads `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) and no `EXPO_PUBLIC_APP_ENV`, so a production build today would open on "This build is missing its settings". The development environment holds only the iOS client ID, which is fine: dev builds take their JS settings from Metro (`npm run start:cloud`), and only the native URL scheme comes from EAS.
Not verified: Google sign-in on an iPhone (needs the stage B build and an iPhone or the simulator).
Next (human): SETUP §4b Apple steps 1–7.

### 2026-12-10 · Task 6.1e iOS catch-up, stage C (Apple and Google setup) · AWAITING human (Apple portal, Google console, Supabase dashboard)
Human: "yes, start stage C" (no iPhone needed for it).
Changed:
- `scripts/apple-client-secret.js` (+ `.d.ts`): makes the Supabase Apple provider's client-secret JWT on this PC (ES256, raw r||s signature, `iss` Team ID, `sub` Services ID, `aud` appleid.apple.com, at most 180 days). The `.p8` never leaves the PC; only the JWT goes to stdout, so `| Set-Clipboard` puts it straight on the clipboard. Refuses bad Team/Key/Services IDs, more than 180 days, and non-P-256 keys, without echoing key text. Run with `node`, not npm (npm's banner would go to the clipboard).
- `docs/SETUP.md` §4b Apple rewritten as numbered steps: App IDs `net.grow365.app` (primary for Sign in with Apple, push on) with `.dev` and `.preview` grouped under it, so one key covers all three; key; Services ID `net.grow365.app.dev.signin`; the script; Supabase Apple provider (Client IDs: Services ID, `.dev`, `.preview`); function secrets typed into the dashboard by the human; a Pixel check. Google step 4: two iOS clients (dev and preview), one per EAS environment, both added to Supabase's Google Client IDs.
Proof:
- `npx jest src/__tests__/apple-client-secret-script.test.ts` → failed first (module missing), then 7 passed: claims and header, the signature verifies with the matching public key, 180-day cap, ID checks, RSA and garbage keys refused without echo, flag parsing.
- Real command with a throwaway P-256 key in the scratchpad: exit 0, stdout is only the 3-part JWT (314 bytes, no newline), expiry on stderr; a missing key file → "Could not open the key file", exit 1. Through PowerShell `| Set-Clipboard`: 314 characters, 3 parts, no trailing newline (the very first try read back an empty clipboard; a re-run was clean, so the steps say to check the paste). Test keys deleted, clipboard cleared.
- `npm run verify:fast` → 65 suites, 1206 tests passed.
Not verified: nothing on Apple's or Google's side yet (human steps); whether Supabase returns Apple's refresh token in the Android browser flow (would close the D7 revoke gap) is checked during the Pixel test.
Next (human): SETUP §4b Apple steps 1–7 and Google step 4; then send Claude the two Google iOS client IDs (public) for `.env.cloud` and the EAS environments (Claude asks before any `eas env` command).

### 2026-12-10 · Task 6.1e iOS catch-up · STARTED: stage A waits on the human
Human: "i've got my apple developer account ready now, let's start and check from the beginning what we need to do get the app ready for apple". Answers: the account is the **ministry organisation** (D14 unchanged); the Expo project **stays on the personal account** until before 6.4 (as D14 already plans).
Reviewed: PLAN (every iOS `BLOCKED`), SETUP §1/§3/§4b, STORE_COMPLIANCE, DECISIONS D1/D4/D7/D14, `app.config.ts`, `eas.json`.
Found:
- `app.config.ts` is ready for iOS identity (`.dev`/`.preview`/production bundle IDs, `usesAppleSignIn`, camera and photo texts, no microphone, no Face ID text).
- Export compliance: `ios.config.usesNonExemptEncryption` is unset. Not set to `false` on purpose: `src/lib/auth/encryptedStorage.ts` encrypts the session with AES-256-GCM (`@noble/ciphers`), not only Apple's HTTPS, so whether it is exempt is the ministry's legal answer (stage E). Until then App Store Connect asks on each TestFlight build. Dev builds don't need it.
- `.env.cloud` has no `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, so iPhones won't show the Google button until stage C.
- Icons are still placeholders (needed before the App Store, not for TestFlight).
- `eas whoami`: signed in as `nadunchandrabahu` (Owner). EAS CLI 27.11.0.
- The 0.7 spike screen is already gone from `src/app/`; the iPhone reader check runs on the real reader screen.
Plan: PLAN 6.1e stages A–E.
Next (human, stage A): Team ID and your role; the iPhone's iOS version; `eas device:create` and Developer Mode.
Update (same day): the human has no iPhone at hand (can borrow a friend's). `eas simulator:availability` → `available: false` for the `nadunchandrabahu` account (EAS cloud simulator not enabled). Options given: Appetize simulator for most checks now; stage C needs no iPhone; a borrowed iPhone through TestFlight (no device registration or Developer Mode) for the real-device-only checks. Waiting on the human's choice.

---

### 2026-12-04 · Test build 1.4.0 (versionCode 3): APK and iOS simulator build for Appetize · DONE
Human: "make the next version and the apk file and the file i can upload to appetize.io". Recipe and log: `docs/TEST_BUILDS.md`.
Changed: `app.config.ts` version 1.4.0, versionCode 3; `docs/TEST_BUILDS.md` log rows and next version (1.6.0, versionCode 4).
Proof:
- Cloud dev already has every migration in this build (`20261203190822_profile_themes_olive_retro.sql` was pushed on 2026-12-04, 25 of 25).
- `npm run verify:fast` → 64 suites, 1199 tests passed (the Stop hook's own run timed out at 280 s while Gradle was building; the rerun passed).
- APK: `APP_VARIANT=preview` prebuild, `gradlew assembleRelease` with `.env.cloud` → BUILD SUCCESSFUL. `aapt`: `net.grow365.app.preview`, versionName 1.4.0, versionCode 3, label "Grow365 Preview". `apksigner verify` exit 0, SHA-1 5E:8F:16:06:…:F6:25 (the expected key). The JS bundle contains the cloud dev URL, and no `10.0.2.2` or `:54321`.
- Installed on the Pixel 10 Pro emulator (API 36.1): installed, launched, no crash; Welcome screen: `artifacts/screens/preview-1.4.0-launch.png`.
- iOS: `eas build --profile ios-simulator --platform ios` → build `c647d17f` FINISHED. Info.plist: `net.grow365.app.preview`, 1.4.0, platform iphonesimulator, "Grow365 Preview". The bundle has the cloud dev URL and no local addresses. File: `artifacts/ios/grow365-preview-ios-simulator-1.4.0.tar.gz`.
- `android/` regenerated for development afterwards (`net.grow365.app.dev`).
Notes:
- The `Medium_Phone_API_37.0` emulator can't start: its system image (android-37.0) isn't installed. `Pixel_10_Pro` works. The emulator needs `ANDROID_SDK_ROOT` set when started from a shell.
- Testers still on 1.2.0 can't load a profile that picked Olive or Retro on 1.4.0, so anyone who shares an account across versions should update.
Human: upload the `.tar.gz` on Appetize as a new version of the existing app, so the link stays the same.

### 2026-12-04 · Full-screen reading in the reader (human's request, outside the PLAN tasks) · AWAITING DEVICE CHECK (taps confirmed on the Pixel)
Human: "if the user taps on the reader, then the title, and the bottom bar with the two buttons need to slide up and slide down … kind of like a fullscreen mode … when the user taps again … slide them out also if the user hasn't tapped anything for 5 seconds".
Changed:
- `reader/lib/pageScripts.ts`: `TAP_SCRIPT`, a second injected script (passive touch listeners only; the page is not changed) that posts `{"type":"tap"}` for a quick single touch on the page. Not counted: drags and scrolls, long presses, two fingers, touches on the page's links, buttons and fields, text selection, and double taps (it waits 260 ms for a second tap). Injected with the content script as `READER_SCRIPTS`; `messages.ts` accepts `tap`, only from the study page.
- `reader/hooks/useImmersive.ts`: hide/show on tap; auto-hide after 5 s with nothing pressed (touching the bars restarts it); only while the page shows and the reader is in front; never with a screen reader on. `useFullScreenHint`: "Tap the page to show the buttons" the first two times (a counter in AsyncStorage).
- `StudyReaderScreen.tsx`: the native header is replaced by the app's own (back, title), so it can slide. The WebView fills the screen and never resizes; the header and reading bar float over it and slide off by their own height (340 ms out, 280 ms in, iOS sheet curve, UI thread), with the status bar hidden in full screen. Reduce Motion: a fade. Hidden bars are out of reach and hidden from screen readers. `(app)/_layout.tsx`: no native header on the reader route.
- e2e: `subflows/show-reader-bars.yaml` taps the page if the bars have gone; Journal and Library use it before tapping the bar; Reader checks the bars go after 5 s and come back on a tap (screenshots `reader-fullscreen-light`, `reader-bars-back-light`).
- SPEC §7 updated.
Proof:
- `npm run verify:fast` → 64 suites, 1192 tests passed (new: tap script against a fake page, the tap message, auto-hide at 5 s and not while opening, tap toggles, taps from another page ignored, touching the bars restarts the 5 s, never with a screen reader, the hint twice only, Back).
- e2e Reader/Journal/Library: NOT RUN YET (the emulator was busy with the groups run; pushed at the human's request to try on the phone).
- **Pixel report (human, 2026-12-04): taps didn't bring the bars back; only the timer worked.** Found on the emulator through the WebView's DevTools: the page's script did post `{"type":"tap"}`, but Android names a message's sender by its origin alone (`https://new.express.adobe.com`), and the screen only accepted the study's full URL, so every message was dropped (the first-content signal too, so the page was only revealed at `onLoadEnd`). Fix: `isMessageFromStudy` in `navigation.ts` accepts the full study URL or the study's own https origin with nothing after it; other sites, other paths, http, user info, blank and data pages are refused (unit tests). Checked on the emulator: a tap brings the bars back, the next sends them away. **The human confirmed on the Pixel: "works well".**
- Bookmark: the 5 s kept running while the "Remove bookmark?" dialog was open, so after choosing, the bar was gone and the change couldn't be seen. Now the choice (Keep or Remove) and the save finishing each restart the 5 s (unit test: bookmarking 4 s in keeps the bar 4 s later).
- e2e: Reader (with the full-screen checks: bars gone after 5 s, back on a tap; screenshots `reader-fullscreen-light`, `reader-bars-back-light` checked), Journal, and Bookmarks and My Studies → passed. On this emulator Maestro takes 2–4 s per step on the study page (reading the WebView's tree), longer than the bars' 5 s, so `show-reader-bars` now waits for the page, hides the bars if showing, brings them back fresh, and the bar taps use a short `waitToSettleTimeoutMs`; Library brings the bars back before each bookmark check. Also fixed a weak check: `visible: Remove bookmark?` was a regex that matched the button's own label ("Remove bookmar" + optional "k"); now `Remove bookmark\?`, the dialog's title.
- `npm run verify:fast` → 64 suites, 1199 tests passed.
Device check (human, Pixel):
1. Open a study and wait: about 5 s after the page shows, the title bar slides up and the buttons slide down, the status bar goes, and the page fills the screen. The first two times a note says how to bring them back.
2. Tap the page: both slide back; tap again: they go. Smooth, nothing jumps or reflows.
3. Scroll, pinch, double-tap and long-press the page: the bars don't toggle. Tap a link in the study: it opens as before.
4. Hold a finger on the bar for a while: it doesn't slide away under you. Back and the swipe back both work.
5. With TalkBack on, the bars stay.
Not verified / risks: iPhone (blocked on the Apple account); how Adobe's own scripts react to the touches; the hidden status bar on Android with edge-to-edge.

---

### 2026-12-04 · Discover shows only groups to join (human's request, outside the PLAN tasks) · AWAITING DEVICE CHECK
Human: "in the discover groups page, don't show groups that the user is already a part of or has joined, it only has to be for new groups the user is not a part of".
Changed:
- `groups/api/groups.ts`: Discover's query embeds the caller's own membership (`me:group_members!left(user_id)`, `me.user_id = caller`) and keeps groups where there is none (`me is null`). Done on the server so each page of 30 is full and the empty state is honest. No migration: group_members RLS already shows the caller's own rows. Checked by hand against the local stack as Alice: 3 groups in all, 1 hers, the query returned the other 2.
- `GroupsScreen.tsx`: also drops a group joined since Discover loaded (until the refetch the join starts arrives). Empty Discover says "No new groups to join" when the person is in some group ("No groups yet" otherwise); a search with no match adds "Groups you're in are under My groups."
- `GroupTile.tsx`: the "Joined" mark is gone (nothing joined shows in Discover); "You started this group" and "You're an admin" stay in My groups.
- e2e: `groups-create` now checks that searching Discover for your new group finds nothing and opens it from My groups; `groups-join` checks the joined group leaves Discover.
- SPEC §2 and the groups rules updated.
Proof:
- `npm run verify:fast` → 64 suites, 1175 tests passed (new: Discover asks the server without the caller's groups; a just-joined group is dropped; "No new groups to join"; the My groups hint on no match).
- e2e groups (`--include-tags groups`, local stack reset first) → Group push offer, Groups admins, Groups create (searching Discover for your own new group finds nothing and points to My groups), Groups discussion, Groups invites, Groups join (a joined group leaves Discover) passed. Groups picture failed at `addMedia`: about 32 copies of `avatar-test-photo.png` from earlier runs filled the emulator's limit for one name ("Failed to build unique file", device log). Cleared them; `scripts/e2e.js` now deletes those test pictures from the emulator before each run (`clearTestMediaArgs`, unit-tested). Groups picture then passed.
Device check (human, Pixel): 1. Groups → Discover: none of your groups show. 2. Join one there, go back: it's gone from Discover and in My groups.
Not verified / risks: cloud dev needs no change (PostgREST query only).

---

### 2026-12-04 · Read more and Group info as pills; Olive and Retro themes (human's request, outside the PLAN tasks) · AWAITING DEVICE CHECK
Human: "the look of the "more" button on the home page bible study cards. and the look of the "group info" button on a group page. make them look more modern, stylish … let's also have two new themes: Olive and Retro, - make them cool!"
Changed:
- `src/components/PillButton.tsx` (new): a small secondary action as a soft pill, a light wash of the theme's primary with the label and an icon in its link colour, a hairline edge. Press: scale 0.95 and a deeper wash, 140 ms on the UI thread (wash only with Reduce Motion). 34 pt tall, hit slop to 48.
- Home cards: More is now a "Read more ›" pill at the card's foot on the right (was a plain blue "More" on the left). Same testID and label.
- Group page header: Group info is a pill with an info mark (was plain blue text). Same testID, role and label.
- Themes: **Olive** (light: sage pages `#EEF0E2`, near-white cards, deep olive ink and headings, olive buttons and links `#4A5E1C`, the brand orange for highlights, covers fade to deep olive, olive picture panels) and **Retro** (dark: espresso pages `#241911`, parchment text, mustard headings `#F2C14E`, teal buttons and links `#7FD1BE`, the brand orange, rust picture panels). New palette entries in `tokens.ts` with their ratios; every pair passes the contrast rules in `themes.test.ts`.
- `Theme.scheme` (light or dark): Apple's button follows it instead of the theme's name, so Retro gets the white Apple button like Dark.
- Appearance lists six options; Olive and Retro have previews and descriptions.
- `profile.ts`: a theme this version doesn't know reads as System, so an older app still loads a profile saved with Olive or Retro by a newer one. (Older installs such as test APK 1.2.0 don't have this; their profile would fail to load if the account picked Olive or Retro on a newer build.)
- Migration `20261203190822_profile_themes_olive_retro.sql`: `profiles.theme` accepts `olive` and `retro`; anything else is still refused. pgTAP: Olive and Retro accepted.
- SPEC R12 and §8 updated.
- Cloud dev (standing OK): `db push --remote --dry-run` listed only `20261203190822_profile_themes_olive_retro.sql`, then pushed with `--yes`; `migration list --remote` matches (25 of 25). This migration must never be edited now.
Proof:
- `npm run verify:fast` → typecheck and lint clean; 64 suites, 1171 tests passed (new: Olive and Retro applied and saved, an unknown account theme reads as System, the scheme/status bar/Apple button rules, contrast for every pair in both new themes, Read more label).
- `npm run test:db` → 27 files, 1058 tests passed (Olive and Retro accepted; 'neon' still refused).
- e2e (`--include-tags theme,home,admins,smoke -e METRO_URL=http://10.0.2.2:8082`) → 6/6 passed (Auth session, Groups admins, Health, Home, Launch, Themes); Home again after the wash fix → passed. A first try without `METRO_URL` loaded the human's cloud Metro and failed at sign-in on every flow (nothing written); a `db reset` of the local stack was done along the way, not needed.
- Screenshots checked: `theme-olive-{home,journal,groups}`, `appearance-olive`, `theme-retro-{home,journal,groups}`, `appearance-retro` (readable, olive/teal buttons, orange chip, rust and olive panels), `home-today-light`/`-dark` (Read more pill bottom-right), and an ad hoc shot of a group header in light (Group info pill; the emulator's dark toggle didn't change Alice's theme there).
- Found by measuring screenshot pixels: a colour transition on the pill settled at about half the wash after a re-render. The pressed wash is now a separate layer that only fades; re-measured at exactly 10% before and after.
Device check (human, Pixel, Metro restarted or app reloaded):
1. Home: a card whose summary is cut shows "Read more ›" as a soft pill bottom-right; pressing it settles and opens the summary sheet.
2. A group: the header shows "ⓘ Group info" as a pill; it opens Group info.
3. Profile → Appearance: pick Olive, look round Home, Journal, Groups and a group; then Retro the same. Text easy to read, nothing in the old blue where it looks wrong. Pick your usual theme again after.
Not verified / risks: iPhone not checked (blocked on the Apple account); on iOS 26 a header button may get the system's glass capsule around the pill, which could look doubled. Feel of the press needs the phone.
Next: the human's device check, then commit.

---

### 2026-12-03 · Groups as tiles, and a UI pass over the other screens (human's request, outside the PLAN tasks) · AWAITING DEVICE CHECK
Human: "let's improve the look of the "my groups" page and "discover" groups pages … bigger tiles, 2 columns … fluid animations", then "just go through all the screens, improve the ui, where you think it is appropriate".
Changed:
- `groups/components/GroupTile.tsx` (new; replaces `GroupRow` in both lists): a card with the group's picture on top (4:3) or its first letter on a brand-blue panel (the angle of light varies per group), a lock disc on the picture for password groups, then the name, two lines of description, the member count with an icon and the person's place in the group. Two across on a phone, three from 720 pt. Press: a small settle (scale 0.97, 160 ms, UI thread); the first six tiles rise in one after another (260 ms, 40 ms apart; fade only with Reduce Motion). Skeleton tiles while loading. Labels and testIDs unchanged.
- Discover's search: one slim rounded field with a magnifier, a Clear search button once something is typed, and a primary-coloured edge while typing (was a labelled form field).
- `src/components/InfoList.tsx`: the settings-style cards moved here from groups (groups re-exports them); rows can show an outward arrow for browser pages and take a hint.
- Profile: rows grouped into titled cards with icons, Account (Edit profile, Change password, Moderation with the open count on the right), Settings (Appearance, Notifications), About (Privacy, Terms, Help, outward arrow + "Opens in your browser"), then Sign out and, apart, Delete account in red. Was a stack of separate grey pills.
- Member sheet (a person in a group): the actions as icon rows in cards, Report and Block, then Make admin and Make owner, then Remove from group in red on its own (was five same-weight buttons).
- My Studies: the no-cover thumbnail is the brand panel with a book (was a small orange dash), and why a study is kept shows as chips with icons (Bookmarked, journal entries, group posts).
- Kept as they are after review: Home, the reader, Journal entries and editor, sign-in and sign-up, Appearance, Delete account, compose, report, moderation queue and invite (already clear and consistent).
Proof:
- `npm run verify:fast` → 64 suites, 1097 passed (new: tile grid sizing, Clear search, Profile sections and browser hints; My Studies' reasons checked per chip).
- Groups flows on the tiles (emulator, local stack, Metro 8082), `npm run e2e -- --include-tags groups,smoke`: Auth session, Group push offer, Groups admins, create, discussion, invites, join and picture → 8 passed, 0 failed, then Claude Code stopped the run for low PC memory before the rest of smoke (`artifacts/logs/e2e-groups-tiles.log`).
- Screenshots checked: `groups-discover-light`/`-dark` (tiles, lock disc, two across), `groups-mine-joined-light`.; after the UI pass, `profile-links-light`/`-dark` (Account / Settings / About cards with icons, outward arrows), `profile-moderation-light` (Moderation with "4 open reports" on the right), `member-sheet-admin-light` (icon rows, Remove from group in red), `library-light` (brand panel with a book, Bookmarked chip), `theme-dark-groups`.
- UI pass flows, `npm run e2e -- --include-tags profile,library,admins,moderation,notifications,theme,smoke` → **12/12 passed** (Auth session, Delete account, Group push offer, Groups admins, Health, Launch, Bookmarks and My Studies, Moderation, Notifications, Profile links, Profile, Themes; `artifacts/logs/e2e-ui-pass.log`).
Device check (human):
1. Groups tab: tiles two across; they rise in when the tab opens, settle when pressed; a group with a picture shows it on its tile.   [ ] Android  [ ] iPhone
2. Discover: type in the search, then tap the × to clear it.   [ ] Android  [ ] iPhone
3. Profile: the Account / Settings / About cards; Privacy opens the browser.   [ ] Android  [ ] iPhone
4. In a group you own, tap a member: the actions as rows, Remove from group in red.   [ ] Android  [ ] iPhone
Not verified / risks: motion feel; Group tiles with long names at the largest text size (two lines then cut).

### 2026-12-03 · Home day ruler, and the reader bar's buttons swapped (human's request, outside the PLAN tasks) · RULER ROLLED BACK; SWAP AWAITING DEVICE CHECK
Human: "move the bookmark button to the right and write a journal button to the left … on the home screen above the carousel … a slider that shows which day of the year this bible study belongs to … before you do this push to git so we can try different looks". Pushed first: `5334865` (1.2.0 test build) and `283c52e` (reader opening screen), `2bd7e27..283c52e`. The Ralph loop for the reader was cancelled, since this request replaces it.
Changed:
- Reader bar: Write in journal on the left, Bookmark on the right.
- `src/features/home/components/DayRuler.tsx` (new), placed above the cards in `StudyCarousel.tsx`: "Day 337 of 365" for the card in the middle, from the study's own date, over a ruler of days that slides under a fixed orange marker as the cards are swiped (UI thread, follows the finger). Days of the year already reached are in the primary colour, later ones faint; a month's first day is a tall tick named under it (a new year by its number), Sundays a little taller. The number rolls like a counter (earlier days come from above), cross-fading only with Reduce Motion. Tap left or right of the marker, or drag the ruler, to move a day; screen readers get an adjustable "Day of the year" slider with the full date.
- `src/lib/dates.ts`: `yearDay` (leap years, century rule) and `calendarMark` (weekday, day, short month, year).
Proof:
- `npm run verify:fast` → 64 suites, 1111 passed (new: `yearDay` 11 and `calendarMark` 1 in `dates.test.ts`; 6 ruler tests in `HomeScreen.test.tsx`: today's value, following a swipe, adjust actions with the ends, taps, drags, the year change).
- Maestro (emulator, local stack, Metro 8082): `.maestro/home.yaml` → passed (the two slow-drag steps now start on the cards' lower half, since the ruler sits where they began; a new step drags the ruler right → Yesterday). `npm run e2e -- --include-tags reader,smoke` → 4/4 passed (Auth session, Health, Launch, Reader; `artifacts/logs/e2e-day-ruler.log`).
- Screenshots checked: `home-today-light`/`-dark` (Day 337 of 365, Dec named, reached days in blue/sky, orange marker), `home-ruler-yesterday-light` (Day 336 after dragging the ruler), `reader-page-light` (Write in journal left, Bookmark right).
Device check (human):
1. Swipe the cards slowly: the ruler slides with your finger and the day number rolls to the next one, nothing jumping.   [ ] Android  [ ] iPhone
2. Tap left of the orange marker → yesterday's card; drag the ruler left → the next day.   [ ] Android  [ ] iPhone
3. Reader: Write in journal is on the left, Bookmark on the right.   [ ] Android  [ ] iPhone
Not verified / risks: the motion feel; a drag on the ruler moves one day when the finger lifts (it doesn't track the finger: that needs the gesture handler's root view, an app-wide change); TalkBack's adjust gesture on a real phone.
Rolled back the same day (human: "we need to roll back on that change"): the day ruler is off `main` and kept on the local branch `experiment/home-day-ruler` (`a0ecfb1`, not pushed) in case it comes back; the reader bar's swap (Write in journal left, Bookmark right) stays on `main`.

### 2026-12-03 · Reader opening screen and reading bar (human's request, outside the PLAN tasks) · AWAITING DEVICE CHECK
Human: "improve on the user interface especially the look of the interface when a user presses on the bible study and there is a loading screen … use the app logo there, change the bookmark and journal buttons, position, look, feel, animations" (Ralph loop, up to 5 rounds).
Changed (`src/features/reader/components/StudyReaderScreen.tsx`):
- Opening screen (replaces the cream card and spinner): the cover photo fills the screen under a navy fade (≥ 0.78 navy behind the text, cream ≥ 7:1 as on Home); without a cover, the brand blue. In the middle: the app logo (settles in, 420 ms), the title and scripture, and a short orange line travelling along a faint track (the loading indicator; still with Reduce Motion), "Opening the study…". The header takes the same colour with a cream Back and no title while opening, and the status bar turns light. One opening screen from the tap until the page paints (it no longer restarts when the server answers); it fades out in 260 ms.
- Reading bar (replaces the header's bookmark icon and "Journal" link, so the header title has the full width): two pills at the foot, within thumb reach. **Bookmark** / **Bookmarked** (tonal pill; set = orange wash with the text orange, the icon settles in 220 ms) and **Write in journal** (primary pill). Usable while the page loads, in the opening screen's dark colours (cream journal pill), turning to the theme's as the page appears. Rises in once the study opens; press feedback (scale 0.97, 200 ms) on the UI thread. Labels, testIDs (`reader-bookmark`, `reader-bookmark-on/off`, `reader-journal`) and behaviour (asks before removing the last hold on an older study) unchanged.
- `src/test/reanimatedMock.js`: `FadeInDown`, `Keyframe`, `withRepeat`, `cancelAnimation`.
- `.maestro/reader.yaml`: screenshots the opening screen; waits for the reading bar.
Proof:
- `npm run verify:fast` → 64 suites, 1094 passed.
- Maestro (emulator, local stack, Metro 8082), `npm run e2e -- --include-tags reader,library,journal,streak,smoke`: Launch, Auth session, Health, Journal, Bookmarks and My Studies, Reader, Streak → 7 passed, 0 failed (Reader and Streak in a second run after my 10-minute command limit cut the first).
- Screenshots (checked light and dark): `reader-opening-light` (no cover: brand blue, header matches), `reader-opening-cover-light` (a temporary local test cover, removed afterwards: photo under the fade, logo, title, line, dark bar with cream journal pill), `reader-page-light`/`-dark` (bar under the page, full-width title), `reader-bookmarked-light`/`-dark` (orange wash, "Bookmarked").
Device check (human):
1. Open today's study on the Pixel: the opening screen shows the cover dimmed, the logo and title, the orange line moving; the page fades in and the bar turns light, with nothing jumping.   [ ] Android  [ ] iPhone
2. Tap Bookmark → "Bookmarked" in orange, the icon settles; tap again → back. Write in journal opens a new entry.   [ ] Android  [ ] iPhone
3. With Reduce Motion (Remove animations) on: no logo or line movement; the fades still happen.   [ ] Android  [ ] iPhone
Not verified / risks: the motion feel (only end states are in screenshots); a page that loads in under a second may show the opening screen only briefly, by design.
Committed and pushed before the device check at the human's request ("before you do this push to git so we can try different looks"), as a checkpoint; the device check above is still open.

### 2026-12-02 · Task 6.1d Invites with a QR code and app-only links · DONE (Android; Pixel check passed)
Human: "push to github with the current progress, then start 6.1d only" (pushed `04da42b..679ca53`; `expo-camera` confirmed in the same message, the other choices settled with 6.1b's plan).
Changed:
- Packages: `expo-camera` ~58.0.14 (`npx expo install`; native, so a new dev build) and `qrcode-generator` 2.0.4 (MIT, plain JavaScript).
- `app.config.ts`: the `expo-camera` plugin with one camera text ("Grow365 uses the camera only to scan a group’s invite QR code."), `microphonePermission: false`, `recordAudioAndroid: false`. The photo picker's `cameraPermission` is now the same text instead of `false` (which blocked `CAMERA` on Android and dropped the iOS text). The rebuilt manifest has `CAMERA` and `RECORD_AUDIO tools:node="remove"`; the installed dev build lists CAMERA (not granted until asked) and no RECORD_AUDIO.
- `src/features/groups/lib/invite.ts`: `inviteUrl` (`<scheme>://invite/<id>`), `parseScannedInvite` (any of the three build schemes, exact shape only), `inviteGroupIdFromPath` and `isInvitePath` for incoming links.
- `+native-intent.tsx` + `lib/inviteRedirect.ts` + `lib/pendingInvite.ts` (Zustand) + `components/InviteOpener.tsx` (in the tabs layout): an invite link is remembered, never routed, so the route guards never see it; signed in, the group opens over the tabs at once; signed out, it opens right after sign-in (and Finish sign-up). Malformed invites do nothing. The Facebook return link and other links behave as before.
- `components/QrCode.tsx`: the code drawn with views (runs per row, whole device pixels per square, error correction M, 4-square quiet zone), brand blue on white in every theme (new theme tokens `qrCode`/`qrBackground`, contrast ≥ 7:1 in `themes.test.ts`).
- `components/InviteScreen.tsx` (route `groups/invite/[id]`): "Invite people" with the QR code on a card, the group's thumbnail and name, three facts (how to scan; open group or "still need the password"; the link needs the app), **Share invite link** (system share sheet: "Join “<name>” on Grow365. Open this link on a phone with the Grow365 app: <link>"). Owner and admins only; members, a missing group, offline and loading handled.
- Group info: an "Invite people" card under the name for the owner and admins (`group-invite`).
- `components/ScanInviteScreen.tsx` (route `groups/scan`, full-screen): camera with a QR-only scanner, a frame and a hint; asks for the camera on opening; refused → explanation and Allow the camera, or Open Settings once the phone won't ask; a Grow365 invite replaces the scanner with the group's page (light haptic, once); anything else: "That QR code isn’t a Grow365 group invite." and scanning carries on. Groups tab: a round QR button beside New group (`groups-scan`).
- Docs: PLAN 6.1d, SPEC R5 (Invites), DECISIONS D17, STORE_COMPLIANCE (camera row; the photo-picker row corrected).
Proof:
- `npm run verify:fast` → typecheck and lint clean, Jest **1094 passed** (64 suites; new: `invite.test.ts` 37 for links, QR text, the deep-link handler and the QR drawing; `GroupInvites.test.tsx` 17 for the invite screen per role and state, the scanner's permission states, foreign and repeated codes, the link signed in and signed out, Group info's row; config tests for the camera texts).
- Emulator (new dev build after `npx expo prebuild -p android --no-install`, local Metro 8082, `npx supabase db reset`): `npm run e2e -- --include-tags invites` → **Groups invites 1/1 passed** (2m 57s, `artifacts/logs/e2e-6.1d-5.log`). Earlier tries failed on the flow itself (one Back short; Sign out from the Groups tab; Maestro's permission reset reads as a refusal, so the flow now handles the explanation screen too).
- Screenshots checked: `group-invite-light/dark` (QR on white in both themes, name with thumbnail, the open-group fact with a person-add icon after the first run showed two look-alike QR icons), `group-invite-share-sheet` (Android's sheet with the message and `grow365-dev://invite/…f001`), `group-scan` (camera's virtual scene, frame, hint pill, close disc), `group-scan-no-camera-light` (now in the theme's colours: the first version kept the dark camera backdrop, where the blue button had weak edges), `group-invite-opened-light` (Carol: Romans Reading Circle with Join with password, no join).
- Full suite (this task touches app-wide link handling), `npx supabase db reset` then `npm run e2e -- -e METRO_URL=http://10.0.2.2:8082`:
  - First run (2026-12-02 evening): Groups admins and Groups create failed because Invite people moves Group info's members and Delete group below the fold (both flows now scroll to them); then the emulator's Android System WebView crashed in the reader (SIGTRAP in `libwebviewchromium`, NetworkService) during Journal and Maestro hung for 8 hours with the PC near its memory limit. Stopped; not an app fault (Journal passes below).
  - Second run on a fresh emulator (2026-12-03, `artifacts/logs/e2e-6.1d-full2.log`): **25/26 passed**; Group push offer timed out waiting for the app to start (its first step). Re-run alone (`maestro test .maestro/group-push-offer.yaml`, `artifacts/logs/e2e-6.1d-pushoffer.log`): **passed**. So every flow passed on this code, Groups invites included.
- Pixel (2026-12-03, USB): `npx expo run:android -d 57021FDCH0031G --no-bundler` installed the new dev build (the first try failed in `:app:packageDebug`, stale incremental packaging after the emulator's x86_64 build; cleared `android/app/build/intermediates/incremental/packageDebug` and the debug APK output, then BUILD SUCCESSFUL). It loads from the human's cloud Metro (8081). `dumpsys package`: CAMERA requested, not yet granted (first-time prompt on the device check); no RECORD_AUDIO.
Not verified / risks:
- A real scan (the emulator's camera shows a virtual room), Android's first-time prompt as a new user sees it (Maestro's reset counts as a refusal), the share sheet into a real chat app, and opening a link from another app: device checklist.
- A cold start from a link (app closed) on a dev build goes through the dev launcher first; on the Pixel check it should still land on the group.
- App-only links aren't tappable in some apps (they show as text); universal links later (D17).
- iOS: `BLOCKED: Apple Developer account` (camera text and scheme are set).
Device check (Pixel with the new dev build, cloud dev; plus a second phone with Grow365 or the Pixel and the emulator):
1. As an owner or admin: Group info → Invite people shows a QR code, the group's name and the right note (open, or "still need the password"). A member doesn't see Invite people.   [x] Android
2. Share invite link opens the share sheet with the message and link; send it to yourself (e.g. Messages or WhatsApp).   [x] Android
3. Groups → the QR button → Android asks for the camera (first time). Allow → the camera with the frame and "Point the camera at a group’s QR code."   [x] Android
4. Point it at the code on the other phone: the group's page opens, with Join (or Join with password for a locked group); nothing joins by itself. Point it at any other QR code: "That QR code isn’t a Grow365 group invite."   [x] Android
5. Tap the shared link (where the app shows it as a link, or paste it into Chrome's address bar): Grow365 opens on the group. Signed out first: sign in, and the group opens straight after.   [x] Android
6. Deny the camera once: the scanner explains and offers Allow the camera; deny it for good: Open Settings opens Grow365's settings.   [x] Android
7. Light and dark look right; the scanner's frame and hint read well; Close returns to Groups.   [x] Android
Device result (2026-12-03): the human's Pixel check, steps 1–7: "everything works". iOS: `BLOCKED: Apple Developer account`.
Committed (`feat(groups): …`) and pushed at the human's request.

### 2026-12-02 · Group page and Group info redesign (human's request, outside the PLAN tasks) · DONE (Android; Pixel check passed)
Human: "we need to change the look of the group page, make it more user friendly and improve user experience. also for the group info page. … make the group image take up the full horizontal length no whitespace on the sides … the today's study tile image can just be a small thumbnail to the left of its name and how many people in the group read it today. improve the look, feel, animation fluidity of every element. in the group info page as well arrange everything better".
Changed:
- `GroupPicture.tsx`: `GroupCover` gains `bleed` (a banner across the whole width: square corners, no frame) and `scrollY` (the picture drifts at 60% of the page's speed as it scrolls away, and a pull past the top stretches it from the top edge; UI thread, off with Reduce Motion).
- Group home (`GroupHome.tsx`):
  - The banner sits edge to edge under the header (the list's side and top padding cancelled), linked to the feed's scroll.
  - Under the name, one line of facts: the members' faces with the count (a button that opens Group info), the lock, and the person's place in the group. Each fact is as tall as the faces button, so they centre on one line.
  - Today's study is a compact row: a 64 pt thumbnail (the study cover, or a book symbol), "Today's study", the title (two lines at most), the readers' faces with "N of M members read today", and a chevron. Press: a 120 ms settle to 98% (UI thread; no scale with Reduce Motion).
  - The write prompt shows the person's own photo beside the field; the field's outline turns brand blue while pressed.
- Group info (`GroupInfoScreen.tsx`, rewritten around `InfoList.tsx`):
  - The banner edge to edge with the same scroll drift; without a picture, the group's letter tile above the name.
  - Grouped cards of rows (icon, label, value, chevron; 56 pt rows that tint when pressed; hairline dividers inset to the text), in place of stacks of pill buttons: Notifications (mute), Group settings (Add/Change picture, Remove picture, Name and description, Password with On/Off; members see the password row turned off with the note), Members (with the count beside the heading; rows with photo, name, badge and chevron; rows that leave slide the rest up, none with Reduce Motion).
  - Leave group, Report group and Delete group together in one card at the end, Leave and Delete in the danger colour, with the "make another member the owner" note under it.
  - "Picture saved." fades in (180 ms; none with Reduce Motion).
  - Accessibility labels kept (e.g. "Edit name and description", "Ask for a password", "Change password. Only the owner and admins can change the password.").
- A group's screen before joining: the cover is a full-width banner too.
- Tests: 2 new Jest tests (the faces open Group info; the password row shows On/Off); the three write-prompt checks read the prompt's text inside the button (the button now also holds the decorative photo); the Remove picture check finds a button (it was a link). `groups-picture.yaml` scrolls to "Picture saved." (now under the settings card) and takes new screenshots of the settings and the end of Group info.
Proof so far:
- `npx tsc --noEmit` and ESLint clean; Jest for groups and moderation **177 passed** (before the fact-line fix).
- Maestro Groups picture **1/1 passed** (4m 45s, `artifacts/logs/e2e-redesign-2.log`). The first try failed only because "Picture saved." is now below the fold (flow fixed).
- Screenshots checked: `group-home-picture-light` (banner edge to edge, faces + count, today row with the book symbol since local studies have no covers, prompt with "B"), `group-info-picture-light`, `group-info-no-picture-light` (letter tile, settings card), `group-info-settings-dark`, `group-info-end-dark` (members card, Leave faded while the owner must hand over, Delete, the note). One flaw found and fixed: "You started this group" sat lower than "2 members".
- `npx supabase db reset`, then `npm run e2e -- --include-tags groups,moderation` → **7/7 passed in 26m 14s** (`artifacts/logs/e2e-redesign-regression.log`): Group push offer, Groups admins, Groups create, Groups discussion, Groups join, Groups picture, Moderation.
- The fact line was still a few points off in that run: a wrapping row packs its content at the top, so the faces button's content sat high. Fixed with non-wrapping rows inside the line (the line itself still wraps at large text sizes); the write prompt's row too. Re-run Groups picture **1/1 passed** (`artifacts/logs/e2e-redesign-3.log`); `group-home-picture-light` now shows the faces, "2 members" and "You started this group" on one centre line.
- Final `npm run verify:fast` → typecheck and lint clean, Jest **1036 passed** (62 suites).
- Also checked: `group-home-light` (Thursday Night Study without a picture: name first, then the facts, today row, tabs, prompt with Alice's "A", Bob's post), `group-home-picture-dark` (with a removed post and its reply in the feed).
Not verified / risks:
- Motion feel (the banner drift, the pull-past-the-top stretch, press settles, member rows sliding) needs a real phone; Maestro shows end states only.
- Local studies have no covers, so the today row's real thumbnail is seen only on cloud dev.
- iOS: `BLOCKED: Apple Developer account`.
Device check (Pixel, cloud dev; reload from the cloud Metro):
1. Open a group with a picture: the picture runs edge to edge under the header with no side margins; scrolling the feed, it drifts away a little slower than the posts, smoothly.   [x] Android
2. Under the name: the members' faces, "N members" and your place in the group sit on one line; tapping the faces opens Group info.   [x] Android
3. Today's study is a compact row with the study's small cover on the left, its title and "N of M members read today"; pressing it gives a gentle press and opens the study.   [x] Android
4. The write prompt shows your photo (or initial) beside "Share a thought…"; it works on all three tabs.   [x] Android
5. Group info: the banner edge to edge; Notifications, Group settings (picture, name and description, password with On/Off) and Members as tidy cards; Leave, Report and Delete together at the end. Everything opens what it says.   [x] Android
6. A group without a picture still looks right on both screens (letter tile in Group info).   [x] Android
7. Light and dark both look right, and nothing feels janky. With Reduce Motion (Remove animations) on, the banner doesn't drift.   [x] Android
Device result (2026-12-02): the human's Pixel check, steps 1–7: "works well". iOS: `BLOCKED: Apple Developer account`.
Committed locally (`feat(groups): …`); not pushed.

### 2026-12-02 · Task 6.1c Group picture (human's request; choices settled with 6.1b) · DONE (Android; Pixel check passed)
Human: "start 6.1c now while I check 6.1b", then "yes 6.1b passed, commit it and carry on" (6.1b committed as `c2ca606`).
Changed:
- `supabase/migrations/20261202022123_group_images.sql`:
  - `groups.image_path` (null, or `{id}/{uuid}.jpg`, checked against the group's own id).
  - Bucket `group-images`: public read, JPEG only, 1 MB. Storage policies: the owner and admins insert directly into `{group_id}/`; they and moderators select and delete; no update policy. New caller-only policy helper `private.manages_group_folder(p_folder)` (false for anything that isn't a group id, so a bad path can't raise inside a policy).
  - `set_group_image(p_group_id, p_path) → previous path`: owner or admin sets or clears; a moderator only clears; the path must be in the group's folder, named `{uuid}.jpg`, and really uploaded. Refused with `NOT_GROUP_ADMIN` / `INVALID_INPUT` / `NOT_FOUND`.
  - `resolve_report` gains `remove_group_image` (group reports only): clears the picture and actions that report.
- `supabase/functions/delete-account`: new step `groupImages.ts` removes `group-images/{id}/` for groups the caller owns with no other member (the trigger deletes them with the account), after the avatars and before the Apple revoke; a failure keeps the account (`DELETE_FAILED`), like the avatars. Pictures of groups that live on stay with the group.
- App:
  - `src/features/groups/lib/groupImage.ts`: centre 16:9, decode ≤ 2048 px, 1280 × 720 JPEG, quality steps to fit 1 MB (same errors as avatars).
  - `src/features/groups/api/groupImage.ts`: upload under a new path → `set_group_image` → remove the old file (best effort); the new file is removed again if the server refuses it. Deleting a group, or the owner leaving as the last member, clears the picture first so its file goes too.
  - `GroupPicture.tsx`: `GroupThumb` (rounded square, so groups never read as people; the first letter shows without a picture, while loading, or if it fails) and `GroupCover` (16:9). Both decorative for screen readers.
  - Covers on the group home, Group info and a group's screen before joining; thumbnails in My groups, Discover and the moderation queue.
  - Group info: "Add a picture" / "Change picture" and "Remove picture" (confirmed) for the owner and admins, with "Picture saved." / "Picture removed." and error messages (`groupImageErrorMessage`). Members see the picture only.
  - Moderation: a group report shows the group's picture and **Remove picture** (confirmed).
  - `initialOf` moved to `src/features/groups/lib/initial.ts` (re-exported from `GroupRow`).
- Docs: SPEC R5, R6, R10, §4, §5, §6, §10.4; PLAN 6.1c.
Proof:
- `npm run test:db` → **1050 passed** (27 files; new `group_images.test.sql` 60: bucket and policies per role, another group's folder, no updates, `set_group_image` allowed and refused cases, wrapper and anon, moderator clear, `resolve_report remove_group_image`, file deletes; `security.test.sql` allowlist + the new helper).
- `npm run test:functions` → **153 passed** (5 new in `groupImages_test.ts`, 1 new handler test, and the step order in the existing ones).
- `npm run verify:fast` → typecheck and lint clean, **Jest 1034 passed** (62 suites; new: `groupImage.test.ts`, 12 Group info picture tests, 5 Groups list and join-screen tests, 2 moderation tests, the mapping tests).
- Maestro (emulator, local stack after `db reset`, Metro 8082):
  - New `groups-picture.yaml` (tags groups, pictures, backend) **1/1 passed** (5m 56s), log `artifacts/logs/e2e-groups-picture.log`. The first attempt failed at launch with "System UI isn't responding" (32.0 of 33.9 GB commit); I restarted my own emulator only, and it passed.
  - Regression `groups,moderation,profile,smoke`: 11/13 passed (`artifacts/logs/e2e-6.1c-regression.log`). The 2 failures were the flows, not the app: Groups discussion asserted Bob's leave note without scrolling (the new "Add a picture" button pushes it below the fold; screenshot `artifacts/maestro/2026-12-02_135508/Groups discussion/…step-194…`), and Groups picture checked the first "Remove picture" in the queue, which belonged to Groups join's earlier report on the same group. Fixed: scroll to the note; act on the card below this flow's own report text.
  - After the fixes, `npx supabase db reset`, then `npm run e2e -- --include-tags groups,moderation` → **7/7 passed in 35m 53s** (`artifacts/logs/e2e-6.1c-regression2.log`): Group push offer, Groups admins, Groups create, Groups discussion, Groups join, Groups picture (7m 9s, with Groups join's earlier report on the same group in the queue), Moderation. Smoke (Auth session, Health, Launch), Profile, Profile links and Delete account (the new group-picture step on the local function) had passed in the first regression run.
- Final `npm run verify:fast` after the flow fixes → typecheck and lint clean, Jest **1034 passed** (62 suites). Prettier: my files are clean; 3 older test files are flagged (not changed in 6.1c).
- Screenshots checked (light and dark): `group-info-no-picture-light`, `group-picture-crop` (16:9 crop frame), `group-info-picture-light/-dark` (cover, Change/Remove, "Picture saved."), `group-home-picture-light/-dark` (cover above the name), `groups-mine-picture-light/-dark` (thumbnail beside the letter tiles), `moderation-group-picture-light/-dark` (picture with the report, Remove picture). The cream band at the bottom of the picture is in the test photo itself (`.maestro/media/avatar-test-photo.png`).
- Cloud dev (standing OK): `db push --remote --dry-run` listed only `20261202022123_group_images.sql`, then pushed; `migration list` matches (24 of 24). `functions deploy delete-account` deployed. This migration must never be edited now.
Older builds (APK 1.0.0, Appetize): they read named columns only, so pictures don't break them; they just don't show pictures. Deleting a group from an old build doesn't clear its picture, so that file is left behind (unguessable name, nothing points at it).
Not verified / risks:
- iOS: `BLOCKED: Apple Developer account` (iOS only crops square; the app takes the centre 16:9 again, covered by the unit tests).
- Leftover files: replacing or removing a picture removes the old file best effort; a failed removal leaves an unlinked file. A sweep could be added in 6.2.
Device check (Pixel, cloud dev; reload from the cloud Metro; A owns a group, B is a member, plus the moderator account):
1. A: Group info → Add a picture → pick a photo → the crop is 16:9 → "Picture saved."; the cover shows in Group info and on the group home, and the thumbnail in Groups → My groups.   [x] Android
2. A: Change picture to another photo → the new one shows everywhere (no old picture left anywhere after a pull to refresh).   [x] Android
3. B: sees the cover and the thumbnail (also in Discover), and has no picture buttons in Group info.   [x] Android
4. B: Group info → Report group. Moderator: Profile → Moderation → the report shows the picture → Remove picture → confirm → the report leaves the queue, and A and B see the first letter again.   [x] Android
5. A: add a picture again, then Remove picture → confirm → the first letter is back.   [x] Android
6. Light and dark: covers and thumbnails look right in both, and loading a picture feels smooth.   [x] Android
Human (2026-12-02): "6.1c checklist passed". Committed locally; not pushed.
Verifier: **PASS** (no FAIL items). It re-ran pgTAP 1050, Deno 153 and `verify:fast` (Jest 1034), audited the logs and screenshots, and found no weakened tests or secrets. Gaps it listed, and what I did:
- delete-account removed the files but left `image_path` set, so a group that survived (account deletion failing afterwards, or someone joining in between) would point at a missing file. Fixed: `groupImages.ts` now clears those groups' pictures (`clear`, service role) before removing their files, and a failed clear keeps the account. The query uses `member_count <= 1` (the owner is always a member; this also covers a drifted count). New Deno test (clear fails → no files touched) and the order check. `npm run test:functions` → **154 passed**. Redeployed `delete-account` to cloud dev.
- pgTAP holes: added the owner deleting a file, anon's delete (deletes nothing), an admin listing the files, and a non-member clearing the picture (`NOT_GROUP_ADMIN`). `group_images.test.sql` is now 66; `npm run test:db` → **1056 passed**.
- Not changed (noted): the real "sole groups" query runs only on Supabase (Deno fakes it); Maestro's "no picture buttons for Carol" is a weak negative (Jest covers it properly); the Discover thumbnail, the pre-join cover and Change picture are in Jest and the device checklist, not in an e2e screenshot; clearing the picture before delete or leave means a later failure leaves the group without its picture (by design).
Next: the group page and Group info redesign (the human's request, 2026-12-02).

### 2026-12-02 · Task 6.1b Group admins (human's request and plan, approved 2026-12-02) · DONE (Android; Pixel check passed)
Human: "uploaded it, works on appetize, can we do the 6.1b group updates?" — the go-ahead for the plan proposed earlier the same day (kept in memory, now 6.1b in PLAN.md). Also from that message: **the Appetize build works** (the 2026-12-02 iOS entry below is done).
Changed:
- `supabase/migrations/20261201225046_group_admins.sql`:
  - **Role:** `admin` added to the role check. New server-only helper `private.is_group_manager`.
  - **Owner or admin:** `update_group`, `set_group_password` and `remove_group_member` (admins remove members only). Everyone else gets the new code `NOT_GROUP_ADMIN`.
  - **Owner only:** new `set_group_admin` (allowlisted, public wrapper), `delete_group` and `transfer_group_ownership`. After a transfer the old owner is an admin.
  - **Lists:** `group_members` orders the owner, then admins, then members. On account deletion, `hand_over_groups` picks admins first.
  - **Removed posts:**
    - `group_posts` gets `removed_at` and `removed_by`. The body check now allows an empty body only for removed posts.
    - New server-only `group_post_removals` holds the original text and study link (RLS on, no policies, no client grants).
    - `delete_group_post` leaves a placeholder when the owner, an admin or a moderator deletes someone else's post. Authors deleting their own post work as before.
    - `edit_group_post`, `create_group_post` (replies), `report_content` and `visible_prayer_request` refuse removed posts.
    - `list_open_reports` shows moderators the original text.
- App:
  - `groups.ts` and `discussion.ts`: the admin role. A role this app doesn't know reads as member, so a future role won't break older apps. Also `removedAt` on posts, `useSetGroupAdmin`, and `useDeletePost({ postId, own })` (own deletes leave the feed; others become placeholders at once).
  - New `RoleBadge`.
  - `PostItem`: the "This message was deleted by an admin." placeholder, with no actions.
  - `GroupHome`: "You're an admin here"; no Reply, Edit or "I prayed" on removed posts.
  - `PostActionsSheet`: Delete for admins, with a placeholder explanation.
  - `GroupInfoScreen`:
    - Admins get the settings without Delete group.
    - Members get Change password turned off, with "Only the owner and admins can change the password."
    - Owner and Admin badges in the member list.
  - `MemberSheet`: the owner gets Make admin and Remove as admin; admins can remove regular members.
  - `GroupRow`: "You're an admin".
  - `errors.ts`: `NOT_GROUP_ADMIN`, and NOT_OWNER now says "Only the group's owner can do that."
- Docs:
  - SPEC: R5, R6 and R10; §2 screens; §4 `group_members`, `group_posts` and `group_post_removals`; §5 RLS; §6 contracts; §10.4 rows.
  - PLAN: 6.1b added.
- Tests:
  - New `supabase/tests/group_admins.test.sql` (96).
  - `groups.test.sql`, `group_posts.test.sql` (+1) and `security.test.sql` (allowlist) updated for the new rules.
  - Jest: 10 new tests in `GroupDiscussion.test.tsx`, plus updates in `discussionLogic` and `groupsLogic`.
  - New Maestro flow `.maestro/groups-admins.yaml` (tags groups, admins, backend). `groups-discussion.yaml` now taps "Bob. Owner".
Proof:
- `npm run test:db` → **26 files, 982 tests, PASS** (990 after the verifier's gaps, below).
  - Before the test updates, the 11 failures were exactly the changed rules: owner deletes now leave a placeholder, `NOT_OWNER` → `NOT_GROUP_ADMIN`, the old owner becomes an admin, and the allowlist.
  - `group_admins.test.sql` covers:
    - `set_group_admin`, with each refusal (admin, member, non-member, missing group, self, nulls, non-member target, acting as someone else, anon)
    - the members order
    - placeholders: owner, admin and moderator deletes, reply kept, no client read of `group_post_removals`, no edit, reply, report or "I prayed", first removal kept, the interaction link dropped
    - an author's own delete
    - the original text in `list_open_reports`
    - admin powers and refusals (rename, password, remove member versus admin and owner, delete group, transfer)
    - transfer → admin
    - R10 handover: admin before an earlier member; no admins → the earliest member; the next admin when that owner goes too
    - the remover's account deleted (placeholder kept, `removed_by` cleared)
    - the author's account deleted (removed text gone)
- `npm run verify:fast` → **61 suites, 1004 tests passed**; typecheck and lint clean.
- Maestro (emulator, local stack after `db reset`, Metro 8082):
  - `npm run e2e -- --include-tags groups` → **5/5 passed in 17m 12s** (`artifacts/logs/e2e-6-1b-groups.log`): Group push offer, **Groups admins**, Groups create, Groups discussion, Groups join.
  - `npm run e2e:smoke` → **3/3 passed** (`artifacts/logs/e2e-6-1b-smoke.log`).
  - Why only these flows: the change is groups only, with no subflows, auth or navigation.
  - The first try failed at launch on 2 flows: the start link opened Android's "Open with" chooser, because the Preview APK I installed on the emulator for the APK test also handles `exp+grow365`. I uninstalled the Preview APK from the emulator (it was my own test install) and reran.
- Screenshots checked, light and dark:
  - `group-info-admin-badge-*`: the owner's view, with Owner and Admin pills
  - `member-sheet-admin-light`: Remove as admin, Make owner, Remove from group
  - `group-removed-post-*`: the placeholder with the icon, and "You're an admin here"
  - `group-info-admin-*`: Edit and password, no Delete group
  - `group-info-member-password-*`: Change password greyed out, with the note
- Cloud dev: `supabase db push --remote` applied `20261201225046_group_admins.sql` to Grow365-data under the standing OK. `migration list --remote` shows it, so this migration must never be edited from now on.
- **Verifier (independent subagent): FAIL**, for one reason: the older-apps note understated the break (corrected above).
  - Everything else passed. It re-ran `verify:fast` (1004) and `test:db` (982 at that point; 990 after the fixes below) and matched the counts, read the Maestro logs, and found no security problems:
    - definer functions, `search_path` and `assert_caller` are as required
    - `group_post_removals` can't be read by clients, by any path (RLS, Realtime old records carry only the key, RPCs)
    - there is no way for anyone to escalate their role
    - account deletion still passes, with the catalog-based foreign-key check covering the new table
  - Gaps it listed, and what I did:
    - **No tests for admins of another group, non-members or missing groups** on `delete_group_post`, `remove_group_member` and `set_group_password`: added 8 assertions. Every new §10.4 row is now named in its test description.
    - **Only a light screenshot of the member sheet, and "replies stay" not shown on screen:** the admin flow now writes a reply under Bob's message, checks it stays (and keeps its own More) once Carol deletes the message, and takes `member-sheet-admin-dark`.
    - **Jest's "worker failed to exit gracefully" warning:** old, noted since the Phase 4 gate; not from this task.
  - After the fixes:
    - `npm run test:db` → **26 files, 990 tests, PASS**.
    - `npm run e2e -- --include-tags admins` (after a local `db reset`) → **1/1 passed in 5m 4s** (`artifacts/logs/e2e-6-1b-admins.log`).
    - Checked `group-removed-post-light` (the placeholder with Bob's reply under it) and `member-sheet-admin-dark`. In that dark shot the screen behind the sheet keeps a light header strip; the flow switched the theme while the sheet was open. Not confirmed either way: it could be a real bug (the screen under a sheet not updating its header colours when the system theme changes, for users on the System theme) or a screenshot taken before the redraw. It's probably older than 6.1b. Added as device step 7.
- **Verifier re-check: FAIL (docs only).**
  - Its first report is resolved, and it re-ran `test:db` (990) and `verify:fast` (1004), which match.
  - Its one new finding: I had called the header strip above "test-only" without proof. Reworded, and added as device step 7.
  - Gap it noted: the full `--include-tags groups` run wasn't repeated after the admin flow started leaving a reply in Morning Psalms. The discussion flow uses Thursday Night Study and counts only top-level posts, so the risk is low; the next groups or full run will cover it.
- Not run yet: the device check (below).
- **Older apps (corrected after the verifier's FAIL, below):** the 1.0.0 APK and the Appetize build run against cloud dev, where this migration is live, and they only know the owner and member roles.
  - Their `toMyGroups` parses all of a user's memberships with `z.enum(['owner','member'])`. One `admin` row anywhere makes it throw, so the whole Groups area fails to load for that user (the Groups tab, a group, Group info and the sheets).
  - "Make owner" now turns the old owner into an admin, so an owner on an old build who hands over a group breaks their own Groups tab, even if nobody chose to make an admin.
  - Old builds also show a removed post as an empty post that still has Reply and More, and Reply then fails with "That post has been removed."
  - The new app reads roles it doesn't know as member, so this can't happen again with later roles.
  - Until testers have APK 1.2.0 (and the Appetize build is rebuilt), nobody should make admins or transfer ownership in groups that include testers on old builds, and testers on old builds shouldn't use Make owner. The human decides when to build 1.2.0.
Device check (Pixel, cloud dev; needs two accounts in one group: A owns it, B is a member):
1. A: Group info → tap B → Make admin → confirm. B's row shows an Admin pill, and A's shows Owner.   [x] Android
2. B: the group header says "You're an admin here". Group info has Edit name and description and the password button, but no Delete group.   [x] Android
3. B: on one of A's posts (one with a reply, if possible), More → Delete post. The dialog explains the placeholder. After deleting, "This message was deleted by an admin." shows in its place, the reply stays under it, and the placeholder has no Reply or More.   [x] Android
4. B: delete one of B's own posts → it disappears completely.   [x] Android
5. A: Group info → B → Remove as admin. B (now a member) sees Change password greyed out, with "Only the owner and admins can change the password."   [x] Android
6. Everything feels smooth, with nothing janky.   [x] Android
7. With Appearance set to System, open a member's sheet in Group info, switch dark theme on or off in Quick Settings, then close the sheet. The Group info header and screen should match the new theme (a light strip left behind is a bug, probably older than 6.1b).   [x] Android
Human (2026-12-02): "yes 6.1b passed" (all seven steps on the Pixel, step 7 included: no light strip). Committed locally; not pushed.

### 2026-12-02 · iOS preview on Appetize for a friend with an iPhone (human's request) · DONE (built); waiting on the human's upload
Human: wanted a friend with an Apple device to view and use the app; asked for a more native way, otherwise Appetize with the latest app, and approved the EAS build.
- More native ways all need the Apple Developer Program: TestFlight (the right route once the ministry's account exists), and ad hoc installs (registered devices). Expo Go can't run this app (native modules). So Appetize for now.
- First EAS build `1e548d86-2ccd-4488-92be-54f3d5abea4f` **FAILED** in Install pods: `AppCheckCore` (pulled in by GoogleSignIn, from react-native-nitro-google-signin since 6.1) needs modular headers for `GoogleUtilities` and `RecaptchaInterop`. The library's config plugin adds them, but `app.config.ts` only uses that plugin when `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` is set, and the EAS preview environment has none. Every iOS build since 6.1 would have failed the same way.
- Fix:
  - new `plugins/with-google-signin-pods.js` (+ `.d.ts`) adds the same three `pod … :modular_headers => true` lines, with the library's own tag, to every iOS build. Running it twice, or together with the library's plugin, changes nothing.
  - `app.config.ts` applies it to every variant. No change on Android.
- Test: `app-config.test.ts` adds a test for the lines, their position before `use_native_modules!`, no duplicates, and the mod being present in all 4 variants. It fails when the config change is removed (`Expected: Any<Function>`).
- `npm run verify:fast` → 61 suites, 993 tests passed; typecheck and lint clean.
- Windows can't prebuild iOS (`expo prebuild -p ios` skips it), so the EAS build is the proof.
- Second EAS build `687991c9-7e70-4949-aa66-c0d77f09bdea` (profile `ios-simulator`) → **FINISHED**.
  - Downloaded to the gitignored `artifacts/ios/grow365-preview-ios-simulator.tar.gz` (31.6 MB, `Grow365Preview.app`). This replaces the 2026-11-29 file.
  - Info.plist: `net.grow365.app.preview`, "Grow365 Preview", 1.0.0 (1), iphonesimulator. URL schemes include `grow365-preview`.
  - Bundle check: cloud dev URL present; no `10.0.2.2` or `:54321`. The only `sb_secret_` is the guard string in `src/lib/env.ts`. The 6.1a strings ("I prayed") are present.
- Same app as APK 1.0.0 (everything up to 6.1a).
- On iOS: Google is hidden (no iOS client ID in EAS preview). Facebook goes through the browser, for Meta app testers only. Apple shows but can't work until the Apple Developer account exists.
- Waiting on the human: on Appetize, upload this file as a new version of the existing app, so the link stays the same, then share the link.

### 2026-12-02 · Android test APK for friends (human's request) · DONE (built); sign-in providers follow-up
Asked for: an .apk that installs on friends' phones. Choice: a local **Preview** build (no EAS, nothing sent to the cloud), connected to cloud dev.
- How: `APP_VARIANT=preview npx expo prebuild -p android --clean --no-install`, then `./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a,x86_64` with `.env.cloud` loaded into the environment and `NODE_ENV=production` (BUILD SUCCESSFUL in 18m 50s, `artifacts/logs/apk-preview.log`). Afterwards `android/` was regenerated for the dev variant (`npx expo prebuild -p android --clean --no-install`); the next dev build starts from scratch.
- Output: `artifacts/apk/Grow365-Preview-1.0.0.apk` (gitignored; 83 MB). `aapt`: package `net.grow365.app.preview`, label "Grow365 Preview", version 1.0.0 (1), minSdk 24 (Android 7.0+), target 36, ABIs arm64-v8a, armeabi-v7a, x86_64. `apksigner verify`: verifies (v2, one signer: the template debug key, so it can be sideloaded but not uploaded to Google Play). The JS bundle has the cloud dev URL and no `10.0.2.2` or `:54321`.
- Check: installed on the emulator (`adb install`), launched with cleared data: Welcome screen, no crash in logcat (`artifacts/screens/apk-preview-launch.png`).
- Permissions to review before a store release (not added by this build; they come from the Expo template and libraries): `SYSTEM_ALERT_WINDOW`, `USE_BIOMETRIC`/`USE_FINGERPRINT`, launcher badge permissions.
- Follow-ups for sign-in providers on the Preview identity (email sign-in works as is):
  1. Google (native sign-in, needs the package and signing key registered): Google Cloud → Credentials → an Android OAuth client for `net.grow365.app.preview` with SHA-1 `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25` (the APK's signer per `apksigner --print-certs`; the same template debug key as the dev build).
  2. Facebook (browser sheet, no SDK, so nothing per package at Meta): Supabase (dev) → Authentication → URL Configuration → Redirect URLs: add `grow365-preview://auth/callback`. While the Meta app is in Development mode only people with an app role can sign in with Facebook: add testers under App roles, or make the app Live (needs the privacy policy and data-deletion URLs, tasks 1.6/6.4/6.5).
  3. Apple: still `BLOCKED: Apple Developer account` (no provider configured in any build).
  No rebuild is needed for 1 or 2: the Google Web client ID is already in the APK (the Google button shows).

### 2026-12-02 · Task 6.1a Group tabs and prayer requests (human's request) · DONE (Android); iOS BLOCKED: Apple Developer account
Asked for by the human ("prayer requests & info" as a third tab beside Discussion and Questions). Choices (2026-12-02): the tab holds prayer requests only ("Prayer"); its own push switch, on by default; "I prayed" with a count. Plan approved ("yes go"); added to PLAN as 6.1a.
- **Database** (`20261201194839_group_prayer.sql`, new; nothing applied was edited):
  - `group_posts.kind` also takes `prayer`; `create_group_post` refuses a prayer request with a study link or as a reply (`INVALID_INPUT`). Index (`group_id`, `kind`, `created_at desc`) on top-level posts for one tab.
  - `prayer_marks` (post, member, time): RLS on, no policies, no client grants. `prayer_counts(p_post_ids)` (≤ 100; only visible top-level prayer requests in the caller's groups, not by someone they blocked) and `set_prayed(p_post_id, p_prayed)` (idempotent, returns the count) are allowlisted private bodies with `assert_caller`. Marks go with the post and the account (R10).
  - `notification_prefs.group_prayer` (default true), with column grants.
  - Changed from the plan: refusing a mark when the author has blocked the caller would tell the caller they're blocked, so the rule is "the caller can see the request" (member, not deleted or hidden, not by someone they blocked), the same as the read policy.
- **Push** (`notify-group-post`): prayer requests follow `group_prayer` and the `group-prayer` channel; the push data carries `tab` (the thread's kind, the parent's for a reply).
- **App**:
  - Group home: `GroupTabs` (Discussion · Questions · Prayer; a segmented control whose highlight glides in 200 ms with a strong ease-out and jumps with Reduce Motion; content swaps at once); one feed query per tab (`groupsKeys.feedTab`, under `feed` so Realtime and pull to refresh still reach all); a write prompt and empty state per tab; the "Question" label is gone (the tab says it).
  - "I prayed" chip on prayer requests (outlined "I prayed · n", filled "You prayed · n"; toggle role with checked state; optimistic, back with a message if the save fails).
  - Composer: the kind comes from the tab (`?kind=`); no Message/Question choice; prayer requests have no study link ("Share a prayer request", "Your prayer request", "Share request").
  - Notifications: "New prayer requests" switch; Android channel Group prayer requests; a push opens `/groups/<id>?tab=…`.
- **Proof**:
  - pgTAP: new `group_prayer.test.sql` (48) and the allowlist in `security.test.sql`; `npm run test:db` → 885 passed (837 before).
  - Deno: prayer recipients, channel, tab, unknown kinds → `npm run test:functions` 147 passed (142 before).
  - Jest: tabs, Questions and Prayer feeds by kind, `prayer_counts`, marking and unmarking, failure going back, the prayer composer, empty tab, opening on `?tab=prayer`, the push tab, the switch, pure helpers. `npm run verify` (`artifacts/logs/verify-prayer.log`) → typecheck and lint clean, Jest 992 (978 before), pgTAP 885, Deno 147.
  - Maestro: `groups-discussion.yaml` (Discussion, Questions with Carol's question and Alice's reply, Prayer: Alice shares a request and taps "I prayed" (· 1), Bob later prays too (· 2)), `moderation.yaml` (Carol's question reported and checked on the Questions tab), `notifications.yaml` (the new switch, default on, off, kept after a restart). `npm run e2e -- --include-tags discussion,moderation,notifications,smoke` → **7/7 passed** (16m 17s, `artifacts/logs/e2e-prayer.log`). Screenshots checked: `artifacts/screens/group-home-light.png`, `group-questions-light.png`, `group-prayer-compose-light.png`, `group-prayer-light.png`, `group-prayer-dark.png`, `group-prayer-bob-light.png`, `notifications-defaults-light.png`.
- **Cloud dev** (standing OK): `db push --linked --dry-run` listed only `20261201194839_group_prayer.sql`, then pushed; `migration list` matches (22 of 22). `functions deploy notify-group-post` deployed.
- SPEC: §2 group home and composer, R6 (prayer requests, "I prayed"), R9 (channel, tab in pushes), §4 (`group_posts.kind`, `prayer_marks`, `notification_prefs.group_prayer`), §5, §6 (`create_group_post`, `prayer_counts`, `set_prayed`), §10.4 rows.
Device checklist (Pixel on cloud dev; reload the app from the cloud Metro first; a second account on another phone for 4–5):
1. Open a group: Discussion, Questions, Prayer tabs under today's study; Discussion is selected; the highlight glides when you switch, and each tab shows only its own posts (old questions are on Questions).
2. On Prayer, tap "Share a prayer request…": no study link; post it; it's at the top of Prayer, not on Discussion.
3. Tap "I prayed": it fills in ("You prayed · 1"); tap again to take it back.
4. On the second phone: the request arrives as a push on the Group prayer requests channel; tapping it opens the group on the Prayer tab; "I prayed" there makes it 2 on both phones (after a pull to refresh on the first).
5. Profile → Notifications: "New prayer requests" is on; turn it off on the second phone, post another request from the Pixel: no push arrives there.
6. Feel: tab switching is quick and smooth; with Reduce Motion (Remove animations) on, the highlight jumps.
Device result (2026-12-02): the human ran the checklist on the Pixel → "it works well".
iPhone: `BLOCKED: Apple Developer account`.

### 2026-12-02 · Welcome: app logo above the name (human's request) · DONE
- `WelcomeScreen` shows the app icon (`assets/images/placeholder/icon.png`, the same placeholder as `app.config.ts`; swap both when the designer's exports arrive) as a 96 px rounded tile (`radii.xl`) above "Grow365". Decorative: hidden from screen readers, since the header names the app.
- Jest: `authFlows` welcome test asserts the logo (fails without the change). `.maestro/sign-up.yaml` asserts `welcome-logo`.
- `npm run e2e -- --include-tags sign-up,smoke` → 4/4 passed (`artifacts/logs/e2e-welcome-logo.log`). Screenshots checked: `artifacts/screens/auth-welcome-light.png`, `auth-welcome-dark.png` (blue tile reads on both).

### 2026-12-01 · Task 6.1 Sign in with Apple, Google and Facebook · DONE (Android) · Apple: BLOCKED: Apple Developer account
Plan approved by the human (2026-12-01), with Facebook added at their request through the browser (no Facebook SDK), the two native packages, and removing `react-native-pager-view` in the same rebuild.
Changed:
- Database (migration `20261201064605_social_sign_in.sql`):
  - `profiles.terms_accepted_at` may be null.
  - The sign-up trigger gives a new Google, Apple or Facebook user a profile without the Terms. The name comes from `full_name`, then `name`, cut to 40 characters, otherwise "Friend". Social is recognised only by `raw_app_meta_data.provider`, which only Supabase Auth writes; user metadata can't skip the Terms.
  - `accept_terms(name, timezone)` (definer body in private, allowlisted, `assert_caller`) records the Terms once.
  - `apple_auth_tokens` is server only.
- Edge Functions:
  - New `apple-token` exchanges Apple's one-time code for a refresh token and stores it, only for the caller's own Apple ID and allowed bundle IDs.
  - `delete-account` revokes that token with Apple after removing the avatars and before deleting. If the revoke fails, the account is kept and the person sees "try again".
  - Shared `_shared/apple.ts` signs Apple's ES256 client secret with WebCrypto (no new dependency).
- App:
  - Welcome and Sign in show Continue with Google and Continue with Facebook, plus Apple's own button on iPhones (`SocialSignInButtons`).
  - Google uses `react-native-nitro-google-signin` (Credential Manager), and Apple uses `expo-apple-authentication`. Both send an ID token with a nonce (Google and Apple get the SHA-256; Supabase gets the original).
  - Facebook uses `signInWithOAuth`, then `WebBrowser.openAuthSessionAsync`, and returns to `<scheme>://auth/callback?code=…` (PKCE). `+native-intent` keeps the router off that link, and `authCallback.ts` validates it with zod.
  - The client now uses `flowType: 'pkce'`. Email codes are unaffected (proved by the full e2e).
  - New social accounts land on **Finish sign-up**, with the name, the Terms box, Sign out or Delete this account. The `(app)` guard shows only that screen (and Delete account) until the profile says the Terms are accepted. Social accounts wait for their profile, so the app never flashes first; email accounts don't wait.
  - Profile hides Change password for accounts without a password. Sign out also clears the Google account choice on the phone.
  - Optional `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` are checked by `env.ts`. Without them the Google button is hidden.
  - `app.config.ts` adds `usesAppleSignIn` and the Apple plugin. The Google plugin is added only when the iOS client ID exists, and gets its reversed URL scheme from it.
  - Theme tokens: Google's light and dark button colours and Meta's blue (`#0866FF`, 4.8:1 with white), each with a contrast rule. The logos are SVGs in `assets/images/brands/`, rendered by expo-image.
  - `react-native-pager-view` is removed (D12 updated; Jest mock and CLAUDE.md stack line too).
- Docs:
  - SPEC: §2 sign-in screens, §4 profiles and `apple_auth_tokens`, §6 `accept_terms`, `apple-token` and the `delete-account` step.
  - SETUP §4b: step-by-step Google, Facebook and Apple setup, with secrets going only into the dashboard.
  - DECISIONS D7 (Facebook and why browser) and D12.
  - PLAN 6.1 and STORE_COMPLIANCE 4.8.
- Test support:
  - `tests.create_social_user()` pgTAP helper.
  - The e2e helper server gains `POST /<token>/social`, local only, for `e2e.<n>@test.local` accounts only, with Jest tests. `.maestro/scripts/make-social.js` drives it.
Proof:
- `npm run verify` (`artifacts/logs/verify-6.1.log`) → typecheck and lint clean (0 warnings), Jest 967 passed (894 before), pgTAP 837 (795 before), Deno 142 (119 before).
  - The first `verify` while the Pixel build was compiling timed out in 78 Jest tests (5 s test limits, a suite took 78 s); the same run on an idle PC passed everything.
  - pgTAP (`social_sign_in.test.sql`, 41):
    - Google, Facebook and Apple profiles with the right name and no Terms.
    - Long, blank and control-character names.
    - Another provider, an email user without Terms, and spoofed user metadata are all refused, leaving no user behind.
    - `accept_terms`: a refused name records nothing; it saves name, timezone and time once, then changes nothing; an invalid timezone is ignored; another user is refused (NOT_ALLOWED); anon is refused (42501); a direct update of the column is refused.
    - `apple_auth_tokens`: no policies; no access for signed-in users or anon; the service role can write; cascade on delete.
    - Plus the allowlist in `security.test.sql`.
  - Deno (23 new):
    - The ES256 secret verified with the public key.
    - Exchange and revoke: success, Apple errors, network errors and bad replies.
    - `apple-token`: success, another Apple ID, no Apple identity, client ID not allowed, no session, method, bad bodies, not configured, exchange failure, save failure.
    - `delete-account`: revoke before delete, no token, Apple refuses, Apple unreachable, secrets missing, token unreadable.
  - Jest (65 new):
    - Buttons per build and platform.
    - Google nonce hashing and the account picker (every account on the phone; Google's dialog when there's none).
    - Cancels are quiet; Play services, misconfiguration, banned and offline messages.
    - Facebook URL, browser sheet and code exchange, dismiss, no email, provider off, bad return link.
    - Apple token, name and `apple-token` call, including that call failing harmlessly, and cancel.
    - The Terms step: blocks the app, needs the box, saves name and timezone then opens Home, Apple name suggestion, never suggests "Friend", refused name, sign out (clears Google), delete.
    - A returning account goes straight to Home; Profile has no Change password.
    - Callback parsing, env, errors, app config, the e2e helper.
- Cloud dev (the human's standing OK for cloud dev): `db push` → `20261201064605_social_sign_in.sql` applied; `functions deploy apple-token delete-account` → deployed.
  - Probes without a session: `apple-token` → 401 NOT_AUTHENTICATED; `rpc/accept_terms` → 401 / 42501.
- Native: `expo prebuild -p android` then `expo run:android` → BUILD SUCCESSFUL on the emulator (6m 42s) and the Pixel (installed, opens on the cloud Metro).
- Maestro `.maestro/social-sign-in.yaml` (tags auth, backend, social; `artifacts/logs/e2e-social-sign-in.log`) → passed in 3m 7s.
  - Welcome and Sign in buttons.
  - A new account turned into a first-time Google account sees only Finish sign-up; Continue without the box is refused.
  - Name and Terms → Home greets "Sam Social"; Profile has no Change password.
  - Signing in again goes straight to Home.
- Full `npm run e2e` (required: session client and route guard changed; `artifacts/logs/e2e-6.1-full.log`) → **incomplete**. The first 14 flows passed, including every auth one: Auth session, Change password, Delete account, Group push offer, Groups create, discussion and join, Health, Home, Journal, Launch, Bookmarks and My Studies, Moderation, Notifications. Then Claude Code's low-memory reaper stopped the emulator and the local Metro, and the last 9 flows failed at once with no device (each in under 5 s): Password reset, Profile links, Profile, Reader, Sign up, Social sign-in, Reader spike, Streak, Themes. Social sign-in had passed on its own just before. Re-run.
  - 2026-12-01/02, second full `npm run e2e` after the Google picker and Android Apple changes (`artifacts/logs/e2e-6.1-full-rerun.log`) → 19/23 passed, including all 9 that hadn't run. Four failures, none from the app:
    - Groups discussion and Moderation: Carol's seeded post was still hidden by the first run's Moderation flow (the database hadn't been reset since); confirmed `hidden_at` set on the post.
    - Bookmarks and My Studies and Social sign-in: the local test helper refused ("the Supabase CLI did not report the local stack as its target") while the PC had about 1 GB of memory free; the CLI answered normally once tested by hand.
    - The new Apple steps passed: the Apple button is first, tapping it with Apple switched off shows "Signing in with Apple isn't available right now…" and Welcome stays; screenshots `social-apple-off-light`, `social-welcome-dark` (white Apple button, black logo) checked.
  - `npx supabase db reset` (local), then those 4 again (`--include-tags library,discussion,moderation,social`; `artifacts/logs/e2e-6.1-failed-rerun.log`) → Groups discussion, Bookmarks and My Studies, Moderation passed; Social sign-in refused again at the same helper step with about 1 GB free (the Apple steps passed again).
  - The helper's refusal now includes the CLI's exit status and signal (never its output), so a CLI that didn't start can be told from a wrong target (`scripts/shift-study-dates.js`; its 28 Jest tests pass).
  - Social sign-in re-run with about 4.6 GB commit free (2026-12-02): `npm run e2e -- --include-tags social -e METRO_URL=http://10.0.2.2:8082` **1/1 passed** (5m 57s), log `artifacts/logs/e2e-social-rerun2.log`. Screenshots checked: `artifacts/screens/social-welcome-light.png`, `social-welcome-dark.png` (Apple black on light, white on dark), `social-apple-off-light.png` (the not-available message, Welcome stays), `social-sign-in-light.png`, `social-finish-light.png`, `social-finish-dark.png`, `social-profile-light.png` (no Change password). Every e2e flow has now passed since the 6.1 changes.
- Screenshots: `artifacts/screens/social-welcome-light.png`, `social-welcome-dark.png`, `social-sign-in-light.png`, `social-finish-light.png`, `social-finish-dark.png`, `social-profile-light.png`.
  - Checked: Google's light and dark buttons with the full-colour G, Facebook's blue with the white "f", the "or use your email" divider, Finish sign-up in dark, Profile without Change password.
  - For these screenshots Metro had a **placeholder** Google client ID in the shell (no file), only so the Google button rendered; it can't sign in. The light Welcome is the Cream theme left by the previous account; dark was retaken after it signed out.
Human setup needed first (docs/SETUP.md §4b):
1. Google Cloud: consent screen; Web client (ID and secret into Supabase dev → Providers → Google); Android client for `net.grow365.app.dev` with SHA-1 `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25` (the dev build's debug key).
2. Tell Claude the Web client ID (public) for `.env.cloud`; then restart `npm run start:cloud`. (2026-12-01: received; added to `.env.cloud` as `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, placeholder documented in `.env.example`. The Android client ID needs no entry in the app.)
3. Meta: Facebook Login app, redirect URI `https://<dev-ref>.supabase.co/auth/v1/callback`; App ID and secret into Supabase dev → Providers → Facebook; add yourself or testers under App roles.
4. Supabase dev → URL Configuration → Redirect URLs: `grow365-dev://auth/callback`.
Device results so far: 2026-12-01: Google set up on cloud dev (consent screen, Web and Android clients, Supabase provider). Claude restarted the cloud Metro with the Web client ID; the human reports Google sign-in works on the Pixel.
  - Found on the Pixel: after signing out, Continue with Google offered only the account used before. Cause: the picker started with the library's `signIn()`, which lists only accounts already used with the app. Fix: the button now opens `createAccount()` (every Google account on the phone), with Google's own dialog when the phone has none. Jest: socialSignIn 31 passed (the picker test now asserts the unfiltered sheet); `npm run verify:fast` → 968 passed, typecheck and lint clean. Re-checked on the Pixel by the human: all accounts listed, "all good".
  - Facebook set up on cloud dev (Meta app `Grow365 Dev` in Development mode, `email` + `public_profile`, redirect URI = Supabase callback; Supabase provider on; redirect URL `grow365-dev://auth/callback`). The human reports Facebook sign-in works on the Pixel.
  - Added at the human's request (2026-12-01; D7 updated): **Continue with Apple on Android**, first of the three buttons, drawn to Apple's rules (black with the white logo on light and Cream, white with the black logo on dark; tokens `appleButton`/`onAppleButton` with a contrast rule; logos `assets/images/brands/apple-white.svg`, `apple-black.svg`). It opens Apple's page in the browser sheet like Facebook (`signInInBrowser`, scopes `name email`), so it works on Android once Apple is set up in Supabase (SETUP §4b steps 3–4: Services ID and a 6-month client secret); iPhones keep Apple's native button. Code only, no rebuild.
    - Both browser providers now first read the backend's public `/auth/v1/settings` (publishable key only). Found while doing this: with a provider switched off, `signInWithOAuth` makes no request, so the sheet would have opened on Supabase's raw "provider is not enabled" JSON; now the app says "Signing in with Apple/Facebook isn't available right now. Sign in another way." and the browser stays closed. Unreadable settings fall back to opening the browser; offline shows the offline message.
    - Proof: Jest socialSignIn 38 (7 new: Android button order Apple → Google → Facebook, Apple's page and code exchange, Apple switched off, closing the sheet; Facebook switched off, settings unreadable, offline) and themes contrast; `npm run verify:fast` → 978 passed, typecheck and lint clean. `.maestro/social-sign-in.yaml` now taps Apple on Welcome (Apple is off locally) and expects the message, screenshot `social-apple-off-light`: passed in both e2e runs below.
    - Gap (D7): an Apple account made through the browser has no stored Apple token, so deleting it can't revoke Apple's access until that Apple ID signs in once on an iPhone. Follow-up once the Apple Developer account exists.
    - Pixel check: Welcome and Sign in show Continue with Apple first (black in light, white in dark); tapping it on cloud dev (Apple off) shows the "isn't available right now" message without opening a sheet; Facebook still opens. → Human: "works" (2026-12-01).
  - 2026-12-02: checklist items 5 (same email opens the existing account, no Terms step), 6 (Google-only account: no Change password; Delete account returns to Welcome) and 7 (email sign-in, Forgot password) → Human: "those checks work too". The interrupted Maestro flows have all passed since (e2e section above). Final `npm run verify:fast` (`artifacts/logs/verify-fast-6.1-final.log`) → 978 passed, typecheck and lint clean.
Device checklist (Pixel, cloud dev, after the setup):
1. Welcome shows Continue with Google, Continue with Facebook, then "or use your email"; Sign in shows them below the form.
2. Google with an account not used before → Google's account sheet → Finish sign-up with your Google name → tick the Terms → Continue → Home.
3. Sign out, Continue with Google again → you choose the account again → straight to Home (no Terms).
4. Facebook → Facebook's page in a sheet → log in → back in the app → Finish sign-up → Home. Closing the sheet instead does nothing.
5. If your Google email is the same as an existing email account, Google opens that same account (its journal and streak), with no Terms step.
6. On a Google-only account: Profile has no Change password; Delete account (on a throwaway account) works and returns to Welcome.
7. Email sign-in and Forgot password (code) still work.
Not verified / risks:
- Apple: code, tests and Deno only; device, entitlement and secrets: `BLOCKED: Apple Developer account`.
- `apple-token` is best effort: if it fails at first Apple sign-in, that account's Apple access isn't revoked at deletion until a later Apple sign-in stores a token.
- A social user who never accepts the Terms keeps an unused account until they sign in again or delete it from Finish sign-up.
- Accepting the Terms is enforced by the app's route guard; the database records it but data calls don't check it.
- Meta may ask for business verification when the Facebook app goes Live (6.4/6.5).
- The cloud Metro on 8081 was started before the new packages were installed; if the Pixel shows a red "module not found" screen, restart `npm run start:cloud`.
Follow-ups: Apple on both platforms once the Apple Developer account exists (SETUP §4b steps 3–5, then the iPhone check); store Apple tokens for accounts made on Android (D7 gap); renew the Apple client secret every 6 months.
Next: 6.2 Security review, when the human asks.

### 2026-12-01 · Home redesign (human's request, outside the PLAN tasks) · AWAITING DEVICE CHECK
The human asked for a more modern, cinematic Home: day cards with the neighbours peeking in, a slicker swipe, the study's description under the picture without scrolling, and long names that don't break mid-name.
Changed:
- `StudyCarousel` replaces the native pager. It's a horizontal ScrollView with three cards that snaps one card per swipe and opens on Today. The centre card takes 72% of the width (at most 440 pt), so about a sixth of each neighbour shows.
  - The neighbours' scale and dimming (0.92, 0.6), the cover parallax (24 pt) and the dots follow the scroll on the UI thread, with no React render per frame. With Reduce Motion only the dimming stays.
  - A settled swipe gives one selection haptic (expo-haptics is already installed).
- `StudyCard` replaces `StudyPage`. It shows the cover with a long dark fade (`scrim` token at 0–92%), a day chip (Today in orange), the title and scripture in cream over the fade, then the date and the summary cut to 3 lines.
  - **More** appears only when the summary is cut (an invisible copy measures the lines) and opens `/study/about/[id]`, a native form sheet (`StudySummarySheet`) with the whole summary and Open study.
  - The card's screen-reader label includes the scripture and summary.
- Horizontal scrolling for the summary, which the human offered as an option, isn't used: a sideways-scrolling text inside a sideways-swiping row fights the swipe. More covers long summaries instead.
- Header: the greeting is on a small line and the name on one line below it (it shrinks to 80%, then ends in "…"). Read out as "Good morning, <name>". The skeleton now has the card row's shape.
- Database: migration `20261201045419_home_studies_summary.sql` adds `summary` to `home_studies()` (drop and recreate; same body, checks and grants). The app reads it as optional, so a backend without it still loads. The local seed now has summaries.
  - Pushed to cloud dev with the human's standing OK for cloud dev pushes, so the Pixel preview shows summaries.
- Theme: tokens `scrim`, `onScrim` and `brandPanel` (the missing-cover panel), each with a contrast rule in `themes.test.ts`; `radii.xl` 24; `withAlpha()` for gradient stops.
- `.gitignore`: the Ralph loop's local state file.
Proof:
- `npm run verify:fast` → typecheck and lint clean, Jest 894 passed (876 before; new tests: carousel layout and swipe, summary and More, the summary sheet and its not-found case, long names, card labels, `withAlpha`, the summary mapping).
- `npm run test:db` → 795 passed (2 new: `home_studies` returns the summary, and null when there is none).
- `maestro test .maestro/home.yaml` (local stack, Metro 8082) → passed.
  - It covers: opens on Today; swipes both ways; a slow 2 s drag past halfway snaps to the next card, and a short slow drag springs back; dots; the summary; More, the sheet's full text and Open study; the card opens the reader.
- `npm run e2e -- --include-tags smoke,reader,streak,journal,library` (`artifacts/logs/e2e-home-redesign.log`) → 6 of 7 passed. Auth session failed once, when its Profile tap landed during a Fast Refresh caused by editing files mid-run (Metro logged two rebuilds then). Re-run alone with no edits: passed (88 steps completed, 1 skipped, 0 failed). `home.yaml` was re-run after the last edits (labels, dots): passed. The full suite wasn't run (no change to subflows, auth or route guards; the one new route is a sheet).
- Screenshots: `artifacts/screens/home-today-light.png`, `home-today-dark.png`, `home-tomorrow-light.png`, `home-yesterday-light.png`, `home-summary-sheet-light.png`, `home-summary-sheet-dark.png`.
  - Checked: the neighbours peek in on both sides (none left of Yesterday); the cream title reads on the fade; summary text, date and More are readable in light and dark; the sheet's contrast is right.
  - A real photo (local only, a bright river) was checked by hand: the photo stays visible and the title stays readable over white water.
Device checklist (Pixel, cloud dev):
1. Home opens on Today; Yesterday and Tomorrow peek in at the sides.
2. Swipe both ways: one card per swipe; the neighbours grow and brighten under your finger; a light tick when a card settles; a slow drag past halfway still moves on, and a short one springs back.
3. A study with a long summary shows 3 lines and More, and More opens the whole summary; Open study opens the reader.
4. With Remove animations on, cards only dim (no scaling or drift).
5. Your name stays on one line; set a very long name in Edit profile and check it ends in "…".
Follow-ups:
- `react-native-pager-view` is no longer used by the app. Removing it is a native change (needs a rebuild), so it stays until the next planned dev build.

### 2026-12-01 · Phase 5 complete (Android) · DONE (iOS BLOCKED: Apple Developer account)
Tasks 5.1 Profile and avatar, 5.2 Appearance, 5.3 Notification settings and the daily reminder, 5.4 Push for group posts: all ticked in PLAN.
**Verifier:** PASS on re-check (after its FAIL and the fixes, both logged below).
**Checks at the gate:**
- `npm run verify`: typecheck and lint clean, Jest 876, pgTAP 793 (re-run 793 after `02b62a1`), Deno 119.
- Full `npm run e2e`: 21/21 in 1h 18m 56s; tagged run (notifications, groups) 5/5 incl. the new `group-push-offer.yaml`.
- `npm run doctor`: 20/20.
**Device sign-off (human, 2026-12-01):** "everything is checked and works". Every step of the combined checklist (in the "Phase 5 gate: verifier PASS" entry) passed on Android: the Pixel on cloud dev, with the emulator signed in to the second account as the second phone.
- Phase 4 left-overs 1–6: locked join, live posts and read count, delete with reply, report and block, owner tools, moderation email and Hide post.
- 5.1/5.2, 7–9: change and remove photo, Cream after sign-out and on the second phone, deleting an account with a photo.
- 5.3, 10–13: permission asked in context, the reminder fired and opened today's study, the one-time "Read every day?" offer, mute and the blocked-notifications notice.
- 5.4, 14–16: "Hear about new posts?" on a fresh account, a real push that opened the group (step 15, logged below), and no push with New questions off, when muted, after blocking the author, or after sign-out.
- 17: motion, incl. Remove animations on.
**Still open (carried forward, not failures):**
- iOS for every Phase 5 task, incl. the APNs key in EAS: `BLOCKED: Apple Developer account`.
- Expired sessions don't remove the phone's push token; only Sign out does.
- No test names "a removed member gets no pushes" (it follows from reading `group_members`).
- The old Jest "worker failed to exit gracefully" warning.
- `create_group_post` could lock the parent post `for share` (from the Phase 4 gate).
**SPEC §12 questions for Phase 6:**
- Q7 moderators and Q3 who-read-today were deferred by the human to before launch; 6.4 store readiness needs Q7 (review notes on moderation).
- Q8 (studies edited after publishing) and Q9 (may the reader hide parts of Adobe's page) matter for 6.4's review notes.
- Q10 (English only?) affects 6.3's copy and dates checks.
- Q6 (what a subscription unlocks) stays Phase 7.
- Also deferred by the human and due in Phase 6: 1.6 legal pages published (by 6.4), and the Google/Expo account migrations (6.5).
Next: Phase 6 starts with 6.1 Sign in with Apple and Google (`[plan-first]`, `[human]`), when the human asks.

### 2026-12-01 · Task 5.4: Firebase set up, first real push delivered · checklist step 15 PASSED (Android)
- **Human:**
  - Created a Firebase project with the three Android apps (`net.grow365.app.dev`, `.preview`, `net.grow365.app`) and put `google-services.json` in the project folder.
  - Uploaded the FCM V1 service-account key to EAS themselves (`eas credentials`).
- **Claude:**
  - `google-services.json` is gitignored. `app.config.ts` sets `android.googleServicesFile` from the EAS file variable `GOOGLE_SERVICES_JSON`, or the local file, or leaves it out when neither exists, so CI and fresh clones still build. New app-config test.
  - `npx expo prebuild -p android --no-install` copied the file into the Android project; a new dev build was installed on the Pixel.
- **Registration:** the Pixel already allowed notifications, so it saved its token to cloud dev at once (`push_tokens`: 1 Android phone).
- **First post: `NO_RECIPIENTS`, correctly.** The human signed out on the Pixel to post from the second account; sign-out removes the phone's token. The post (04:02:53Z) came 47 s before the Pixel re-registered (04:03:40Z).
- **Second post: delivered.**
  - The emulator was pointed at the cloud Metro and signed in to the second account. Its window rendered black, so the human typed the email and password with `adb shell input text` in their own terminal, keeping the credentials out of the chat and logs.
  - Freezes on the emulator ("System UI isn't responding") came from memory starvation (commit 33.7 of 34.4 GB). Stopping our idle Gradle and Kotlin daemons and the local Metro freed about 6 GB.
  - Claude posted "Push test from the emulator" in Pixel Test → the function answered **200 `{"sent":1,"failed":0,"removed":0}`**. Expo's receipt for the ticket was **`{"status":"ok"}`**.
  - **The human confirmed the push arrived on the Pixel, and tapping it opened the group.**
- **Noticed, then fixed:** the 30-minute receipts calls timed out in pg_net.
  - `net._http_response`: "Timeout of 5000 ms reached", about 4.9 s in the request/response stage, while the function cold-started. A cold start could cut off a new-post push or a moderator email the same way.
  - New migration `20261201042848_webhook_timeouts.sql` re-creates `private.notify_new_report()` and `private.call_notify_group_post(jsonb)` with `timeout_milliseconds := 30000`; the earlier migrations aren't edited. pg_net sends after commit, so posting never waits.
  - pgTAP: the two queue-shape assertions now expect 30000; **793 passed**.
  - Cloud dev: the dry run listed only this migration, which was then pushed.
- The emulator stays signed in to the second account on cloud dev for the rest of the checklist.

### 2026-12-01 · Phase 5 gate: verifier PASS · AWAITING DEVICE CHECK (combined Phase 4 + Phase 5 checklist, with the human)
**Verifier re-check: PASS.**
- With nothing else running, `npm run verify` exits 0: typecheck and lint clean, Jest **876**, pgTAP **793**, Deno **119**.
- It confirmed each fix of its FAIL (Jest workers, the first-group offer flow and screenshots, the lint reason, PLAN status, logging).
- Its notes:
  - **Cloud deploy of the chunked function:** it thought the deployed function was older than `3f81dd5`. It isn't: `functions deploy notify-group-post --yes` ran (Deployed) just before that commit.
  - **New flow with the others:** `group-push-offer.yaml` had only run alone. Tagged run after `db reset` (notifications, groups): **5/5 Flows Passed in 22m 4s** (`artifacts/logs/e2e-phase5-tagged.log`: Group push offer, Groups create, Groups discussion, Groups join, Notifications).
  - **Still open:** expired sessions keep the phone's token; no test names "a removed member gets no pushes" (it's implicit in reading `group_members`); the old Jest "worker failed to exit" warning.
**Combined device checklist** (to run with the human; Pixel on cloud dev with the current dev build, plus a second account on another phone; iPhone: `BLOCKED: Apple Developer account`):
Phase 4 (left from the combined Phase 4 list):
1. Join a locked group with a wrong password (refused), then the right one.   [ ] Android
2. With the second phone in the same group: each sees the other's message and question live; "N of M read today" updates after one of you reads.   [ ] Android
3. Delete a post that has a reply: the post and its reply disappear on both phones.   [ ] Android
4. Report a post from the second account, then Block its author: their posts disappear for you only; Unblock brings them back.   [ ] Android
5. Owner tools with a second member: remove a member, make another member owner, leave the group.   [ ] Android
6. Moderation: report from the second account → the email arrives without the text → Profile → Moderation → Hide post: the post and its replies disappear for the other account.   [ ] Android
5.1/5.2 (left from their list):
7. Edit profile → Change photo, then Remove photo → confirm: the initial is back everywhere. (Set your own photo again after.)   [ ] Android
8. Pick Cream, sign out: Welcome is in Cream. Sign in on the second phone with the same account: it switches to the account's theme.   [ ] Android
9. Delete a test account that has a photo: it's deleted, and its avatars folder is gone in Supabase Storage.   [ ] Android
5.3 (Pixel):
10. Profile → Notifications: no prompt has appeared before. Turn on the reminder → the system prompt → Allow → Time 7:00 am.   [ ] Android
11. Set the time 2–3 minutes ahead, lock the phone: "Today's study is ready" arrives (Android may be a few minutes late); tap it and today's study opens.   [ ] Android
12. On a fresh account, read a whole study: Home offers "Read every day?" once; Not now makes it go away for good.   [ ] Android
13. Group info → Mute notifications on and off: it stays as set after reopening. Turn notifications off for Grow365 in phone settings: Profile → Notifications shows the notice with Open phone settings.   [ ] Android
5.4 (after Firebase and FCM are set up and the Pixel is rebuilt):
14. First time in a group on a fresh account: "Hear about new posts?" → Turn on notifications → Allow.   [ ] Android
15. From the second account, post a message: a push arrives (title the group, body "Name: text"); tap it and the group opens.   [x] Android (2026-12-01: human confirmed)
16. With New questions off, a question sends no push; with the group muted, nothing arrives; after blocking the author, nothing from them; after signing out, nothing for that account.   [ ] Android
All phases:
17. Motion: feeds, sheets, the new cards and switches feel smooth; fine with Remove animations on.   [ ] Android
Human setup for 5.4 (Android pushes):
- (a) Create a Firebase project and an Android app with package `net.grow365.app.dev`, then download `google-services.json`.
- (b) Claude adds it to the app config (`android.googleServicesFile`), then prebuilds and rebuilds.
- (c) Upload an FCM V1 service-account key to EAS (`eas credentials`, needs your OK).
After the checklist: the "Phase 5 complete" entry, tick 5.1–5.4 in PLAN (5.4 once pushes work), commit, push to GitHub.

### 2026-12-01 · Phase 5 gate: full e2e PASSED, verifier FAIL, fixes · AWAITING verifier re-run and DEVICE CHECK
**Full suite** (emulator, local stack after `db reset`, Metro 8082): **21/21 Flows Passed in 1h 18m 56s** (`artifacts/logs/e2e-phase5-gate.log`). It ran after `e7cac3f`, so it covers 5.4's sign-out change. Groups discussion took 14m 25s while the Pixel build shared the CPU.
**`npm run doctor`:** 20/20 checks passed; dependencies up to date.
**`npm run verify`:**
- The first run after the e2e suite failed 1 pgTAP test: `notification_prefs` "only each owner's own changes landed".
  - The test read the whole table, and the Notifications flow had left its own row.
  - Fix `bf6d22c`: the file clears the table first, inside its rolled-back transaction. No assertion changed.
- Then **PASS**: typecheck and lint clean; Jest 875; pgTAP 793; Deno 119.
**Verifier verdict: FAIL.** Security, migrations, account deletion and the claimed counts all held. The failures and fixes:
1. **A flaky Jest test.** The first test of `deleteAccount.test.tsx` timed out at 5 s in a full run, and a Stop-hook run failed 14 tests the same way.
   - Root cause: the first test of a full-app suite pays for the first render (678 ms on an idle machine, against about 200 ms for the rest). Two full Jest runs at once (the verifier's plus the Stop hook's, each with cores-1 workers) beside the emulator oversubscribe the CPU past 5 s. Alone, the suites pass (25/25 in 18 s; 11/11).
   - Fix: Jest `maxWorkers: "50%"` (package.json), so overlapping runs can't starve each other. The 5 s timeout is unchanged.
   - The "worker failed to exit gracefully" warning predates Phase 5 (noted at the Phase 4 gate) and is still open.
2. **No Maestro proof for the first-group offer.** New flow `.maestro/group-push-offer.yaml` (tags notifications, groups).
   - It resets the notification permission, starts a group on a fresh account, and checks "Hear about new posts?" appears with no system prompt.
   - Screenshots `group-push-offer-light/dark` (checked: readable, brand-blue button, cream or navy card).
   - Not now closes it without a prompt, and it stays gone after reopening the group; the group is deleted at the end.
   - Result: all steps completed, none failed.
3. **The blanket `eslint-disable` in `src/test/notificationsMock.js`** now says why: a CommonJS Jest stand-in outside the TypeScript project.
4. **Out-of-date PLAN status lines** for 5.1 and 5.2 are updated.
5. **`bf6d22c` wasn't logged:** it is now (above).
Also acted on:
- `notify-group-post` reads prefs, blockers and tokens 50 user ids at a time, so a 200-member group never builds an oversized query string.
- `unregisterThisPhone` keeps the token on the phone when the server delete returns an error (new Jest test), so a later sign-out can still clear it.
- SPEC R9 now records that replies notify like posts (the built default; the ministry may limit it) and how token ownership moves.
Corrections:
- The 5.3 entry says tapping the reminder "opened today's study in the reader". The screenshot shows the reader on today's study, still loading ("Opening the study…"). The navigation is proven; the page load isn't shown in that shot (the Reader flow covers page loading).
- 5.4's mutant results can't be reproduced from the repo; the scripts were in the session's scratchpad.
Still open from the verifier (not failures):
- Expired sessions don't remove the phone's token; only Sign out does.
- A member removed from a group stops getting pushes only because recipients are read from `group_members`. No test names it.
Next: re-run the verifier, then the combined device checklist with the human.

### 2026-12-01 · Task 5.4 Push for group posts · AWAITING HUMAN (Firebase/FCM for Android pushes; iOS BLOCKED: Apple Developer account) and DEVICE CHECK
Plan approved by the human (2026-12-01): build as proposed, add a first-group ask, show the text on the lock screen, keep the reminder best-effort. This finishes the entry below.
Changed (app side, after the backend in `bb90927`):
- `notifications/lib/pushToken.ts`:
  - `registerThisPhone`: real phones only (`expo-device`), only when notifications are allowed (never asks), Expo token with the EAS project id → `register_push_token`. The token is kept on the phone.
  - `unregisterThisPhone`: deletes the account's row for this phone's token.
- `NotificationsRoot`: `PushRegistration` registers at start, when the app returns to the front, the moment notifications are allowed in the app (`onNotificationsAllowed` in `reminder.ts`), and on a renewed token.
- `useSignOut` removes this phone's token before signing out.
- `GroupPushOffer`, the one-time "Hear about new posts?" card in group home. It's marked due the first time someone is in a group, and shows only while the phone hasn't been asked; it closes itself if notifications are already allowed or refused.
  - The offer store now serves both offers (`reminder`, `group-push`).
- SPEC: R9 built notes (third ask, recipients, receipts, Q5); §5 `push_tokens` row (read and delete own; insert via RPC); §6 `register_push_token` and `notify-group-post`; §12 Q5 answered.
Proof:
- `npm run verify:fast`: typecheck and lint clean, Jest **875 passed** (57 suites). New: `Push.test.tsx` (8), group push offer (5).
- `npm run test:db`: **793 passed**. `npm run test:functions`: **119 passed** (`notify-group-post`: 35).
- **Mutants: 13/13 caught.**
  - Function: muted still notified, blockers notified, toggles ignored, author notified, dead tokens kept.
  - App: registers without permission, registers on emulators, sign-out keeps the token.
  - SQL: register for anyone, delete anyone's token, hidden posts notify, direct inserts allowed, no token validation.
- **Local end to end** (local stack restarted so the runtime loads the new function; Vault values set locally): a new post went through the trigger, pg_net and Kong to `notify-group-post` → **200 `{"sent":0,"failed":0,"skipped":"NO_RECIPIENTS"}`** (no phone registered). The receipts call → **200 `{"checked":0,"removed":0}`**. No real Expo call was made.
- **Cloud dev:**
  - The dry run listed only `20261130235752_group_push.sql`; it was then pushed.
  - `functions deploy notify-group-post` done.
  - `NOTIFY_GROUP_POST_SECRET`: random, set from a temporary env file (deleted, never printed).
  - Vault `notify_group_post_url` and `notify_group_post_secret` set (read-only check: 2 names).
  - The cron job `check-push-receipts` exists.
  - A call without the secret gets the function's own `401 BAD_SECRET`.
Not verified / needs the human:
- **Android pushes need Firebase:**
  1. a Firebase project for the Android package;
  2. its `google-services.json` in the app config (then prebuild and a new build);
  3. an FCM V1 service account key uploaded to EAS (`eas credentials`, needs the human's OK).
  - Until then `getExpoPushTokenAsync` fails on Android and the app quietly skips registration. Nothing breaks, but no push arrives.
- iPhone: APNs through EAS credentials. `BLOCKED: Apple Developer account`.
- The emulator can't show real pushes without FCM. Recipient rules and Expo handling are proven in Deno, the wiring end to end locally.
- If sign-out happens offline, the token stays on the old account until the next person on that phone registers (which moves it).
Device check (human, after the Firebase steps and a new build; Pixel plus a second phone or account):
1. Open a group for the first time on a fresh account: "Hear about new posts?" → Turn on notifications → Allow.   [ ] Android
2. From the other account, post a message in that group: a push arrives with the group as title and "Name: text"; tap it and the group opens.   [ ] Android
3. Post a question with New questions off on the receiving phone: no push. Mute the group: no push for messages either.   [ ] Android
4. Block the author: no more pushes from them. Sign out: no pushes for that account on this phone.   [ ] Android

### 2026-12-01 · Task 5.4 Push for group posts · IN PROGRESS (backend done locally; app side next)
Plan approved by the human (2026-12-01), with three decisions:
- Also ask in context after joining or creating a first group (to be added to R9).
- Show the message text on the lock screen (open question 5 answered).
- Keep the daily reminder best-effort.
Done so far:
- **Migration `20261130235752_group_push.sql`:**
  - `push_tokens` (own read and delete RLS; registered through `register_push_token`, which validates the token, moves it to the account now on the phone, and keeps 10 per account).
  - `push_receipts_pending` (server only).
  - Trigger `group_posts_notify_members` (pg_net to `notify-group-post`, only with the Vault values).
  - pg_cron `check-push-receipts` every 30 minutes.
- **Edge Function `notify-group-post`:** pure modules for recipients, message, Expo calls and the handler, wired in `index.ts`; `verify_jwt = false` in `config.toml`.
- **Proof:** pgTAP **793 passed** (new `group_push.test.sql`, 41 tests; security allowlist +`register_push_token`). Deno **119 passed** (35 new).
Left:
- App: register the token after sign-in on real phones when permission is granted; remove it on sign-out; the one-time first-group card; Jest tests.
- SPEC updates.
- SQL and app mutants.
- Cloud dev: push the migration, deploy the function, set `NOTIFY_GROUP_POST_SECRET`, and add the two Vault values.
- Human: Firebase project, `google-services.json` and the FCM key in EAS (`eas credentials` needs an OK); new Pixel build; Phase 5 gate and the device checklists.

### 2026-12-01 · Task 5.3 Notification settings and the daily reminder · AWAITING DEVICE CHECK (Pixel needs a new dev build; iOS BLOCKED: Apple Developer account)
Human: "yes, start 5.3, you have my ok for anything that pushes to cloud dev. complete phase 5". The device checklists are to be run together once Phase 5 is done.
Changed:
- **Package:** `expo-notifications` ~58.1.10 via `npx expo install` (in the pinned stack; native, so new dev builds). The time picker is `@expo/ui`'s DateTimePicker, already a dependency, so no other new native code.
- **Migration `20261130205929_notification_prefs.sql`:**
  - One row per user, with the R9 defaults: reminder off at 07:00, group messages and questions on. Whole-minute times only. `updated_at` set by trigger. `on delete cascade` from auth.users (R10).
  - RLS: own select, insert and update for `authenticated` only; no delete; anon has nothing. Column grants exclude `updated_at`.
  - `user_id` needs update too, because PostgREST's upsert sets `user_id = excluded.user_id`. The emulator caught that (42501 on the first save); the update policy's `with check` keeps the row on its owner.
- **App, `src/features/notifications/`:**
  - `lib/reminder.ts`: three Android channels (Daily reminder, Group messages, Group questions).
    - Permission is asked only through `askForNotificationPermission` (channels first, never again after a refusal).
    - One repeating daily notification (`grow365-daily-reminder`), left alone if it's already at that time.
    - `syncDailyReminder` schedules it only when it's on and the phone allows notifications; otherwise it cancels.
  - `api/prefs.ts`: query and an optimistic, serialised upsert of only the changed columns.
  - `components/NotificationsRoot.tsx` (mounted in the root layout):
    - Creates the channels.
    - Keeps the reminder matching the settings, rechecking when the app returns to the front.
    - Opens what a tapped notification is about: the reminder opens today's study (Home if none); a group notification opens its group, ready for 5.4. Covers a tap that started the app.
    - Removes the reminder on sign-out.
  - `components/NotificationsScreen.tsx` (Profile → Notifications):
    - Daily reminder switch and time: the Android system clock dialog, or the iOS compact time button.
    - New messages and New questions switches.
    - Blocked notice with Open phone settings; loading, error and offline states; save errors put the switch back.
  - `components/ReminderOffer.tsx` with `lib/reminderOfferStore.ts`: Home's one-time "Read every day?" card after the first finished study (the reader marks it due). Turn on reminder asks for permission; Not now never asks.
- **Groups:** Group info gains a Notifications section with Mute notifications (the caller's own `group_members.muted`, optimistic, own-row filter).
- **Shared:**
  - `components/form/SwitchRow.tsx`: the whole row is one accessible switch; the Android thumb uses theme tokens.
  - `lib/dates.ts`: clock-time helpers.
  - `lib/errors.ts`: `notificationPrefsErrorMessage`.
  - Profile has a Notifications row ("Reminder 7:00 am" or "Reminder off") beside Appearance.
- **Config:**
  - `expo-notifications` plugin: a white 96 px tree icon from `scripts/make-icons.mjs`, tinted `#004080`.
  - `SCHEDULE_EXACT_ALARM` and `USE_EXACT_ALARM` blocked. The built app has `POST_NOTIFICATIONS` (not granted until asked) and `RECEIVE_BOOT_COMPLETED`.
- **Tests infrastructure:**
  - A stateful `expo-notifications` stand-in (`src/test/notificationsMock.js`), reset by the new `jest.afterEnv.js` (setupFilesAfterEnv).
  - A `@expo/ui` time-picker stand-in.
  - The fake Supabase client now supports `upsert` and keeps a `notification_prefs` row.
- **Docs:** SPEC §2 (Profile, Group info), R9 built notes; STORE_COMPLIANCE notification permission row.
Proof:
- **`npm run verify:fast`:** typecheck and lint clean, Jest **862 passed** (56 suites; 807 before).
  - New: `reminder.test.ts` (15: channels, permission in context, schedule/move/cancel, sync, tap targets), `prefs.test.ts` (4), `Notifications.test.tsx` (26), Group info mute (3), reader offer (2), dates (4), app-config (1).
- **`npm run test:db`:** **752 passed** (22 files).
  - New `notification_prefs.test.sql` (33): defaults, own-row RLS for every operation, the exact PostgREST upsert, other user and anon refused, protected columns, trigger, grants, and a per-policy expression check.
  - `account_deletion.test.sql` +2: settings removed with the account.
- **SQL mutants: 10/10 caught:** select anyone, insert anyone, update anyone, app sets `updated_at`, deletes allowed, seconds allowed, reminder on by default, no cascade, anon reads, no trigger.
  - "Update anyone" was missed at first, because the SELECT policy masks UPDATE. The per-policy expression test was added and now catches it.
- **App mutants: 8/8 caught:** schedules without permission, asks again after a refusal, reminder kept after sign-out, saved without asking, reader never offers, saves every column, tap opens anything, mute without the own-row filter.
- **Emulator** (local stack, new dev build after `npx expo prebuild -p android --no-install`):
  - The Notifications flow passes. Permission is prompted only on turning the reminder on, not at launch.
  - **The reminder fired:** set for 08:50, it was in the notification list by 08:54 on the `daily-reminder` channel, tinted `#004080`, "Today's study is ready" (`artifacts/screens/reminder-in-shade.png`). Android then re-armed it for 2026-12-02 08:50 (`dumpsys alarm`).
  - **Tapping it opened today's study** in the reader (`reminder-tap-opens-study.png`).
- **Maestro:** new `notifications.yaml` (tag `notifications`) and `subflows/pick-time-0830.yaml`.
  - The flow resets the permission, checks no prompt at launch, then the defaults, the prompt in context, picking 8:30 on the system clock, a group toggle, the Profile row, the settings after a restart, and mute/unmute in Group info of a new group (then deleted).
  - **Tagged run after `db reset`: 14/14 Flows Passed in 27m 3s** (`artifacts/logs/e2e-5.3.log`; tags notifications, profile, home, groups, discussion, moderation, reader, streak, smoke).
- **Screenshots checked:**
  - `notifications-defaults-light/dark`, `notifications-reminder-0830-light/dark`: readable in both themes, brand-blue switches, time in the link colour.
  - `notifications-permission-prompt`: the system prompt over the screen.
  - `group-info-muted-light/dark`, `profile-notifications-row-light`.
  - Found and fixed on the way:
    - A brand-blue accent made the Android clock dialog's selected hour dark on dark, so the dialog keeps its Material colours (iOS keeps the tint).
    - Android painted switch thumbs in the phone's teal accent, so the thumb now uses theme tokens.
- **Cloud dev:** `db push --remote --dry-run` listed only `20261130205929_notification_prefs.sql`, then pushed. Remote matches. Anonymous read and insert are refused (401, 42501).
Not verified / risks:
- **Android delivery is best-effort.** Without the exact-alarm permission (blocked on purpose: Play restricts it), Android scheduled tomorrow's reminder with a one-hour window, so it may arrive up to about an hour late.
  - On the emulator, a reminder minutes away arrived within its 5-minute window.
  - On-time delivery would need people to allow "Alarms & reminders" in the phone's settings. That's a question for the human.
- iPhone: `BLOCKED: Apple Developer account`. The iOS compact picker and the calendar trigger are untested on a device.
- The Pixel needs a new dev build (new native module) before its device check.
- Group toggles and mute only matter once 5.4 sends pushes.
Device check (human, with the Phase 5 checklists at the end; Pixel, cloud dev, after the new build):
1. Profile → Notifications: reminder off, group toggles on. No notification prompt appeared at any point before this.   [ ] Android
2. Turn the reminder on: the system prompt appears → Allow → the switch is on, with Time 7:00 am.   [ ] Android
3. Set the time 2–3 minutes ahead, lock the phone: the reminder arrives within a few minutes, titled "Today's study is ready". Tap it: today's study opens.   [ ] Android
4. Turn the reminder off: no reminder at that time the next day.   [ ] Android
5. Read a whole study on a fresh account: Home then offers "Read every day?" once; Not now makes it go away for good.   [ ] Android
6. Group info → Mute notifications on and off; it stays as set after reopening the app.   [ ] Android
7. Phone settings → Grow365 → Notifications off; reopen Profile → Notifications: the notice with Open phone settings shows.   [ ] Android
Next: task 5.4 (`[plan-first]`): a short plan for the human's approval.

### 2026-12-01 · Fixes from the Pixel check: stale name at launch, password manager on group passwords · DONE (5.1/5.2 still AWAITING DEVICE CHECK)
Human: "run the fixes".
1. **Stale name at launch (5.1).**
   - Home's greeting and the Profile header used the sign-up name from the session until the profile loaded. After a rename, a cold start showed the old name and initial for about a second.
   - Now, while the profile loads, the name's place is held by a placeholder bar ("Loading your name"; `home-name-loading`, `profile-name-loading`), and the avatar is an empty circle.
   - The sign-up name appears only when the profile can't load (offline).
   - Home keeps a two-line height while loading, so nothing jumps when the name arrives.
   - Files: `HomeScreen.tsx`, `ProfileHeader.tsx`.
2. **Password manager on group passwords (4.2/4.3).**
   - Tapping a group password field opened Google Password Manager with the account's saved sign-in passwords.
   - First attempt: `importantForAutofill="no"` with `textContentType="none"`. Tests passed, but the Pixel still showed the sheet, and the autofill session was flagged as a password-input request (`dumpsys autofill`, `flags: 4`). Android's autofill fills masked password inputs whatever they ask for.
   - Fix: group passwords are plain text fields with no suggestions and no Show/Hide. They're a join code the owner shares, not anyone's account password.
   - One shared constant (`groups/components/groupPasswordInput.ts`) for all five fields: New group ×2, Join, Change password ×2. The "type it twice" fields stay (SPEC §2).
   - Account password fields (sign-in, sign-up, change, reset, delete account) are unchanged.
Proof:
- **Tests first:**
  - 3 group tests failed before the fix: masked fields, no autofill opt-out.
  - 2 loading tests failed before the fix: the sign-up name showed while loading.
  - A third test pins the offline fallback to the sign-up name.
- **`npm run verify:fast`:** typecheck and lint clean, Jest **807 passed** (53 suites; 801 before).
- **Pixel (cloud dev; the JavaScript reached it through the human's Metro):**
  - Cold start captured frame by frame: "Good morning," + placeholder + empty circle, then "Good morning, NadunChan" + photo in the same place (`artifacts/screens/pixel-fix-relaunch/frame-11.png`, `frame-14.png`).
  - After a fresh app start, New group's two password fields and Pixel Test's Change password sheet: plain fields, plain keyboard, no Password Manager sheet and no saved-account suggestions (`pixel-fix-create-plain.png`, `pixel-fix-change-sheet.png`).
  - The sheet was cancelled, so Pixel Test's password is unchanged.
- **Maestro** (emulator, local stack after `db reset`): tags groups, discussion, moderation, profile, home and smoke.
  - **11/11 Flows Passed in 22m 1s** (`artifacts/logs/e2e-fixes-2026-12-01.log`): Auth session, Delete account, Groups create, Groups discussion, Groups join, Health, Home, Launch, Moderation, Profile links, Profile.
  - Screenshots checked: `join-wrong-dark` shows the typed group password in plain text with the wrong-password message; `profile-header-light` loads the saved name.
  - The full suite wasn't run (human: "don't need to run a full suite now").
- **Stop hook:** one Stop-hook failure was reported to the human while the emulator and Maestro run were loading the PC. A manual rerun right after passed: typecheck, lint and Jest 807/807. Most likely the hook's 5-minute limit or a slow test under load.

### 2026-12-01 · Device checklists, single-account steps driven by Claude on the Pixel · PASSED · rest AWAITING the human
Human: "phone is free now, drive the single-account steps". All steps ran on the Pixel (cloud dev, the human's account) through Maestro and adb. Screenshots are in `artifacts/screens/pixel-*`.
Before I started, the human had already set their own photo and the name "NadunChan" on the phone. That covers the start of 5.1 step 2 and shows the cloud `avatars` bucket accepts a real upload. I did not replace or remove their photo.
5.1/5.2 checklist:
1. **Pass.** Header shows name, email, both streaks (4 days), "Member since November 2026" and Australia/Sydney; pull to refresh works.
2. **Pass (by the human).** Their photo shows on Profile, Edit profile, Home's profile button, their group posts, the "read today" row and Group info → Members. "Photo saved." itself wasn't seen by me.
3. **Not run.** Change, then Remove, would have discarded the human's own photo. Left for the human (Remove is covered by `profile.yaml` on the emulator).
4. **Pass.** Renamed to "Nadun Test": "Name saved."; Home showed "Good morning, Nadun Test"; a new group post and Group info → Members showed it. Then renamed back to "NadunChan" ("Name saved.").
5. **Pass.** Airplane mode on (adb), Change photo: the picker opened, the test image was chosen and cropped square (brand-blue crop toolbar), then "You're offline. Connect, then choose the photo again." The old photo stayed. Airplane mode then off.
6. **Pass.** Light, Cream and Dark applied at once on Profile, Home, Journal and Groups.
   - System followed the phone: light with the phone's dark mode off, dark with it on. The phone's dark mode was restored to on, as it was.
   - In Dark, today's study opened in the reader with the app header dark and the study page in its own design.
7. **Pass, sign-out part not run.** Picked Cream, force-stopped the app, relaunched and captured 25 frames: brand-blue splash, then the dev client's grey bundle-download screen (dev build only), then the first app frame already in Cream. No flash of another theme. Sign-out wasn't run, because I don't have the account password to sign back in.
8. **Not run** (needs the second phone).
9. **Not run** (needs a test account to delete).
10. **Not judged** (motion needs a person).
Then the theme was set back to Dark, the account's theme before the check.
Phase 4 combined checklist:
1. **Pass.** My groups and Discover; search "Killara" shows only Killara; locked groups show the lock.
2. **Not run.** Every group on cloud dev was started by this account, so there's nothing to join; it needs the second account.
3. **Pass.** Created "Claude Device Check" with a password: the group opened with "You started this group", "Asks for a password to join" and 1 member, and it was in My groups.
4. **Partly.** A message posted and showed with the photo. The other phone's live view and the read-count change were not checked.
5. **Partly.** Reply, edit within 15 minutes (shows "Edited"), then Delete on the post with a reply: both gone, "No posts yet". The other phone's view was not checked.
6. **Not run** (needs another author's post).
7. **Partly.** Edited the group's details and removed its password ("Open to everyone"); the change-password sheet opened. Remove member, transfer owner and leave need a second member.
8. **Not run** (needs the second account and the email inbox). Profile shows "Moderation: 0 open reports" for this account.
9. **Pass.** Deleted "Claude Device Check" after the confirmation; it's gone from Groups.
10. **Not judged.**
Found during the check (not fixed yet; proposed below):
- **Name flicker on cold start (5.1).** Home first shows the sign-up name ("Nadun") and the initial for about a second, then the saved name and photo once the profile loads. The fallback comes from the auth user metadata, which a rename doesn't update. Fix options: update the metadata on Save name, or keep the last profile on the phone.
- **Autofill on group passwords (4.2).** Tapping the group password field on New group opens Google Password Manager, offering the account's saved sign-in passwords. Fix: mark the group password inputs as not autofillable (`autoComplete="off"`, `importantForAutofill="no"`; `textContentType` none on iOS).
- Script quirks (not app faults): `eraseText` after a tap left part of a post's text ("…(edited)m Claude"); Dpad Down moved focus from the group name to the description, so the edit landed there.
Left on the phone: `avatar-test-photo.png` (a grey test image) in the Pixel's gallery; the edited post's test text was deleted with the post.
Still for the human: 5.1/5.2 steps 3, 7 (sign-out part), 8, 9, 10; Phase 4 steps 2, 4–8 (second-account parts) and 10.

### 2026-12-01 · Cloud dev and Pixel build for 5.1/5.2 · DONE · device checklists AWAITING the human
Human: "ok to push to cloud dev. run the phase 4 combined checklist. run the next checklists too".
- **Cloud dev (Grow365-data):**
  - `db push --remote --dry-run` listed only `20261130103141_avatars_bucket.sql`, no seeds. Then `db push --remote --yes` applied it; `migration list --linked` shows local and remote matching (16 of 16).
  - `functions deploy delete-account --yes` deployed it.
- **Live check on cloud dev**, publishable key only:
  - Anonymous upload into `avatars` → refused, `new row violates row-level security policy`.
  - Anonymous listing → `[]`.
- **Pixel:** stopped my own local Metro (8082). `npx expo run:android -d 57021FDCH0031G --no-bundler` built (3m 12s) and installed the new dev build, which loads from the human's cloud Metro (8081). `dumpsys package` shows no CAMERA, RECORD_AUDIO, storage or READ_MEDIA_* permissions.
- **Device checklists: started, then stopped.**
  - Checklist step 1 (5.1) on the Pixel via Maestro: the Profile header shows the name, email, both streaks (4 days), "Member since November 2026" and Australia/Sydney.
  - Appearance then showed "Dark": the account's saved theme. ThemeSync took it at first sign-in, as designed.
  - The human was using the Pixel at the same time (creating a group), so automated taps landed on the wrong screens. I stopped driving the phone.
  - Maestro's `addMedia` put `avatar-test-photo.png` (a grey test image) into the Pixel's photo gallery. The human can delete it.
  - Steps that need a second account, the email inbox, a test account to delete, or a judgement of feel (motion) can't be automated here anyway.
- The Phase 4 checklist and the 5.1/5.2 checklist below stay open for the human.

### 2026-11-30 · Tasks 5.1 Profile and avatar, 5.2 Appearance · AWAITING DEVICE CHECK (and cloud dev steps that need the human's OK)
Built while the Phase 4 gate waits for its device sign-off (the human asked to continue with 5.1 and 5.2). Neither task is ticked.
Changed:
- **Packages:** `expo-image-picker` ~58.0.10 and `expo-image-manipulator` ~58.0.16 via `npx expo install`. Both are in the pinned stack (CLAUDE.md, Device), and both are native, so every phone needs a new dev build.
- **`app.config.ts`:** the `expo-image-picker` plugin with no camera or microphone (`cameraPermission: false`, `microphonePermission: false`), a photo-library usage text for iOS, and a brand-blue crop toolbar. `blockedPermissions` gains `READ_EXTERNAL_STORAGE` and `WRITE_EXTERNAL_STORAGE`, which the library declares.
- **Migration `20261130103141_avatars_bucket.sql`:** the `avatars` bucket (public, 1 MB, JPEG/PNG/WebP). Four policies on `storage.objects` for `authenticated` only (select, insert, update, delete), each limited to files directly in the caller's own folder `{auth.uid()}/`. No anon policy.
- **`delete-account`:** a new pure `avatars.ts` (`removeAvatarFolder`: lists and removes 100 at a time, ignores folder placeholders, stops after 20 rounds). The handler removes the avatar folder before deleting the auth user; if that fails, it answers `500 DELETE_FAILED` and keeps the account, logging a code only.
- **App, 5.1:**
  - `features/profile/api/profile.ts`: query keys, `useMyProfile`, and updates (name, photo, removal, theme). Updates go through RLS with `select` back, and an empty answer counts as a failure.
  - `lib/avatarImage.ts`: decodes at most 2048 px, takes the centre square, resizes to 512, then saves JPEG at 0.85 → 0.7 → 0.55 → 0.4 until it fits 1 MB.
  - `ProfileHeader`: photo in an orange ring, name, email, both streaks, member since, timezone, with error/offline and Try again.
  - `EditProfileScreen`: Choose/Change photo, Remove photo (confirm), name with Save name. Loading, error and offline states.
  - Profile now has Edit profile, the Appearance row (showing the current theme), pull to refresh, and "Grow365 version 1.0.0".
  - Home greets with the saved name and shows the photo on its profile button.
  - Helpers: `formatMemberSince` (dates), `displayNameErrorMessage` and `avatarErrorMessage` (errors), `displayNameSchema` exported from the auth schemas.
- **App, 5.2:**
  - `theme/themeStore.ts`: the choice on this phone, plus "unsynced" per account.
  - `ThemeProvider` reads the stored choice before rendering (the splash covers it) and saves every change.
  - `features/settings/api/theme.ts`: `useChooseTheme` (apply, keep, save to `profiles.theme`, serialised saves) and `ThemeSync`, mounted for signed-in users. It runs once per sign-in: it sends an unsynced choice, or else takes the account's theme, and never overrides a pick already made in this session.
  - `AppearanceScreen`: four radio rows, each with a small preview drawn in that theme's colours. The old `ThemePicker` (and its test) is removed.
- **Routes:** `profile/edit` and `profile/appearance`, both with the native header.
- **Docs:** SPEC §2 Profile, R8, R12, the §6 `delete-account` row; STORE_COMPLIANCE photo permissions; PLAN status lines.
Proof:
- **`npm run verify:fast`:** typecheck and lint clean, Jest **801 passed** (53 suites; 765 before).
  - New tests: `EditProfile.test.tsx` (16), `avatarImage.test.ts` (9), `Appearance.test.tsx` (7), `themeStore.test.ts` (4), plus 3 new in `ThemeProvider.test.tsx` and the app-config picker check.
  - Profile and Moderation tests were updated for the new screen.
- **`npm run test:db`:** **717 passed** (21 files). `storage.test.sql` has 29 tests: 21 new for avatars.
  - Bucket limits; one policy per operation for `authenticated` only; every policy scoped to the caller's folder.
  - Upload into own folder; refused into another's folder, at the root, in a subfolder, or with the user id deeper in the path.
  - Lists only own files; rename within own folder; can't move into another's folder; another's file unchanged after update and delete attempts.
  - Anon can't upload or list; `avatar_path` can't point at another user's file.
  - The listing check uses `set_eq`, because user-id folders sort randomly; the first version was flaky because of that. Five repeat runs pass.
- **SQL mutants: 8/8 caught.** Insert anywhere, no depth check, list everyone, delete anyone's, update anyone's, anon may list, 5 MB limit, any file type.
  - Delete anyone's and update anyone's were missed at first: Postgres limits UPDATE/DELETE to rows the SELECT policy shows. A policy-expression test was added so each policy stands on its own.
- **`npm run test:functions`:** **84 passed** (75 before). Avatar removal in order before deletion; a failed removal keeps the account. `avatars_test.ts` covers pages, an empty folder, placeholders, list and remove errors, and silent no-op removes.
- **App and function mutants: 7/7 caught.** Old photo not removed, upsert, new file kept after a failed profile update, no 1 MB check, unsynced theme ignored, theme not stored, delete-account skips avatars.
- **Live Storage API checks** (local stack, Alice's session):
  - Own folder → 200; Bob's folder → 403 RLS; anon → 403.
  - 1 MB + 1 byte → 413 `EntityTooLarge`; `text/plain` → 415 `InvalidMimeType`.
- **The saved avatar**, from the emulator: `{alice}/{uuid}.jpg`, `image/jpeg`, 8,556 bytes, **512×512** (read from the JPEG header), public URL 200.
- **Built app permissions** (`dumpsys package` on the emulator): no CAMERA, RECORD_AUDIO, READ/WRITE_EXTERNAL_STORAGE or READ_MEDIA_*.
  - The first build still had CAMERA, because `android/` (generated, gitignored) predated the plugin. `npx expo prebuild -p android --no-install` fixed it, then a rebuild.
- **Maestro:**
  - New `profile.yaml` (tag `profile`), on a fresh account: header checks, then the photo via the system picker (`addMedia` of `.maestro/media/avatar-test-photo.png`, a 1200×800 PNG), Done, the square crop, "Photo saved.".
  - It then renames to Grace Hopper ("Name saved."), checks Profile and Home ("Good evening, Grace Hopper"), then Remove photo with its confirmation.
  - New subflows `set-avatar.yaml` and `choose-theme.yaml`.
  - `delete-account.yaml` now sets a photo before deleting. `themes.yaml` is rewritten: Home, Journal and Groups in Light, Cream and Dark, System in light and dark, ending on System.
  - `health.yaml` uses the phone's dark mode instead of the picker. `sign-out.yaml`, `profile-links.yaml` and `delete-account.yaml` scroll to rows now below the taller header.
  - **Full suite after `db reset`: 21/21 Flows Passed in 45m 8s** (`artifacts/logs/e2e-5.1-profile.log`). Profile ran twice because a file argument was added to the folder run. Distinct flows: 20.
  - After the later Home-button change, after `db reset`: `--include-tags profile,home,smoke,theme` → **8/8 passed in 11m 50s** (Auth session, Delete account, Health, Home, Launch, Profile links, Profile, Themes).
  - Account deletion leaves no photo: after each run, `storage.objects` in `avatars` = **0 files, 0 orphaned**. Delete account's "Photo saved." step COMPLETED, so its file existed and was removed by `delete-account`.
- **Screenshots checked:**
  - `profile-header-light/dark`, `edit-profile-empty-light`, `avatar-crop`, `edit-profile-saved-light/dark`, `profile-with-photo-light/dark`: the right content, the orange ring only as decoration, readable text in both themes.
  - `appearance-light/dark`: the selected option has a primary border and filled radio; previews in each theme's own colours.
  - `theme-{light,cream,dark}-{home,journal,groups}` and `theme-system-{light-home,dark-home,dark-journal,dark-groups}`: backgrounds, surfaces and tab bar follow the theme; orange only as accents and the streak chip; no orange text on light backgrounds.
  - Not judged from screenshots: motion (device checklist).
Problems found and fixed on the way:
- `.expo/types/router.d.ts` (generated, gitignored) was corrupted twice. Both Metro servers (8081 and 8082) rewrite it at once when routes change. I trimmed the stray tail each time; the typecheck then passed. Avoid by running one Metro while routes change.
- The Stop hook's one ServerStatus failure was caused by this change: `ThemeProvider` now renders after reading storage, and that test's wrapper had no starting theme. Fixed by giving it one, and the ThemeProvider test now waits for the read.
- I stopped our own idle Gradle and Kotlin daemons during the full run (commit 33.4 → 30.1 GB).
Device check (human; Pixel, cloud dev):
Before the checklist, needs your OK:
- (a) `supabase db push` of `20261130103141_avatars_bucket.sql` to cloud dev, after a dry run;
- (b) `supabase functions deploy delete-account`;
- (c) a new dev build on the Pixel (`npx expo run:android -d 57021FDCH0031G`).
**Your current Pixel build lacks the photo picker module, so the app will show an error at start until it's rebuilt.**
1. Profile shows your name, email, both streaks, "Member since November 2026" and your timezone; pull down to refresh works.   [ ] Android
2. Edit profile → Choose photo: the system photo picker opens with no permission prompt → choose a photo → crop square → "Photo saved."; Profile, Home's profile button and your posts in a group show it (the other phone sees it after refresh).   [ ] Android
3. Change photo again, then Remove photo → confirm: the initial is back everywhere.   [ ] Android
4. Change your name → Save name → "Name saved."; Profile and Home's greeting show it; a group's member list shows it.   [ ] Android
5. Airplane mode, then Choose photo: "You're offline. Connect, then choose the photo again."; nothing changes.   [ ] Android
6. Appearance: pick Light, Cream, Dark and System. Each applies at once across Home, Journal, Groups and Profile; System follows the phone's dark mode. Open a study in Dark: the study page keeps its own design.   [ ] Android
7. Pick Cream, fully close the app and reopen: it opens in Cream with no flash of another theme. Sign out: the welcome screen is Cream too.   [ ] Android
8. Sign in on the second phone with the same account: it switches to Cream (the account's theme).   [ ] Android
9. Delete a test account that has a photo: it's deleted; in Supabase Storage → avatars, that account's folder is gone.   [ ] Android
10. Motion: the photo fades in, theme changes are instant and clean, nothing janky; fine with Remove animations on.   [ ] Android
Not verified / risks:
- iPhone: `BLOCKED: Apple Developer account`. The iOS picker crop and PHPicker path are untested; the code takes the centre square again in case iOS reports a wrong crop.
- Android below 13 falls back to a document picker. The emulator (API 36) and the Pixel can't show that path, and the blocked storage permissions are assumed not to be needed there (the picker uses the system UI).
- The crop screen's status-bar icons stay dark on the brand-blue toolbar (readable but low contrast); the library has no setting for it.
- The photo upload has no progress beyond a spinner, which is fine at about 10–150 KB.
- A theme saved for one account stays the phone's theme after signing out (by design: signed-out screens use the phone's choice).
- Cloud dev doesn't have the avatars bucket or the new `delete-account` yet (needs your OK). Until then, choosing a photo there fails with "Your photo wasn't saved".
Next: your OK for (a)–(c), then the device checklist above and the Phase 4 checklist (entry below). Task 5.3 is next in the plan.

### 2026-11-30 · Phase 4 gate: verifier PASS · AWAITING DEVICE CHECK (combined Phase 4 checklist)
**Verifier verdict: PASS** (re-check after the earlier FAIL; Phase 4 = 4.1–4.4 plus fixes `e073316` and `5ffb62c`).
- It re-ran `npm run verify`:
  - typecheck and lint clean; Jest **765 passed** (50 suites); pgTAP **696 passed** (21 files); Deno **75 passed**.
  - The first try failed typechecking in the generated `.expo/types/router.d.ts`, which both running Metro servers (8081, 8082) rewrite. The same clash hit the Stop hook afterwards: the file had a stray tail, which I trimmed, and `verify:fast` then passed (765/765). That's a tooling timing clash, not a code fault. Avoid it by running only one Metro while checks run.
- It audited the e2e evidence (19/19; every Moderation step COMPLETED) and the screenshots.
- Spot checks: RLS on all 8 Phase 4 tables; all 17 public RPCs are SECURITY INVOKER wrappers; every SPEC §10.4 row is tested; no weakened tests or secrets.
Corrections from its notes (entries aren't edited, so recorded here):
- The 4.4 gate-fix entry (below) calls the Maestro check that Bob's reply has gone "end-to-end proof of item 1". **That's overstated.** The app already drops replies whose parent isn't loaded (`toThreads`), so that check passes with or without migration `20261130051903`. The server-side fix is proven by `supabase/tests/post_replies.test.sql` (row counts under RLS after delete and hide). The flow's comments now say so, and the stale "Alice reports Bob's post" comment now names Carol's question.
- SPEC §12 Q3 and Q7 now record the human's deferral (to before launch, 2026-11-30); PLAN 4.4's status mentions it.
Follow-up (not fixed in the gate):
- A rare timing race: `private.create_group_post` checks that a reply's parent isn't deleted or hidden, but doesn't lock the parent row. A reply committed at the same instant as the parent's delete or hide stays readable through the API (the app still hides it, as above). Fix: `for share` on that parent lookup, in a new migration. Proposed for Phase 6 hardening, or sooner if the human prefers.
- Jest's "worker failed to exit gracefully" warning is still there (pre-existing).
Combined Phase 4 device checklist (human; Pixel, plus a second account on another phone; cloud dev). Each task was already signed off on its own, so this is one pass through everything together, including the server fix pushed to cloud dev today:
1. Groups tab: My groups and Discover; search finds a group by name; locked groups show the lock.   [ ] Android
2. Join an open group; join a locked group with a wrong password (refused), then the right one.   [ ] Android
3. Create a group with a password; it appears in My groups.   [ ] Android
4. With the second phone in the same group: post a message, and a question linked to today's study. Each phone sees the other's post without refreshing; the "N of M members read today" count updates after one of you reads today's study.   [ ] Android
5. Reply to a post, edit your own post within 15 minutes, then delete a post that has a reply. **The post and its reply both disappear on both phones** (pull to refresh on the other phone).   [ ] Android
6. More → Report post, then Block the author: their posts disappear for you only; Unblock brings them back.   [ ] Android
7. Owner tools: edit the group, change its password, remove a member, make another member owner, leave the group.   [ ] Android
8. Moderation: report a post from the second account → email arrives without the post's text → Profile → Moderation → Hide post. **The post and any replies under it disappear** for the other account.   [ ] Android
9. Delete a group you own.   [ ] Android
10. Motion: the feed, sheets and press feedback feel smooth, with nothing janky; also fine with Remove animations (Reduce Motion) on.   [ ] Android
iPhone: `BLOCKED: Apple Developer account`.
Next: the human runs the checklist; then the "Phase 4 complete" entry.

### 2026-11-30 · Phase 4 gate: full e2e re-run · PASSED (verifier next)
Resumed the paused gate (entry below), in its order:
1. Commit memory before starting: 20.5 of 30.3 GB. It peaked at 28.7 GB during the run with no "not responding" dialogs.
2. Started the `Pixel_10_Pro` emulator (emulator-5554) with `Start-Process`. The human's Pixel stayed plugged in; `scripts/e2e.js` picked the emulator, as expected.
3. `npx supabase db reset`, then stopped the Studio container.
4. `npm run e2e -- -e METRO_URL=http://10.0.2.2:8082`, started with `Start-Process` and polled in the foreground (log: `artifacts/logs/e2e-phase4-gate.log`; output folder `artifacts/maestro/2026-11-30_212844`).
- Result: **19/19 Flows Passed in 35m 49s**. Auth session, Change password, Delete account, Groups create, Groups discussion, Groups join, Health, Home, Journal, Launch, Bookmarks and My Studies, **Moderation (2m 46s)**, Password reset, Profile links, Reader, Sign up, Reader spike, Streak and Themes.
- The Moderation scroll changes from `5ffb62c` are now proven in the full suite:
  - `moderation-after-hide-light`: Carol's reported question has left the queue. Bob's post (reported by Groups discussion) and Morning Psalms (reported by Groups join) remain, so the right report was hidden.
  - `moderation-hidden-for-member-light`: Alice's Thursday Night Study feed no longer shows Carol's question or Bob's reply under it. Bob's two posts are still there (the control).
Next: the `verifier` subagent, then the combined device checklist.

### 2026-11-30 · Phase 4 gate: paused before the full e2e re-run · PAUSED (human's request)
Where the gate stands:
- Done: the verifier's FAIL items were fixed (`e073316`, `5ffb62c`, entry below). The new migration `20261130051903` is pushed to cloud dev, and `notify-report` was redeployed. Local checks: Jest 765 (50 suites), pgTAP 696 (21 files), Deno 75, doctor 20/20.
- Last attempt: an earlier full `npm run e2e` failed on emulator memory starvation ("System UI isn't responding"); that was not an app bug. The human closed Chrome and Edge, which brought commit down to 20.5 of 30.3 GB.
- Today's retry: the emulator booted, `db reset` ran, and the full suite started. The human asked to pause before any flow finished, so I stopped the run and closed the emulator. No results came out of it.
- Not yet proven on the emulator: the scroll changes to `.maestro/moderation.yaml` in `5ffb62c`.
- Note: the human's Pixel (57021FDCH0031G) was plugged in. `scripts/e2e.js` still picks the emulator, so it doesn't need unplugging.
- Left running: local Metro (8082) and the human's cloud Metro (8081). The Supabase stack is up, with Studio stopped.
To resume, in order:
1. Check commit memory.
2. Start the emulator with `Start-Process`.
3. Run `npx supabase db reset`.
4. Run `npm run e2e -- -e METRO_URL=http://10.0.2.2:8082` (all 19 flows) via `Start-Process`, polling in the foreground.
5. Ask the `verifier` again.
6. Run the combined device checklist on the phones.
7. Write the "Phase 4 complete" entry. Q3 and Q7 are deferred to before launch (human, 2026-11-30).
Local commits `e073316`, `5ffb62c` and this note are not pushed.

### 2026-11-30 · Phase 4 gate: verifier FAIL and fixes · FIXES DONE LOCALLY (cloud push of the migration and the gate re-run pending)
The `verifier` subagent re-ran `npm run verify` (green; counts matched) and audited the phase: **FAIL** on two items, plus gaps. Fixed as follows (no argument with the FAIL):
1. **Replies outlived their parent on the server** (FAIL). `delete_group_post` and `hide_post` marked only the one row, so replies to a deleted or hidden post stayed readable through PostgREST and Realtime; only the app dropped them, while the post sheet says "removed … with its replies" and SPEC §4 says replies go with their parent.
   - New migration `20261130051903_post_replies_follow_parent.sql`: deleting a top-level post deletes its replies (same time; a reply already deleted keeps its own); hiding hides them (same moderator and time) and settles open reports about them. Existing replies of already removed posts are caught up. Privileges unchanged (`create or replace`).
   - New `supabase/tests/post_replies.test.sql` (11). Before the migration it failed at test 2 ("its replies are deleted with it"); after it, all pass. `npm run test:db` → **696 passed** (21 files).
   - SPEC §6 `delete_group_post` and `hide_post` updated.
2. **The Moderation flow's final checks could pass without the hide working** (FAIL): it asserted absence without scrolling. It now swipes to the end of the queue and of Alice's feed before each `assertNotVisible`, also checks that Bob's reply under the hidden question is gone (end-to-end proof of item 1), takes `moderation-hidden-for-member-light`, and scrolls back to Bob's post as a control.
Gaps also handled:
- `notify-report` now logs (count only, never who) when a moderator's address can't be read, instead of skipping silently. Deno still **75 passed**.
- SPEC §9 `test:functions` now matches `package.json` (it includes notify-report).
- The stale `artifacts/screens/moderation-empty-light.png` (from the flow before the gate fix) was removed; Jest covers the empty queue.
- Correction to the 4.1 entry's heading ("not yet on cloud dev"): its migrations were pushed to cloud dev on 2026-11-30 (see its body and the 4.4 entry). The heading stays as written (entries aren't edited); this line corrects it.
- Not changed, for the human: SPEC §12 Q7 (moderators) and Q3 (who-read avatars or only a count) are marked for Phase 4 but are still open; the build uses the defaults (the developer's account as the only cloud dev moderator; avatars and a count).
Still to do: push the new migration to cloud dev (asked first), run the full `npm run e2e` in one go with the final flows, and ask the verifier again.

### 2026-11-30 · Phase 4 gate fix: Moderation flow depended on flow order · DONE
Found by the Phase 4 gate's full `npm run e2e` (18/19): Moderation expected exactly "1 open report" and tapped "More for Bob's post", but in the full suite Groups join and Groups discussion run first and leave reports of their own, and Bob's newer post sits above the one the flow meant.
- First fix (any count, and find the card by its reason) then failed differently: "More for Bob's post" still hit Bob's newer post, which Alice had already reported, so the server kept that report (correct, R6: one open report per reporter and target) and no new one appeared. A `childOf` + `containsDescendants` selector for the exact post wasn't matched by Maestro.
- Final fix (`.maestro/moderation.yaml`): Alice reports Carol's question, which no other flow reports; the queue check uses plain text (`above:`) and taps the Hide post nearest below this report's reason (`below:`). App code unchanged.
- Proof: after `db reset`, Groups discussion → **passed** (5m 16s), then Moderation → **passed** (4m 8s) with two open reports in the queue (`moderation-queue-light` shows Bob's post reported by the discussion flow, and Carol's question by this one; the right one was hidden).
- Memory: Claude Code stopped the emulator three times for low memory during these re-runs (27–28 GB of ~34 GB commit). The last run started the emulator as a normal Windows program, ran the two flows in the foreground and closed it straight after.

### 2026-11-30 · Task 4.4 Moderation operations · DONE (Android; iOS blocked on the Apple account; the ministry's moderator list is still §12 Q7)
Device check (human, 2026-11-30, Pixel on cloud dev, after adding `BREVO_API_KEY` and `NOTIFY_REPORT_SENDER`): "it works as intended, I've checked it". Recorded as steps 1–5 confirmed: the report email arrived without the reported content, the queue showed and hid the post, and people and groups offered only Mark handled and Dismiss.
Decisions (human, 2026-11-30):
- Moderators hear about reports by **email**, sent through **Brevo** (already the dev project's SMTP provider, with grow365.net verified). This is DECISIONS **D16**, added with the human's OK.
- The human did the 4.3 two-phone check first, and 4.3 was ticked (`aa15f3d`).
Changed:
- **Migration `20261129234136_report_notifications.sql`:**
  - Enables `pg_net`.
  - `private.notify_new_report()` (SECURITY DEFINER, not executable by client roles) and trigger `reports_notify_moderators` (after insert on `reports`).
  - For a new **open** report, it queues a POST to the URL in Vault `notify_report_url`, with only `{report_id}` and header `x-grow365-webhook-secret` from Vault `notify_report_secret`.
  - If either Vault value is missing, it sends nothing. It never blocks or fails the insert (pg_net sends after commit).
- **Edge Function `notify-report`** (`supabase/functions/notify-report/`; `verify_jwt = false`):
  - Pure `handler.ts`, `email.ts` and `brevo.ts`, plus `_shared/secret.ts` (constant-time compare of SHA-256 digests). `index.ts` wires the service-role client, the Auth admin API and Brevo.
  - What it does: checks the secret, reads the report, skips settled reports, finds the moderators' addresses (`profiles.is_moderator` → Auth admin), and sends **one email per moderator**.
  - The email holds no reported words, names, reason or addresses, just "Someone reported a post in Grow365 (time). Please review it within 24 hours: … Profile, then Moderation".
  - Without `BREVO_API_KEY` or `NOTIFY_REPORT_SENDER` it answers `EMAIL_NOT_CONFIGURED`.
  - Logs carry counts and codes only.
  - Contract in SPEC §6. `npm run test:functions` now type-checks it too.
- **App:**
  - A **Moderation** row on Profile for moderators only, showing "Moderation: N open reports".
  - The **queue** (`/moderation`, `ModerationScreen.tsx`): open reports oldest first, each with the kind, "Reported 30 min ago", the post's words or the person's or group's name ("This has already been removed." if it's gone), and the reason.
  - Actions: **Hide post** (post reports only; asks "Hide this post?"), **Mark handled** and **Dismiss** (`resolve_report`).
  - States: empty ("You're all caught up. New reports are emailed to you."), not a moderator, loading, error, offline, pull to refresh.
  - Data hooks in `src/features/moderation/api/moderation.ts`; errors in `moderationErrorMessage` (`NOT_FOUND`: "Someone already handled this report").
- **Seed (local only):**
  - Moderator `mod@test.local` ("Moderator", password as the other seed users).
  - Local Vault values pointing at the local function through Kong, with a local-only secret that matches `NOTIFY_REPORT_SECRET` in the gitignored `supabase/functions/.env`. There's no Brevo key locally.
- **Docs:**
  - SPEC: R6 (built in 4.4; the moderator list waits for Q7, with the developer's account the only cloud dev moderator for testing and no addresses in docs); §6 `notify-report` contract; the Edge Functions table.
  - DECISIONS D16.
  - SETUP §5: the three function secrets, the Vault values and how to make a moderator.
Proof:
- **pgTAP:** `npm run test:db` → **685 passed** (20 files). New `report_notifications.test.sql` (12):
  - the trigger exists, is SECURITY DEFINER and not callable by clients;
  - no Vault values, or only the URL, means nothing is queued, and the report is still saved;
  - a duplicate report sends nothing new;
  - a new open report queues one POST to the Vault URL with body `{report_id}` only and the secret header;
  - a non-open insert sends nothing.
- **Deno:** `npm run test:functions` → **75 passed** (13 new):
  - method, a wrong or missing secret (and none configured), a bad body;
  - one email each, with no address in the logs;
  - unknown and settled reports; no moderators; email not configured;
  - partial failure, and 502 when none were sent;
  - lookup errors without details; recipient cleaning;
  - the email's wording, the Brevo request shape, the sender parsing, and `sameSecret`.
- **Full checks:** `npm run verify` → Jest **765 passed** (50 suites), pgTAP 685, Deno 75.
- **Jest:** New `Moderation.test.tsx` (11):
  - the Profile row for moderators only (and no report fetch for others);
  - the queue's content and order;
  - hide with confirm and cancel; mark handled; dismiss; empty;
  - "already handled"; a removed target; not a moderator; offline and retry;
  - row parsing and messages.
- **Mutants: 9/9 caught.**
  - App: the row shown to everyone, Hide on people and groups, Hide without confirming, the queue fetched by non-moderators, Mark handled sending dismiss.
  - Function: the secret not checked, settled reports emailed, invalid addresses kept, a partial failure reported as total.
- **Local end to end** (SQL on the local stack, no app): `private.report_content(…)` → pg_net → Kong → `notify-report` → `net._http_response`: **200 `{"sent":0,"failed":0,"skipped":"EMAIL_NOT_CONFIGURED"}`**. The trigger, the Vault values, the secret check, the report lookup and the moderator lookup all worked; only the Brevo send was absent (no key locally). The check's report was deleted afterwards.
- **Maestro** (emulator, local stack, Metro 8082): `npm run e2e -- --include-tags moderation` (local DB reset first) → **Moderation passed** (2m 55s): Alice reported Bob's post → `mod@test.local` saw "Moderation: 1 open report" on Profile and the post's words and reason in the queue → Hide post → confirm → "You're all caught up" → Alice no longer saw the post. Smoke: `npm run e2e:smoke` → **3/3 passed**.
- **Screenshots checked:** `profile-moderation-light`, `moderation-queue-light/dark`, `moderation-empty-light`: the right content, brand colours, Hide post in the danger colour, an orange accent rule only (no orange text). After checking, "Reported Just now" became "Reported just now" / "Reported today, 9:00 am" mid-sentence (unit test updated); weekday labels unchanged.
Cloud dev (Grow365-data), 2026-11-30, approved by the human:
1. `db push --remote --dry-run` listed only `20261129234136_report_notifications.sql`, no seeds; then `db push --remote --yes` applied it.
2. `functions deploy notify-report --yes`: deployed. A POST without the secret gets the function's own `401 BAD_SECRET`, so the gateway doesn't ask for a user JWT (`verify_jwt = false` applied) and the secret check is live.
3. `NOTIFY_REPORT_SECRET`: a random 32-byte value, generated and set through a temporary env file (`secrets set --env-file`, then deleted). It was never printed; `secrets list` shows only its digest.
4. Vault `notify_report_url` (this project's function URL) and `notify_report_secret` (the same value), set through a temporary SQL file (`db query --remote --yes -f`, then deleted). A read-only check confirms both names exist; the read-only role can't decrypt Vault.
Still to do (the human, in Supabase → Edge Functions → Secrets): `BREVO_API_KEY` and `NOTIFY_REPORT_SENDER`. Until then the function answers `EMAIL_NOT_CONFIGURED` and sends nothing.
Device check (Pixel, cloud dev, after you add the two Brevo secrets; your account is the cloud dev moderator):
1. Sign in with a second account that's in one of your groups and report a post (More → Report post).   [x] Android
2. Within a minute or two, your moderator mailbox gets "Grow365: a post was reported" with no post text in it.   [x] email
3. On your account: Profile shows "Moderation: 1 open report" → the queue shows the post's words and the reason → Hide post → confirm → "You're all caught up".   [x] Android
4. The second account no longer sees the hidden post (pull to refresh).   [x] Android
5. Report a person and a group too: each sends an email, and the queue offers only Mark handled and Dismiss for them.   [x] Android
Not verified / risks:
- Real email delivery: needs the Brevo key on cloud (the device check). Brevo's free tier allows 300 a day; a burst of reports sends one email per report per moderator (no batching yet).
- pg_net retries nothing: if the function or Brevo is down when the report arrives, that email is lost. The report itself is safe and shows in the queue, and the 24-hour target relies on moderators checking it too.
- Moderators: the ministry hasn't named them (§12 Q7). Changing `is_moderator` is a dashboard SQL step (SETUP), with no in-app admin.
- The queue doesn't show which group a post is in, or link to it (`list_open_reports` returns only the text).
- iPhone: `BLOCKED: Apple Developer account`.
Next: the Phase 4 gate (`/phase-gate 4`) when asked.

### 2026-11-30 · Task 4.3 Group home and discussion · DONE (Android; iOS blocked on the Apple account)
Device check (human, 2026-11-30, two accounts on two phones, cloud dev): "I did the 4.3 checks, it works well." Recorded as steps 1–10 confirmed.
Not plan-first. No migration and nothing pushed: everything uses the 4.1 RPCs, RLS and Realtime publication already on cloud dev. SPEC §2 has a "Built in 4.3" paragraph.
Changed:
- **Group home** (`GroupHome.tsx`; what a member sees at `groups/[id]`, which replaces 4.2's "You're in this group" note):
  - Today's study card (`group_today`): the title, "N of M members read today" with up to five readers' avatars, and a tap opens the reader. "There's no study today" when there isn't one. The cover shows when the study is in the person's week.
  - "Share a thought or ask a question…" opens the composer.
  - The discussion, newest first: top-level posts 30 at a time (keyset on `created_at`), with their replies underneath (one level, oldest first). It shows a "Question" label, the linked study's title (from Home and My Studies; otherwise "Linked study"), "Edited", "Former member" for people who have left, and the time ("5 min ago", "Today, 8:15 am", "Fri 27 Nov, 8:15 am", via `postTimeLabel` in `src/lib/dates.ts`).
  - Live: a Realtime `postgres_changes` channel on `group_posts` filtered by group refetches the feed (and the member list). Realtime can't announce deletes or hides (the row no longer passes RLS), so the feed also refetches when the screen regains focus and on pull to refresh, and a post deleted on this phone is removed from the cache at once.
  - States: loading, empty ("No posts yet"), error, offline (and a notice when a refresh fails with posts on screen), pull to refresh. Posts move with `LinearTransition` (200 ms, none with Reduce Motion).
- **Composer** (`groups/compose/[id]`, `ComposeScreen.tsx`):
  - Message or Question (radio chips), the words (1–2,000 characters counted like Postgres, with a countdown near the end), and an optional study link (the journal's `StudyLinkPicker`, now reusable).
  - `?parentId=` replies, quoting the post. `?postId=` edits the person's own post (words only).
  - Errors: `BLOCKED_CONTENT`, `EDIT_WINDOW_CLOSED`, `STUDY_NOT_ACCESSIBLE`, `NOT_MEMBER`, `NOT_FOUND`, offline. What was typed stays.
- **Post actions** (More on every post → form sheet `groups/post/[id]`): Report post (the 4.2 report sheet) and Block {author} (confirmed) on other people's posts; Delete (confirmed) for the author and the group's owner. Edit appears inline on the person's own posts for 15 minutes.
- **Profile sheet** (an author's avatar or a member row → `groups/member/[id]`): name, avatar, joined date; Report and Block or Unblock (not on yourself); for the owner, Make owner and Remove from group (both confirmed).
- **Group info** (`groups/info/[id]`, from the header's "Group info"):
  - Everyone: the members (owner first; "(you)"; "Blocked"), Leave group (confirmed), and Report group (non-owners).
  - The owner: Edit name and description (`groups/edit/[id]`), the password sheet (`groups/password/[id]`: set or change, typed twice; Remove after confirming), and Delete group (confirmed). The owner can't leave while others are in the group ("make another member the owner first"). The last member leaving deletes the group (the confirm says so).
- **Data** (`src/features/groups/api/discussion.ts`):
  - Hooks for members, today, the feed, one post, live updates, blocks, and every write RPC. Keys come from the groups key factory. Writes invalidate groups (and My Studies for posts, since linked posts are R2 interactions).
  - Block and unblock are own-row inserts and deletes on `user_blocks` (RLS).
- **Shared:** error messages for posts and group actions in `src/lib/errors.ts`; `TextField` `minHeight`; the test fake answers inserts, `is`/`lt` filters and Realtime channels; the Reanimated test mock has `FlatList`.
- **Seed (local only):** "Thursday Night Study" (Bob owns it; Alice and Carol are members), with Carol's question, Bob's message linked to today's study, and Bob's reply.
- **Maestro:** new `groups-discussion.yaml` (tags groups, discussion, backend) and `.maestro/scripts/group-post.js` (signs in as a seed user and calls `create_group_post` from the PC; local stack only). `groups-join` now reports before joining (Report moved to Group info for members) and ends by leaving the locked group. `groups-create` ends with the owner's tools: rename, remove the password, delete.
Proof:
- **Jest:** `npm run verify:fast` → **754 passed** (49 suites). New: `discussionLogic.test.ts` 15 and `GroupDiscussion.test.tsx` 36.
  - Group home: today card and count; order; replies; questions; former members; linked titles; Edit only on your own posts within 15 minutes; live insert; changes in other groups ignored; empty; offline and retry.
  - Composer: message with a link, question, empty refused, reply, edit, `EDIT_WINDOW_CLOSED`, `BLOCKED_CONTENT`, a gone post.
  - Sheets: Report and Block on others' posts, Block confirmed, the author deletes, the owner deletes others', post gone. Profile sheet: Report, Unblock, self, Make owner, Remove.
  - Group info: members, Leave, the owner's settings, transfer before leaving, the last member, Delete, `OWNER_MUST_TRANSFER`. Owner tools: edit, name check, password mismatch, then set, remove.
  - Time labels in UTC+14, UTC−10, across Sydney's DST change, and an unknown zone.
- **App mutants: 15/15 caught.** Replies paged as posts, live updates from every group, a live change not refetching, no de-duplication, a deleted reply kept, blocking the wrong person, a reply sent as a post, the edit window ignored, Edit on others' posts, the owner unable to delete, Report on your own post, the owner leaving with others in, Remove offered to non-owners, a wrong read count, length counted in UTF-16.
- **Full checks:** `npm run verify` → Jest **754 passed**, pgTAP **673 passed** (19 files, new seed), Deno **62 passed**.
- **Maestro** (emulator, local stack, Metro on 8082):
  - First run, 0/3. Two failures were flow problems, one was an app bug:
    - Create and Discussion: a tap left the cursor inside existing text, and `eraseText` deletes only before the cursor ("Evening Gospel Clubrs", "…from Alice Alice"). The app saved correctly. Fixed in the flows: D-pad Down moves the cursor to the end first.
    - **Join found an app bug.** After Leave group succeeded, the screen stayed on "You're not in this group any more" instead of returning to Groups. The membership refetch removed the Leave section before `mutate`'s `onSuccess` ran, and TanStack drops callbacks for an observer that has gone. Leave and Delete group now navigate from `mutateAsync`'s promise. The unit tests now model the server forgetting the membership, but I couldn't make Jest reproduce the timing (the callback ran before React committed there), so the flow is the proof.
    - Discussion again: Alice's reply was below the fold after posting, so the flow now scrolls to it.
  - Then: `--include-tags groups` → Create and Join passed. `--include-tags discussion` → **passed** (4m 14s): Bob's post arrived live without a refresh, block hid all his posts, and unblock brought them back.
  - Final run after the last layout change: `npm run e2e -- --include-tags groups` (local DB reset first) → **3/3 passed** (Create 3m 58s, Discussion 4m 25s, Join 3m 3s). Smoke: `npm run e2e:smoke` → **3/3 passed** (Auth session, Health, Launch). The full suite wasn't needed: no subflow, auth, guard or app-wide navigation change (CLAUDE.md).
- **Screenshots checked** (`artifacts/screens/`):
  - `group-home-light/dark`, `group-compose-light`, `group-live-light`, `group-post-actions-light`, `group-blocked-light`, `group-info-member-light`;
  - `member-sheet-blocked-light`, `group-home-bob-light`, `group-info-owner-light/dark`, `group-home-empty-light`, `group-password-sheet-light`, `group-info-owner-tools-light`;
  - and the 4.2 shots again (`group-joined-light` is now the group home).

  Brand colours; orange only as `textAccent` ("Today's study", "Question"); dark contrast fine; Edit only on the viewer's own recent posts; the reply rule and indentation are clear.
  - Change made after checking: the owner's "Delete group" sat beside "Ask for a password" on one row, so the settings are now one per line (rechecked in the final run's `group-info-owner-dark`).
Device check (two accounts on two phones, cloud dev, `npm run start:cloud`; cloud dev has no posts yet; iPhone is still blocked, so use the Pixel plus a second Android phone or the emulator against cloud):
1. Phone A (your account): open "Pixel test" (from 4.2) → the group home shows today's study and "0 of 1 member read today" (or 1 of 1 if you've read it). Tapping the card opens the study.   [x] Android
2. Phone B: sign up with a second address → Groups → Discover → "Pixel test" → Join with password → a wrong one, then the right one → the group home opens.   [x] Android
3. Phone A: write a message linked to today's study. Phone B sees it **without refreshing** within a few seconds.   [x] Android
4. Phone B: reply to it. Phone A sees the reply under the message. Phone B: ask a question → Phone A sees the "Question" label.   [x] Android
5. Phone A: Edit your message within 15 minutes → "Edited" on both phones (pull down on B if needed). After 15 minutes, Edit is gone.   [x] Android
6. Phone B: More on A's message → Report post → "Report sent". Then More → Block {A} → A's posts vanish on B. Group info → tap A → Unblock → they come back.   [x] Android
7. Phone A (owner): More on B's question → Delete post → gone on A, and gone on B after pull to refresh or reopening the group (deletes don't arrive live; by design, see risks).   [x] Android
8. Phone A: Group info → Edit name and description, then Change or remove password, then tap B → Make owner → A can now Leave group. (Or Remove from group instead.)   [x] Android
9. Phone B (now the owner): Delete group → back on Groups, and it's gone from Discover on both phones.   [x] Android
10. Feel: posts slide into place smoothly when one arrives or is deleted, the sheets slide up, and with Reduce Motion on (Remove animations) nothing slides.   [x] Android
Not verified / risks:
- iPhone: `BLOCKED: Apple Developer account`.
- **Deletes and hides by others** reach an open feed only on its next refetch (focus, pull to refresh, or any new post), because Realtime checks RLS against the new row. A Broadcast-from-database design could push them; I've noted it as a follow-up rather than adding a migration.
- Linked studies outside the viewer's week and My Studies show as "Linked study" without a title (users can't read `studies`; titles come from the viewer's own lists). Opening one the viewer can't access shows the reader's not-available message.
- Feed paging by `created_at` alone could skip a post that shares the exact microsecond with a page boundary (very unlikely).
- Moderators delete through the 4.4 queue, not from the post sheet. Mute (SPEC §2 Group info) is left to Phase 5 with notifications.
- Typed posts aren't kept as drafts (unlike journal entries); a failed send keeps the text on screen.
- The Leave and Delete navigation fix has no failing unit test (timing that Jest doesn't reproduce); Maestro covers it.
- Carried over: the header behind an open sheet keeps its old colour after a theme change (seen again in `join-wrong-dark`).
Next: 4.4 Moderation operations (started 2026-11-30 at the human's request).

### 2026-11-30 · Task 4.2 Discover, join and create · DONE (Android; iOS blocked on the Apple account)
Device check (human, 2026-11-30, Pixel on cloud dev): "everything works, tick 4.2". Steps 1–5 and 7 below are confirmed by that; the human didn't say whether optional step 6 (a second account) was done, so the join and report path on a phone is covered again by the two-phone check in 4.3.
Not plan-first. No migration and nothing pushed: the screens use what 4.1 put on cloud dev (RLS reads, allowlisted RPC writes).
Changed:
- **Groups tab** (`src/features/groups/`, route `(tabs)/groups`), between Journal and Profile (SPEC §2 order):
  - My groups: the caller's memberships, newest first.
  - Discover: every group, largest first, 30 at a time. The search covers name and description and waits 300 ms after typing; the last results stay on screen while a new search loads.
  - Both lists: a lock on password groups, "Joined" (Discover only) or "You started this group", and the usual states (loading, empty with Find a group / Start a group, no match, error, offline, pull to refresh).
- **Group screen** (`groups/[id]`):
  - What Discover shows, plus Join (open), Join with password (locked), or "This group is full" (200).
  - Report group for anyone but the owner. A member sees "You're in this group" (4.3 fills the rest).
  - Not found for deleted groups and for ids that aren't uuids (no server call).
- **Password sheet** (`groups/join/[id]`, a native form sheet): says plainly when the password is wrong (`WRONG_PASSWORD`) or when joining is blocked for 15 minutes (`RATE_LIMITED`). It closes on joining. `ALREADY_MEMBER` counts as joined.
- **Report sheet** (`report?type=&id=&name=`, a form sheet): reason 1–500 characters, `report_content`, "Report sent". It's reusable for posts and people in 4.3.
- **New group** (`groups/new`):
  - Name 3–50 and description up to 500 with a counter, counted like Postgres does.
  - "Ask for a password to join" with the password typed twice: 6 or more characters and at most 72 bytes for bcrypt. Unticking clears both fields.
  - `GROUP_LIMIT` and `INVALID_INPUT` messages. The new group replaces the form.
- **Search safety:** `discoverFilter` escapes LIKE's `%`, `_` and `\`, then quotes for PostgREST, so commas, dots, brackets and quotes can't break the filter. Checked against the local PostgREST with a scratch script (15 searches, including `,`, `)`, `"`, `%`, `_` and `\`), which was deleted afterwards.
- **Shared pieces:**
  - `src/components/Segments.tsx` and `Notice.tsx` (Journal and My Studies use them now).
  - Group error messages in `src/lib/errors.ts`.
  - The test fake answers table selects (`selectResults`, `selects`).
- **Keyboard fix (shared form frame `AuthScreenLayout`, also used by sign-in, sign-up and change password):** Android is edge to edge (SDK 58), so the window no longer shrinks for the keyboard. `KeyboardAvoidingView` now uses `padding` on both platforms with the header height as its offset (Expo's keyboard guide). Before, New group's password fields stayed under the keyboard (seen on the emulator).
- **Tab bar:** with four tabs, Material showed only the selected tab's label, so it's now `labelVisibilityMode="labeled"`.
- **Seed (local only):** Bob's open "Morning Psalms" (with Carol) and locked "Romans Reading Circle" (password `grow365-test`), as SPEC §11 says.
- **SPEC §2:** what the Groups tab does.
Proof:
- **Jest:** `npm run verify` → **703 passed** (47 suites). Groups: `groupsLogic.test.ts` 21 and `GroupsScreens.test.tsx` 31.
  - Lists, segments and empty states; the search filter sent to the server; open join, `ALREADY_MEMBER` and `GROUP_FULL`; a full group; the owner view; not found; offline.
  - Password sheet: empty, wrong, rate-limited, right (closes), cancel.
  - Form checks; creating open and locked groups; `GROUP_LIMIT`.
  - Report: empty reason, sent, `NOT_FOUND`, a bad link.
- **pgTAP:** `npm run test:db` → **673 passed** (19 files).
  - `moderation.test.sql` failed 5 tests on the first run, because it counted every open report and the Maestro report flow had just left one locally. The test now starts from `delete from public.reports` inside its own transaction (rolled back). No assertion changed.
- **Deno:** `npm run test:functions` → **62 passed**.
- **App mutants: 11/12 caught:** LIKE not escaped, My groups not filtered to the caller, `ALREADY_MEMBER` shown as an error, a wrong password closes the sheet, the confirm check removed, the owner can report, a full group offers Join, any string is a group id, the reason not trimmed, "Joined" in My groups, search ignores description.
  - Survivor: "password sent when unticked". It's equivalent through the UI (unticking clears both fields, and a test checks that).
- **Maestro** (emulator, local stack, Metro on 8082):
  - `--include-tags groups` → **2/2**: Groups create (2m 25s) and Groups join (2m 30s), after adding a scroll to the confirm field once the keyboard fix was in.
  - Full `npm run e2e` (the tab bar and the shared form frame changed) → **15/17**. Home and Library failed in the flows, not the app:
    - Home assumed nobody was signed in, but the new Groups flows leave a fresh account signed in. It now signs out first.
    - Library tapped "Journal" while the reader was still closing. Maestro matched the reader's Journal button, and the tap landed on Home's profile link. The flow now waits for Home after `back`, and Journal got the same guard.
  - Rerun `--include-tags home,library,journal` → **3/3**.
- **Screenshots checked** (`artifacts/screens/`):
  - `groups-empty-light`, `group-create-form-light` (mismatch error), `group-owner-light/dark`, `groups-mine-light`, `groups-discover-search-light`;
  - `groups-discover-light/dark`, `group-preview-light`, `group-joined-light`, `report-sheet-light`, `report-sent-light`, `group-locked-light`;
  - `join-wrong-light/dark`, `group-locked-joined-light`, `groups-mine-joined-light`.

  Brand colours, a lock only on locked groups, no orange text, and the sheet sits above the keyboard.
Device checklist (Pixel, cloud dev, `npm run start:cloud`; cloud dev has no groups yet, so this creates real test groups there):
1. Open the app → four tabs, **Home, Journal, Groups, Profile**, every label shown.   [x] Android
2. Groups → My groups shows "Read along with others" → **Find a group** switches to Discover (empty: "No groups yet").   [x] Android
3. **New group** → name "Pixel test", tick "Ask for a password to join", type a password in both fields. Each field you tap stays above the keyboard, and Create group can be reached.   [x] Android
4. Create → the group opens: "You started this group", the lock and "1 member". Back → it's in My groups with a lock; Discover finds it by typing "pixel".   [x] Android
5. Profile → Sign out → sign in again. The sign-in fields stay above the keyboard (the shared form fix).   [x] Android
6. Optional, with a second account (sign up with another address on the Pixel, or wait for the two-phone check in 4.3): open "Pixel test" from Discover → **Join with password** → a wrong password says it isn't right → the right one joins and the sheet closes → **Report group** sends a report.   [ ] Android (not reported)
7. Feel: the sheet slides up smoothly, joining fades the member note in, and with Reduce Motion on (Settings → Accessibility → Remove animations) the change is instant.   [x] Android
Not verified / risks:
- iPhone: `BLOCKED: Apple Developer account`. The sheets use `fitToContents`, so the grabber and detents should be checked there.
- If the theme changes while a sheet is open, the header behind the sheet keeps its old colour until the sheet closes (seen in the dark screenshot of the sheet; it's harmless).
- The Journal editor keeps `KeyboardAvoidingView` off on Android. The Pixel check passed in 3.2, but long entries near the keyboard are worth a look. Follow-up.
- Discover pages by offset, ordered by member count, so a group whose count changes while someone scrolls can appear twice or be skipped. Search or refresh fixes it.
- The 4.1 RPCs and RLS are already on cloud dev, but these screens haven't run against cloud yet (that's the device check).
Next: 4.3 Group home and discussion, when asked.

---

### 2026-11-30 · Task 4.1 Group tables, RPCs and moderation · DONE (database only; not yet on cloud dev)
Plan approved by the human ("yes"), with option A: the group handover on account deletion runs in a database trigger.
Changed:
- **Migration `20261129195138_groups.sql`:**
  - **Tables:** `groups`, `group_secrets`, `group_members`, `group_posts`, `group_join_attempts`, `reports`, `user_blocks`, `blocked_terms`, all with RLS and explicit grants.
  - **Passwords:** bcrypt (cost 10) in `group_secrets`, with no policies or grants for anon, authenticated or even the service role.
  - **Reads:** anyone signed in reads `groups` (Discover). Members read `group_members` and `group_posts`, except deleted or hidden posts and those by people they blocked. Reporters read their own reports; moderators read all. Blocks are the user's own rows, written directly.
  - **Writes:** only through 17 allowlisted RPC bodies (SPEC §6), from create, update, password, delete, join and leave to report, list, resolve and hide.
  - **Join rate limit:** five failures since the user's last successful join, within 15 minutes, block that user on that group for 15 minutes from the fifth. `join_group` returns `WRONG_PASSWORD` and `RATE_LIMITED` as results so the attempt is kept. The 200-member limit is checked with the group row locked.
  - **Blocked terms:** a trigger refuses posts and edits containing one (whole words, any case, regex characters escaped) with `BLOCKED_CONTENT`.
  - `member_count` is kept up to date by a trigger.
  - **Policy helpers:** `private.is_group_member(group)` and `private.is_moderator()` answer only about `auth.uid()` and have their own allowlist check in `security.test.sql`.
  - **Realtime and housekeeping:** Realtime is on for `group_posts`. pg_cron is switched on, and `purge-group-join-attempts` runs daily at 03:17 UTC, removing attempts older than 7 days.
- **Migration `20261129195142_group_interactions.sql`:**
  - A linked group post that isn't deleted or hidden is an interaction (`has_interaction`) and counts in `my_library.post_count`.
  - **Account handover:** a `before delete` trigger on `auth.users` hands each owned group to its longest-standing member, or deletes it if empty. This runs however the user is deleted, including from the dashboard.
- `delete-account/handler.ts`: comment only (the handover now lives in the database).
- **SPEC:**
  - §4 data model (`hidden_at`, one owner per group, one open report per reporter and target);
  - the allowlist and its policy helpers;
  - §5 rows for posts and reports;
  - §6 group contracts in full (`join_group → text`, `avatar_path`, `create_group_post`, `edit_group_post`, new codes `EDIT_WINDOW_CLOSED` and `NOT_FOUND`);
  - `my_library`.
- `src/types/database.types.ts` regenerated.
Proof:
- **pgTAP:**
  - `groups.test.sql` → 147 passed. Every §10.4 row about groups and members (secrets unreadable by authenticated and anon, non-member Discover view, open and locked joins, wrong password logged, the rate limit and its window, owner leave and transfer, last member leaves, `NOT_OWNER`, `NOT_MEMBER`, `GROUP_LIMIT`). Also input limits, `GROUP_FULL`, password set, change and remove, the member list and its RLS, the muted flag, Today in this group across UTC+14, the purge, and anon.
  - `group_posts.test.sql` → 76 passed. Member posts, non-member rejected, blocked terms (whole words, punctuation, phrases, escaped regex), inaccessible study, replies one level deep, no direct writes, non-member reads 0, block hides V's posts for U only, the 15-minute edit window, soft delete hidden from everyone, owner and moderator delete rights, member and non-member `NOT_ALLOWED`.
  - `moderation.test.sql` → 61 passed. Reports on posts, people and groups, open-report dedupe, report RLS (own; moderators all), the moderator-only RPCs, hiding a post settles its reports, users can't make themselves moderators.
  - `access.test.sql` (+6): the §10.2 row "U authored a group question linked to S, paywall off → accessible", plus paywall on, another member, hidden and deleted.
  - `library.test.sql` (+3): `post_count`.
  - `account_deletion.test.sql` (+6): handover to the longest-standing member, empty group deleted, membership and posts gone; the catalog checks still find no rows left.
  - `security.test.sql`: allowlist updated.
- `npm run verify` → Jest **651 passed**, pgTAP **673 passed** (19 files), Deno **62 passed**.
- **The tests caught a real bug:** a non-member could delete another member's post, because their role is SQL null and `not (… or null …)` let it through. Fixed with `coalesce` before anything was pushed.
- **SQL mutants: 27/27 caught.** At first one survived (a blocked term matched at the end of a longer word); that test was added. The 27:
  - rate limit never ends; after 4 failures; ignores the 15-minute span;
  - wrong password not logged; password never checked; 201 members;
  - 11 groups; owner leaves without transfer; owner can't delete posts; the null-role delete;
  - study link not checked; replies to replies; 30-minute edits;
  - blocked terms inside words; blocked terms not escaped;
  - `is_group_member` true for anyone; reporting a post without membership; hiding leaves reports open;
  - Today uses the caller's date for everyone; `member_count` never drops;
  - handover to the newest member; handover deletes every group;
  - deleted posts still interactions; `my_library` counts deleted posts; group posts not interactions;
  - blocked authors shown; hidden posts shown.
- **End to end on the local stack** (scratchpad script, no secrets printed):
  - a real user created a locked group and another joined;
  - the owner called the real `delete-account` function → 200 `{deleted:true}`;
  - the member became the owner (one owner; still locked; member_count 1), and the old auth user returned 404;
  - deleting the member removed the group.

  This shows the trigger also runs when Supabase Auth itself deletes the user (pgTAP can't switch to that role).
Device check: none. There's no app UI until 4.2.
Not verified / risks:
- **Not on cloud dev yet:** `db push` needs the human's OK. It also switches on pg_cron there; the cron job can't be checked until then.
- Realtime delivery under RLS (including soft deletes, which arrive as updates the policy then hides) is checked in 4.3 with the app.
- Reports about a deleted user's posts or profile keep a dangling `target_id` (no personal data), so moderators see "no text" for them.
- Moderators are still to be named by the ministry (§12 Q7); `blocked_terms` starts empty.
- **Pre-existing:** the Jest worker-exit warning is unchanged.
Cloud dev (2026-11-30, human: "ok to push both migrations"):
- `db push --remote --dry-run` listed only `20261129195138_groups.sql` and `20261129195142_group_interactions.sql`, no seeds. Then `db push --remote --yes` applied both to Grow365-data.
- A read-only check (`db query --remote --read-only`) found the cron job `purge-group-join-attempts`, `group_posts` in the Realtime publication and the handover trigger on `auth.users` (1 each); no groups yet.
- Moderator for testing (human, 2026-11-30: "make that a moderator for now"): the developer's own cloud dev account has `profiles.is_moderator = true` (1 row updated). The ministry's moderators replace or join it in 4.4.
Next: 4.2 Discover, join and create.

---

### 2026-11-30 · Task 3.3 Bookmarks and My Studies · DONE (Android); iOS BLOCKED: Apple Developer account
Changed:
- **Migration `20261129151543_my_library.sql`:** `my_library()` lists every published study the caller bookmarked or linked a journal entry to, newest first, with `bookmarked`, `journal_count`, `post_count` (0 until 4.1) and `accessible`.
  - `accessible` is the R1/R2 rule for each row (window in the caller's timezone, or the interaction with paywall off or an entitlement).
  - Unpublished studies are left out. It's allowlisted (`security.test.sql`, now 9 bodies); types were regenerated.
  - SPEC §6 is updated, with `cover_path` replacing `cover_url` to match `home_studies`. PLAN 4.1 now says to add group posts to `my_library`.
- **Reader (`StudyReaderScreen`):** a bookmark toggle sits next to Journal once the server has opened the study. It uses SF Symbols `bookmark`/`bookmark.fill` and Material `bookmark`/`bookmark_added` (expo-symbols, installed since 0.2, so no new native code).
  - Its state comes from My Studies, so the two always agree. The change shows at once and is undone if the server refuses ("Bookmark not changed" with the reason).
  - Removing the bookmark asks first ("Remove bookmark?") only when the study is no longer on Home and nothing else keeps it, because it would then never open again.
- **Journal tab:** an Entries | My Studies segment (`journal-segment-*`).
  - Both labels use the same text size, with weight, colour and an underline marking the selected one. Switching is instant.
  - "New entry" shows only on Entries.
- **`src/features/library/`:**
  - `api/library.ts`: query keys, zod-checked rows, `useMyLibrary`, `useSetBookmark` (`add_bookmark` RPC, or an owner-only RLS delete), and `withBookmark` (the optimistic list, copying only the library's own fields).
  - `MyStudiesList`: a small cover, the title, the study date and why it's kept ("Bookmarked, 2 journal entries").
    - Tapping a row opens the reader. A study that isn't accessible shows a lock and is disabled (only once the paywall exists, Phase 7).
    - It has loading, empty ("Keep a study to come back to"), error and offline states, and pull to refresh.
- Journal saves and deletes now also refresh My Studies.
- `src/lib/errors.ts`: `bookmarkErrorMessage`. "Not available" now also mentions My Studies.
- **Date shift (SPEC §11):**
  - `scripts/shift-study-dates.js <days>` moves every local study date. It refuses unless the Supabase CLI reports the local stack as its target. It's one atomic statement that moves the dates far away and back, because `study_date` is unique.
  - `npm run e2e` serves it to flows on 127.0.0.1 behind a random token (`.maestro/scripts/shift-study-dates.js`, `DAYS: -10` or `reset`). At the end of the run it undoes any shift that's left, pass or fail. Maestro now runs asynchronously so the helper can answer.
  - SPEC §11 is updated (`.js`, not `.mjs`).
- **`.maestro/library.yaml`** (tags `library` and `backend`):
  - A new account bookmarks today's study in the reader, and it appears in My Studies.
  - The dates then move back 10 days. Home has no study today, but My Studies still lists the study (now dated Friday 20 November) and it opens. Removing the bookmark asks first, then the study leaves My Studies.
  - `onFlowComplete` resets the dates.
Proof:
- **pgTAP:** `supabase/tests/library.test.sql` → 24 passed.
  - It covers PLAN 3.3: an old study opens with an interaction and doesn't without one, and with the paywall on and no entitlement it's locked (`accessible = false` and `get_study` refuses).
  - It also covers: newest first; unpublished studies left out; another user's bookmarks and entries don't count; `accessible` equals `can_access_study` on every row with the paywall on and off; the UTC+14 window; removing the only bookmark closes the study; NOT_ALLOWED; anon denied.
- `npm run verify` → Jest **651 passed** (45 suites), pgTAP **373 passed** (16 files), Deno **62 passed**.
- **Mutants:**
  - SQL 7/7 caught: accessible always true, unpublished included, no assert_caller, other users' entries counted, other users' bookmarks counted, window in UTC, oldest first.
  - App 10/10 caught: no sort, remove always drops, no rollback on error, never confirm, always confirm, locked opens, no lock icon, journal save skips the library, bookmark state ignored, whole reader study copied into the cache.
  - The "copied into the cache" mutant was a real bug found while chasing the rollback mutant, and it's fixed.
- **Maestro** (emulator, local stack, Metro on 8082 while the cloud Metro kept 8081):
  - `npm run e2e -- --include-tags library` → 1/1.
  - After the segment fix: `--include-tags library,journal,smoke` → **5/5** (Auth session, Health, Journal, Launch, Bookmarks and My Studies).
  - Study dates were checked back to normal afterwards (19 Nov–2 Dec).
- **Screenshots checked:**
  - `artifacts/screens/reader-bookmarked-light.png`: filled bookmark next to Journal.
  - `library-light.png` and `library-dark.png`: the row, the reason and the segments. The first run showed the two labels on different baselines; fixed and re-shot.
  - `library-after-10-days-light.png`: same study, now dated Friday 20 November.
  - `reader-old-study-light.png`: the old study opened (the header only shows once `get_study` allowed it).
  - `reader-remove-bookmark-light.png`: the dialog copy.
  - `library-empty-light.png`.
  - `journal-list-light.png`: the Entries segment selected, with New entry.
Device check: the human ran all 6 steps on the Pixel against cloud dev: "everything works" (2026-11-30).
Device check (human, Pixel against cloud dev, after `my_library` is pushed there):
1. Open today's study → tap the bookmark icon next to Journal → it fills (Android: bookmark with a tick).   [x] Android  [ ] iPhone
2. Journal → My Studies → the study is listed, "Bookmarked" → tap it → it opens.   [x] Android  [ ] iPhone
3. Write a journal entry linked to yesterday's study → My Studies shows it with "1 journal entry".   [x] Android  [ ] iPhone
4. Tap the bookmark again on today's study → it empties at once with no question; My Studies no longer lists it (unless it has an entry).   [x] Android  [ ] iPhone
5. Airplane mode → tap the bookmark → "Bookmark not changed / You're offline…" and the icon goes back. My Studies shows its offline message or the list loaded earlier.   [x] Android  [ ] iPhone
6. Switching Entries and My Studies feels instant; TalkBack reads them as tabs, with the selected one announced.   [x] Android  [ ] iPhone
Not verified / risks:
- The lock can't appear until Phase 7 (paywall off). It's covered by pgTAP and RNTL only.
- The Remove dialog for an old study can't be reached on the cloud project without waiting days; it's covered on the emulator by the date shift.
- **iOS:** the SF Symbol names haven't been seen on a device.
- **Pre-existing, not from 3.3:** a full Jest run ends with "A worker process has failed to exit gracefully". It also happens on the 3.2 code (stash check, 602 tests). Follow-up: find the open handle.
Cloud dev (2026-11-30, human OK after the Pixel showed "We couldn’t load your studies" because `my_library` was missing there):
- `db push --remote --dry-run` listed only `20261129151543_my_library.sql`, no seeds. Then `db push --remote --yes` applied it to Grow365-data.
Next: 4.1 Group tables (plan-first).

---

### 2026-11-30 · Task 3.2 Journal · DONE (Android); iOS BLOCKED: Apple Developer account
Decided with the human: native tabs ("Native tabs (Recommended)"): the platform's own tab bar.
Changed:
- **Navigation:**
  - `src/app/(app)/(tabs)/_layout.tsx`: `NativeTabs` (`expo-router/native-tabs`, SDK 58) with Home, Journal and Profile.
  - Brand colours (link, muted and surface tokens) and Lexend labels. Icons: SF Symbols on iOS, Material Symbols on Android.
  - Groups joins in 4.2; no empty tab before then.
  - Home and Profile moved into `(tabs)/`. Profile now takes the top safe area itself.
  - `(app)/_layout.tsx`: the reader, the journal editor and Profile's sub-screens push over the tabs.
  - Home's avatar still opens Profile, now as the tab.
- **Migration `20261129135550_journal_list.sql`:** `list_journal_entries(p_entry_id, p_before_created_at, p_before_id, p_limit)`.
  - The caller's own entries, newest first, with the linked study's title and date (users can't read `studies`).
  - Keyset paging on (`created_at`, `id`), so entries at the same instant aren't skipped. The limit is clamped to 1–100.
  - Allowlisted; `security.test.sql` updated. SPEC §6 and §4 updated. Types regenerated.
- **`src/features/journal/`:**
  - `api/journal.ts`: query keys, zod-checked rows, infinite list (30 a page), one entry (seeded from the list cache), save (create or update RPC), delete (owner-only RLS delete).
  - `lib/drafts.ts` and `lib/deviceDrafts.ts`: drafts kept encrypted on the phone, with the same AES-GCM and SecureStore scheme as the session.
    - One record per account with a slot per entry. A new entry from the reader gets its own slot (`new-<studyId>`).
    - Writes run in order; a damaged record counts as no drafts.
  - `JournalScreen` (Journal tab):
    - "Only you can see your journal."; entries grouped by month;
    - the day in the margin, a thin orange margin rule, a 3-line excerpt and the linked study (orange-text token);
    - an empty state ("A place to write it down"), loading, error and offline (with Try again), and an offline notice over cached entries;
    - pull to refresh; the next page loads near the end.
  - `JournalEditorScreen`:
    - Save in the header (disabled until there's text and, for edits, a change);
    - `maxLength` 10,000, with a counter that becomes "N characters left" below 500;
    - a study-link picker;
    - an encrypted draft written after a 500 ms pause and on leaving, then offered again ("Restored your unsaved writing." with Discard);
    - Delete with a confirmation;
    - states for a missing entry, a load error and offline;
    - a failed save explains why and keeps the draft.
  - `StudyLinkPicker`: radio options for the studies that can be opened now (yesterday, today, tomorrow), plus the entry's current older link so editing never drops it, and "No study".
- **Reader:** a header "Journal" button (shown only once the study has opened) opens `/journal/new?studyId=…`, already linked.
- **Account deletion:** also clears this account's local drafts (R10).
- **Supporting code:**
  - `src/lib/errors.ts`: `journalErrorMessage` (offline, STUDY_NOT_ACCESSIBLE, INVALID_INPUT, NOT_FOUND).
  - `src/lib/dates.ts`: `entryDay` (the phone's zone).
  - Test fake: table deletes, and an empty journal by default (every tab mounts at once).
Proof:
- `npm run verify` → Jest **42 suites / 602 passed**; pgTAP **15 files / 349 passed** (`journal_list.test.sql` new, 17); Deno 62; typecheck, lint and format clean.
- New unit and RNTL tests:
  - `journalLogic.test.ts` (16): rows, paging cursor, retry, entry dates incl. UTC+14, UTC−10 and the Chicago DST change, month grouping, link options, drafts.
  - `JournalScreens.test.tsx` (16): list, empty, offline and retry, paging, open, create, link, from the reader, counter, draft restore and Discard, save on leaving, offline save keeps the draft, refused link, edit (keep and remove link), delete with confirmation, entry gone.
  - Reader: Journal button present and linked, and absent for a study that didn't open.
  - Delete account: drafts cleared.
- App mutation checks, **12/12 caught**:
  - drafts never differ; whitespace can be saved; draft kept after save; older link dropped; reader draft shares a slot; Journal button always shown; offline message generic; delete without confirming; leaving drops the last words; account deletion keeps drafts; no length limit; an unchanged edit can be saved.
  - "Leaving drops the last words" first survived: the test's Back didn't leave the screen. I rewrote it with a stretched pause, and it's now caught.
- Maestro:
  - `--include-tags journal` → passed (2m 21s). The first run failed in the flow: typing into existing text lands mid-line under Maestro, so the edit step now changes the study link instead.
  - Full `npm run e2e` (navigation changed) → **14/14 passed** (20m 58s).
- Screenshots I opened:
  - `journal-empty-light`;
  - `journal-editor-light` (today's study linked, 47 / 10,000);
  - `journal-list-light` and `-dark` (the margin rule, the study title in orange text);
  - `journal-editor-from-reader-dark`;
  - the native tab bar in each (Material 3 pill indicator, brand blue selected, Lexend labels).
Cloud dev (human: "yes push it and start the cloud metro"):
- `db push --remote --dry-run` listed only `20261129135550_journal_list.sql`; then pushed.
- Anon `rpc/list_journal_entries` → 401 / 42501.
- Cloud Metro is running; the Pixel is linked over USB and the app was opened fresh.
Device check: the human ran all 8 steps on the Pixel against cloud dev: "everything works" (2026-11-30).
Device check (human, Pixel, cloud dev, after the push):
1. The bottom tab bar shows Home, Journal and Profile; switching is instant; the back gesture from Journal or Profile behaves as expected.   [ ] Android
2. Journal → Write your first entry → type a few lines; the keyboard doesn't cover the text; link today's study; Save → listed with the date and the study.   [ ] Android
3. Open the entry, change the text, Save → the list shows the change.   [ ] Android
4. Drafts: start a new entry, type, then swipe the app closed. Reopen → Journal → New entry → "Restored your unsaved writing." with your text. Discard clears it.   [ ] Android
5. Reader → Journal (top right) → a new entry already linked to that study.   [ ] Android
6. Delete an entry → a confirmation, then it's gone.   [ ] Android
7. Airplane mode: open the Journal tab → saved entries still show with the offline notice. Try to save → the offline message, and the text is kept.   [ ] Android
8. Dark mode: the tab bar, list and editor all read well.   [ ] Android

### 2026-11-29 · Task 3.1 Tables and rules · DONE (local and cloud dev)
Plan approved by the human ("yes"): writes go through server functions; reads and deletes go straight to the tables.
Changed:
- Migration `20261129104723_journal_bookmarks.sql`:
  - `public.bookmarks`: pk (`user_id`, `study_id`), cascades with the user and the study.
  - `public.journal_entries`:
    - `body` is 1–10,000 characters and not only whitespace (check constraint);
    - `study_id` is optional and set to null when the study is deleted;
    - index (`user_id`, `created_at desc`), plus (`user_id`, `study_id`) and `study_id`.
  - Both tables: RLS on; select and delete own (`(select auth.uid())`); no insert or update grants for clients.
  - `private.has_interaction` now counts a bookmark or a linked journal entry.
  - New allowlisted bodies, each with a SECURITY INVOKER public wrapper:
    - `add_bookmark(p_user, p_study, p_now)`: idempotent; `STUDY_NOT_ACCESSIBLE`.
    - `create_journal_entry(p_user, p_body, p_study, p_now) → uuid`: `INVALID_INPUT`, `STUDY_NOT_ACCESSIBLE`.
    - `update_journal_entry(p_user, p_entry, p_body, p_study, p_now)`: `NOT_FOUND`, `INVALID_INPUT`. `STUDY_NOT_ACCESSIBLE` only when the link moves to another study, because R7 keeps entries editable at any time, paywall or not.
  - Server-only helper `valid_journal_body`.
  - `updated_at` is set from `p_now` by `update_journal_entry` rather than by a trigger, so the clock is testable. Clients can't update directly.
- Tests:
  - `journal_bookmarks.test.sql` (new, 75): schema and RLS; bookmark rules incl. UTC+14 and UTC−10 windows, unpublished, missing and null; journal create and update rules incl. exactly 10,000 vs 10,001, whitespace, paywall-on edit of an old linked entry, re-link refused, unlink allowed; NOT_FOUND for another user's entry; owner-only reads; deletes of others' rows affect 0 rows; no direct writes; NOT_ALLOWED; anon 42501; public wrappers with the real clock; study deletion keeps the writing, unlinked.
  - `access.test.sql` (24 → 32): the §10.2 rows with real tables. Bookmarked, paywall off → accessible; another user bookmarked → not; bookmarked, paywall on, no entitlement → not; linked journal entry → accessible; bookmark without access → rejected; deleting the only bookmark → not accessible again; unlinking the only entry → not accessible again. Entitlement rows stay with 7.3; group posts with 4.1.
  - `account_deletion.test.sql` (11 → 13): erin now has a bookmark and a journal entry, and both are gone after deletion (R10). Before, the catalog check was vacuous for these tables.
  - `security.test.sql`: the allowlist now has 7 bodies.
- SPEC: §4 notes, §5 RLS matrix ("via RPC"), §6 for the three RPCs and their errors, and the §4 allowlist sentence. Types regenerated.
Proof:
- Tests first: the new and changed pgTAP files failed before the migration (tables and functions missing; allowlist differed).
- `npm run verify` → Jest 40/567; pgTAP **14 files / 332 passed**; Deno 62; 0 failed. `format:check` clean. `supabase db lint`: only the vendored `tests.authenticate_as` warning.
- SQL mutation checks against the full suite, **8/8 caught**:
  - has_interaction ignores journal entries;
  - add_bookmark skips the access check;
  - update always re-checks access;
  - update never checks access;
  - update finds other users' entries;
  - journal readable by every signed-in user;
  - whitespace-only bodies allowed;
  - study delete cascades to journal entries. This one first survived (the old assertion read null for a deleted row too); the test now checks the row and its text, and it's caught.
Device check: none (database only). The app side comes with 3.2 and 3.3.
Cloud dev (human: "ok go"):
- `supabase db push --remote --dry-run` listed only `20261129104723_journal_bookmarks.sql`; then pushed.
- Both tables are on cloud with RLS on.
- Anon `rpc/add_bookmark` → 401 / 42501; anon read of `journal_entries` → 401.
Next: 3.2 Journal.

### 2026-11-29 · Phase 2 complete (Android) · DONE
Human, after the gate checklist (steps 1–8 on the Pixel against cloud dev) and the content-team trial: "everything is ok".
- Verifier: **PASS** on the second run (HEAD 2035d9d). The first run's FAIL, a false screenshot claim, was corrected and fixed (entry below).
- Checks:
  - `npm run verify`: Jest 40 suites / 567; pgTAP 13 files / 247; Deno 62; 0 failed.
  - `npm run doctor`: 20/20; dependencies up to date (Expo 58.1.0).
  - Full `npm run e2e`: 13/13. After the flow fixes, `streak,reader,smoke` 5/5 and Reader 1/1.
- Device sign-off: Android (Pixel) confirmed. iOS is **BLOCKED: Apple Developer account** (expected around 2026-12-05) for 0.3, 0.7, 1.3, 2.4, 2.5 and 2.6. Android-only gate sign-off was approved by the human until then; changes stay iOS-compatible.
Carried forward:
- SPEC §12 questions marked "(Phase 2)" are still open with defaults in place; the ministry should confirm them:
  - Q1: the R4 streak definition, including catching up on yesterday's study;
  - Q2: tomorrow unlocking at local midnight;
  - Q9: whether the reader may hide parts of Adobe's page (not done; nothing is hidden).
- For Phase 3: no §12 question blocks it. Q8 (studies edited after publishing) and Q10 (English only) stay general.
- Still deferred:
  - 1.6 legal pages before publishing;
  - Google pipeline and Expo account migration to the ministry (D14, 6.5);
  - the Pixel delete-account check on cloud;
  - the streak not refreshing at local midnight (pull to refresh works).
Next: Phase 3 starts with **3.1 Tables and rules** `[plan-first]`.

### 2026-11-29 · Phase 2 gate · AWAITING DEVICE SIGN-OFF + CONTENT-TEAM TRIAL
Verifier (second run, HEAD 2035d9d): **PASS**.
- Re-ran `npm run verify`: Jest 40/567, pgTAP 13/247, Deno 62, lint and typecheck clean. Doctor 20/20.
- Confirmed the streak and reader flow edits are stricter, with no assertion lost.
- Its remaining gaps are all human steps: this checklist, the trial, and iOS.
Checks: full `npm run e2e` 13/13 on the updated packages; after the flow fixes, `streak,reader,smoke` 5/5 and Reader 1/1.
Pixel: the dev build was rebuilt for the Expo patch update. One `packageDebug` failure came from stale incremental output after the emulator build; I cleared it and the rebuild succeeded. The app runs against the cloud dev Metro.
Device checklist (human, Pixel, cloud dev; iOS blocked on the Apple account, Android-only sign-off approved):
1. Close and reopen Grow365 Dev → Home opens signed in, with today's study and the streak chip.   [ ] Android
2. Home: swipe to Yesterday and Tomorrow and back; the dots follow, covers are sharp, text is readable; pull down to refresh.   [ ] Android
3. Reader: open today's study → the page loads under the header; scroll it; a link opens outside the app; Back returns to Home.   [ ] Android
4. Streak: read today's study for at least 40 s, go Back → the celebration plays once (bounce, rings, leaf burst, one buzz), and the chip is filled. Open and go back again → nothing plays.   [ ] Android
5. Reopen: with a second account (or tomorrow), read for at least 40 s, swipe the app closed from the reader, reopen → the celebration plays on Home.   [ ] Android
6. Reduce Motion: Settings → Accessibility → Remove animations on, then repeat 5 with another account or day → only a short fade and one buzz. Turn it back off.   [ ] Android
7. Offline: airplane mode, reopen the app → Home shows the cached studies; opening a study shows the offline message with Retry. Airplane mode off → Retry works.   [ ] Android
8. Dark mode: switch the phone to dark → Home, the chip and the reader header all read well.   [ ] Android
Content-team trial (Phase 2 gate): someone at the ministry fills in the dev study Form (a date in the next 3 days, a title, the Adobe Express link) → within a minute the Sheet's `Sync status` says OK → in the app, pull to refresh → the study appears on that day's page and opens in the reader.   [ ] done
Next: the human's results. Then the "Phase 2 complete" entry, and Phase 3 starts with 3.1 Tables and rules `[plan-first]`.

### 2026-11-29 · Phase 2 gate: verifier FAIL, correction and fixes
Verifier (first run): **FAIL**, for one false evidence claim. Code, RLS and the private allowlist, reader hardening, secrets, date logic and test integrity all held up. Its re-run of `npm run verify` and doctor matched mine.
**Correction:**
- The gate-prep entry below says "I checked `streak-before`/`after` (outlined 0 → filled 1, light and dark)". That was wrong for the gate run.
- In the full suite the Reader flow runs first and completes alice's study, so `streak-before-light.png` already showed a filled "1". The Streak flow accepted any starting state and showed no growth.
- I had confused it with `home-today-dark.png`, which is outlined "0" because it was taken before the Reader flow.
Fixes:
- `.maestro/streak.yaml`:
  - creates a new account each run (`subflows/create-account.yaml`), then strictly expects "No streak yet…" before and "1-day streak. You’ve read today’s study." after;
  - this also proves R3 completion end to end, because the chip fills only after a completed view.
- `.maestro/reader.yaml`:
  - the 25 s read uses the `evalScript` hold, because the optional-wait pause can end early;
  - the "scrolled" screenshot is removed: it matched the first shot (same MD5), and a coordinate drag didn't scroll Adobe's page under Maestro either. Scrolling stays a phone check (2.5 Pixel check passed).
- SPEC §4: the allowlist sentence now names all four RPCs (`home_studies`, `record_study_view`, `get_study`, `get_my_streak`), matching `security.test.sql`.
- EAS `preview` environment: deleted the orphan `EXPO_PUBLIC_SUPABASE_ANON_KEY` (human approved). It now holds only `EXPO_PUBLIC_APP_ENV`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `EXPO_PUBLIC_SUPABASE_URL`.
Proof:
- Maestro `--include-tags streak,reader,smoke` → **5/5 passed** (6m 26s); Reader alone re-run after removing the screenshot → passed.
- Screenshots I opened:
  - `streak-before-light.png`: new account "E2E Person", outlined "0";
  - `streak-after-dark.png`: filled orange "1";
  - `reader-page-light.png`: the Adobe page under the native header.
Noted, not changed: `studies.test.sql` uses T = 14:00 UTC where SPEC §10.1 says 13:30. Both give the same local dates.
Still open for the gate: rebuild the Pixel dev build (native patch update), the human's device checklist, the content-team trial, and a second verifier run.

### 2026-11-29 · Phase 2 gate prep: Expo SDK 58 patch updates
At the gate, `npm run doctor` failed one check: 9 packages were behind SDK 58's expected versions. Earlier gates were 20/20, so these were new upstream patch releases. The human chose "Update now, then run the gate".
- `npx expo install --fix`:
  - expo 58.0.26 → 58.1.0
  - @expo/ui 58.0.30
  - expo-crypto 58.0.9
  - expo-dev-client 58.0.22
  - expo-glass-effect 58.0.6
  - expo-image 58.0.19
  - expo-router 58.0.33
  - expo-splash-screen 58.0.15
  - jest-expo 58.0.16
  - `deno.lock` picked up the package list too.
- `npm run doctor` → **20/20 checks passed**; dependencies up to date.
- `npm run verify` on the new versions → Jest **40 suites / 567 passed**; pgTAP **13 files / 247 passed**; Deno **62 passed**, 0 failed.
- Emulator dev build rebuilt (`expo run:android`, 8m 21s).
- Full `npm run e2e` on the updated build (local stack reset to the seed) → **13/13 flows passed** in 20m 6s.
  - The flows: Auth session, Change password, Delete account, Health, Home, Launch, Password reset, Profile links, Reader, Reader spike, Sign up, Streak, Themes.
  - 55 screenshots. I checked `streak-before`/`after` (outlined 0 → filled 1, light and dark), `home-today-dark` and `reader-page-light` (the Adobe page under the native header).
- The Pixel's dev build also needs a rebuild before the gate's device check, because the native modules changed.

### 2026-11-29 · Task 2.6 follow-up: a bigger celebration, and celebrating after a reopen · DONE (Android); reopen on device still to be seen
Human: "can we make the celebration animation longer, and more attention grabbing, will the animation also happen for example if the user reads the bible study and then quits the app and reopens to the home screen?"
- Answer before this change: no. The chip only celebrated growth it saw while running; a fresh launch took the first value as the baseline.
Changed:
- `src/features/streak/lib/seenStreakStore.ts` (new):
  - remembers the last streak shown, per account, on this device: AsyncStorage key `grow365-streak-seen-<userId>`, just a number;
  - a damaged value or a storage failure counts as never seen.
- `StreakChip.tsx`, reopen:
  - waits for that stored value, then compares it with the server's streak;
  - growth while the app was closed now celebrates on Home;
  - a first open on a device doesn't celebrate, and a streak that fell is simply remembered;
  - keyed by account, so switching accounts starts from that account's own record.
- `StreakChip.tsx`, celebration (about 1.2 s, was about 0.6 s):
  - the chip bounces to 1.25, then 0.95, 1.05 and rest;
  - the leaf grows to 1.4 with a wiggle (−18°, 14°, −8°, 0°);
  - the number pops up into place;
  - two orange rings spread to 1.8× (the second 250 ms later);
  - six small leaves burst out of the chip and fade.
  - Still one success haptic and one announcement, after the 450 ms settle.
  - Reduce Motion: a 300 ms fade only.
  - The human asked for longer; this is above the usual 150–300 ms (`.claude/rules/app-code.md`), but it plays at most once a day.
- Tests:
  - `seenStreakStore.test.ts` (new): per user, zero, damaged values, storage failures.
  - `StreakChip.test.tsx` new cases: reopen after growth celebrates and stores 3; first open stores without celebrating; a fallen streak stores 1 without celebrating; each account is remembered separately.
Proof:
- `npm run verify:fast` → **40 suites, 567 passed**; typecheck, lint and format clean.
- Mutation checks, all caught: ignore the stored value (1 failed); never write (3 failed); don't wait for storage (1 failed); one record for every account (3 failed).
- Maestro: not run for this change. Memory was tight with the cloud Metro up, so it is covered by the full `npm run e2e` at the Phase 2 gate, which runs next.
- Human on the Pixel: "good now" (the new celebration, steps 1 and 3). Step 2 (reopen) needs a new growth: tomorrow, or a second account.
Device check (human, Pixel, cloud dev; streaks were reset to 0):
1. Open today's study, read for at least 40 s, then go Back → after the slide: bounce, leaf wiggle, the number pops up to 1, two rings, a small burst of leaves, one buzz. About a second, smooth.   [ ] Android
2. Tomorrow, or with a second account: read for at least 40 s, then close the app from the reader (swipe it away) and reopen → the same celebration on Home.   [ ] Android
3. Open and go back again, or close and reopen → nothing plays.   [ ] Android
4. Optional: with Remove animations on, only a short fade, and one buzz.   [ ] Android

### 2026-11-29 · Cloud dev: streaks reset to 0 (human request)
Human: "can you reset the streak of all accounts to 0 for now". The iOS look in Appetize: the human says it's fine for now.
- On cloud dev (Grow365-data, linked through the CLI): `update public.study_views set completed = false, completed_at = null, total_seconds = 0`.
  - 6 views across 2 accounts are now not completed, with 0 s. The rows are kept, so `first_viewed_at` and R2 access to past studies stay.
  - `private.streak(user, now())` → (0, 0, false) for both accounts.
- Local Supabase is unchanged (the seed resets it).
- Each account can now re-test the Pixel celebration: read today's study for at least 20 s, and the streak goes 0 → 1.

### 2026-11-29 · iOS preview in the browser (Appetize) · IN PROGRESS
Human: wanted to see the app on iOS without installing it; chose the Appetize route and approved the `eas build`, the `eas env` changes for the preview environment and the upload to Appetize.
- EAS Simulator (Expo's cloud iOS simulator) is not enabled on the account yet: `eas simulator:availability` → `"available": false`.
- EAS `preview` environment (preview only; values never printed or committed):
  - `EXPO_PUBLIC_SUPABASE_URL` overwritten. It pointed at a different Supabase project (set 22 Jul, before this repo's cloud dev); it now points at cloud dev (Grow365-data).
  - Created `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (sensitive) and `EXPO_PUBLIC_APP_ENV=dev`.
  - Left the old `EXPO_PUBLIC_SUPABASE_ANON_KEY` untouched; the app doesn't read it.
- `eas.json`: new `ios-simulator` profile (extends preview, `ios.simulator: true`, Grow365 Preview identity). It needs no Apple credentials. `src/__tests__/eas-json.test.ts` covers it (11 passed).
- EAS build `136ee00b-4305-45dd-bc5b-e3a806b48d31` (iOS simulator, buildNumber 1) → **FINISHED** 17:01. Downloaded to the gitignored `artifacts/ios/grow365-preview-ios-simulator.tar.gz` (31 MB, `Grow365Preview.app`).
  - Bundle check: the cloud dev URL and a publishable key are embedded; no local URL. `sb_secret_` appears only once, as the guard string in `src/lib/env.ts`.
- Waiting on the human: upload it to Appetize, then look through the app on iOS (layout, safe areas, fonts, dark mode, reader).
- Limits: a simulator can't show haptics, and streaming lag makes motion look rougher than on a phone. The build embeds the JS at build time, so it won't pick up later changes without a rebuild.
- EAS warned that `ios.infoPlist.ITSAppUsesNonExemptEncryption` is missing; set it before the first TestFlight build (6.x).

### 2026-11-29 · Task 2.6 follow-up: celebration hidden behind the back transition · AWAITING DEVICE RE-CHECK (Pixel)
Human: "is there supposed to be a celebration when a streak number goes up? because i don't see it". The Pixel's animation settings are all 1.0, so Remove animations is off.
Cause:
- A read longer than about 30 s completes inside the reader, and the streak refetches there while Home is hidden.
- Home counts as focused as soon as Back is tapped, so the 0.4 s celebration played underneath the reader as it slid away.
- The emulator flow only checked the end state, so it couldn't see this.
Changed:
- `StreakChip.tsx`: the celebration now starts `CELEBRATE_AFTER_MS` = 450 ms after the growth is seen, after the ~350 ms back slide. A pending celebration is cancelled only if Home unmounts.
- Slightly more visible: a 1.15 swell, the leaf unfurling from 0.5, and one soft orange ring spreading and fading (600 ms). Haptic and announcement fire at the start of the swell. Reduce Motion is unchanged (fade only).
- New RNTL test with a fake clock: nothing at 449 ms, the celebration at 450 ms, and the delay at least 400 ms. Mutating the delay to 0 now fails it. The earlier real-time check didn't catch that mutant; this one does.
- `.maestro/streak.yaml`: the "optional wait for never-shown" used as a 25 s pause ended after 10.7 s in one run. Only 12 s were counted, so the view didn't complete and the flow failed correctly. Replaced with an `evalScript` that holds the flow for exactly 25 s.
  - One earlier failure of this flow was the UTC midnight rollover mid-flow: Home's 28 Nov card was re-read after the date changed. The server answered correctly (outlined "1").
Proof:
- `npm run verify:fast` → **39 suites, 553 passed**; typecheck, lint and format clean.
- Maestro `--include-tags streak` → **passed** (2m 53s). Alice's 29 Nov view: 38 s, completed. `streak-after-light.png`: chip filled "2" (28 + 29 Nov), layout unchanged.
Device re-check (human, Pixel, cloud dev): the growth only shows when the streak goes up, so use a new account, or wait until tomorrow on yours.
1. Sign up a new account (or use yours tomorrow), open today's study and read for at least 40 s, then go Back → once the reader has slid away, the chip swells, a soft orange ring spreads from it, the number goes 0 → 1, and you feel one buzz.   [ ] Android
2. Open the study and go back again → nothing plays.   [ ] Android
Next: the human's re-check, then the Phase 2 gate.

### 2026-11-29 · Task 2.6 Streak · Android: DONE · iOS: BLOCKED: Apple Developer account
- Human: ran the 5-step Pixel check against the cloud dev project and reported "all checks pass". The steps covered: the chip states, growth after reading (swell, leaf and buzz), no repeat celebration, Remove animations, and pull to refresh and layout.
- Ticked 2.6 in PLAN. The iPhone check comes when the Apple account arrives.
- Next: every Phase 2 task is ticked, so the Phase 2 gate (`/phase-gate`) is next, plus the content-team trial (someone at the ministry adds a study through the Form and sees it in the app).

### 2026-11-29 · Task 2.6 Streak · AWAITING DEVICE CHECK (Pixel)
Changed:
- Migration `20261128225936_streak.sql`:
  - `private.streak(p_user, p_now)` (server-only helper): R4 over every published study dated up to the caller's `local_today`. It counts back from today if today's study is completed, otherwise from yesterday. Dates without a published study are skipped. Tomorrow read early counts once its date arrives. `longest` comes from a gaps-and-islands query.
  - `private.get_my_streak` (allowlisted, `assert_caller`) and the `public.get_my_streak()` SECURITY INVOKER wrapper.
  - `record_study_view` now returns `(completed, current_streak)`. Both functions were dropped and recreated (the return type changed) with the same rules and grants.
  - Types regenerated. SPEC §6 updated.
- `features/streak`:
  - `api/streak.ts`: `streakKeys`, `toStreak` (zod, exactly one row), `useStreak` (no retry offline).
  - `lib/streakGrowth.ts`: `nextGrowth` decides when to celebrate. Never on the first value; once per growth; held while Home is hidden behind the reader; a fall becomes the new baseline. Also the accessibility label and announcement text.
  - `components/StreakChip.tsx`: a leaf and the number in Home's header. Outlined while today is still to read; filled orange (dark text, 7.8:1) once it's read. A placeholder while loading; hidden if it can't load and nothing is cached.
  - The chip's growth moment: a 160 ms swell and 240 ms settle, the leaf unfurling (320 ms), a 200 ms fade only with Reduce Motion, one success haptic, and one screen-reader announcement.
- Reader: `recordStudyView` returns `{completed, currentStreak}`. The first completed report on a page refreshes the streak query once.
- Home: the chip sits between the greeting and the avatar. Pull to refresh also refreshes the streak.
- `expo-haptics` added (`npx expo install`, human approved 2026-11-29); rebuilt the dev build for the emulator and the Pixel. A Jest stand-in is in `jest.setup.js`, and the Reanimated test stand-in now has shared values.
- Maestro `streak.yaml` (tags `streak`, `backend`): the chip shows → read today's study for 25 s → back → the chip says today's study is read → light and dark screenshots.
Proof:
- Tests first. `streak.test.sql` failed before the migration (function missing); the unit and screen suites failed before the code.
- `npm run test:db` → **13 files, 247 passed**. `streak.test.sql` has 37 assertions:
  - every row of SPEC §10.3, by name (Kiritimati included);
  - tomorrow counting the next day;
  - an unpublished date and a date with no study at all are both skipped;
  - Honolulu (UTC−10) and Chicago across the DST change;
  - an incomplete view doesn't count; another user's views don't count;
  - `record_study_view` returns the streak before and after completion, and after reading tomorrow early;
  - the public wrapper at the real time, NOT_ALLOWED, anon 42501, a null user, no studies at all, and the result shapes.
  - The `security.test.sql` allowlist now includes `get_my_streak`.
- `npm run verify:fast` → **39 suites, 552 passed**; typecheck, lint and format clean.
- Mutation checks:
  - App side (scratchpad `mut/mutate26.js`) → **18/18 killed**. The first run missed one, "refetch the streak after a report that didn't complete", now covered.
  - SQL (scratchpad `mut/mutate26sql.js`, a reset and full pgTAP run per mutant) → **9/9 killed**: anchor, future dates, unpublished dates, incomplete views, longest, missed days, timezone, `assert_caller`, and `record_study_view`'s streak.
- Maestro `--include-tags streak,home,reader,smoke` with `METRO_URL=http://10.0.2.2:8082` → **6/6 passed** (9m 18s). After the leaf fix, Streak passed again (1m 28s).
  - Before that: one run failed at start-up because I forgot the 8082 URL, and one failed because the driver was left behind when I stopped that run. Both were my mistakes in the run, not the app.
- Screenshots checked:
  - `streak-before-light.png` and `streak-after-light.png`: chip "1", filled, leaf readable, header not crowded.
  - `streak-after-dark.png`: orange chip on navy, dark text.
  - The first shots showed the leaf turned 45° looking like an eye, so the leaf is now unrotated and points up-right; re-shot and checked.
  - The outlined "not read yet" state isn't in the screenshots, because alice had already read today's study in the Reader flow. It's covered by the RNTL tests and the device check.
- Cloud dev (human: "After the e2e run", 2026-11-29):
  - `db push --linked --dry-run` listed only `20261128225936_streak.sql`, no seeds. Then `db push --remote --yes` applied it.
  - Check with the publishable key only: anon `rpc/get_my_streak` → 401 `42501`, while a missing function → 404 `PGRST202`.
Device check (human, Pixel on the cloud dev project):
1. Open Home → the leaf chip sits between the greeting and your avatar. If you haven't read today's study, it's outlined with your streak number; with TalkBack it reads "N-day streak. Read today's study to keep it going." (or "No streak yet…").   [ ] Android
2. Open today's study and read for at least 25 s, then go back → the chip turns orange and the number goes up by one (if today wasn't read already). It swells once, the leaf unfurls, and you feel one short success buzz.   [ ] Android
3. Go into the study and back again → no second celebration or buzz.   [ ] Android
4. Settings → Accessibility → Remove animations on, and repeat on a day/account where the streak grows (or note it for tomorrow) → just a short fade, still one buzz.   [ ] Android
5. Pull down on Home → the chip refreshes and stays the same. Motion feels smooth with nothing janky, and the chip doesn't crowd a long greeting at your text size.   [ ] Android
Not verified / risks: iPhone (Apple account). The growth moment's feel and the haptic can only be judged on a phone. The streak doesn't refresh by itself at local midnight; pull to refresh or reopening Home updates it (same as Home's studies).
Next: the human's Pixel check, then tick 2.6 and run the Phase 2 gate.

### 2026-11-29 · Task 2.5 Reader screen · Android: DONE · iOS: BLOCKED: Apple Developer account
- With memory freed: `npm run e2e -- --include-tags home,smoke` → **4/4 passed** (Auth session, Health, Home, Launch; 3m 44s). The earlier Home failure was start-up under memory pressure.
- Human: ran the 6-step Pixel check against the cloud dev project and reported "works as intended". The steps were: cover then page; scrolling; external link; offline and Try again; read then Back; Remove animations.
- Ticked 2.5 in PLAN. The iPhone check comes when the Apple account arrives.
- Next: 2.6 Streak. The human asked not to start it yet.

### 2026-11-29 · Cloud deploy for 2.5 · DONE (cloud dev)
Human: "restart and deploy".
- `db push --linked --dry-run` listed only `20261128220607_get_study.sql`, no seeds. Then `db push --remote --yes` applied it to Grow365-data.
- Check with the publishable key only: an anonymous `rpc/get_study` → 401 `42501`. The function exists (not `PGRST202`) and anon is refused.
- Memory: freed about 6.4 GB of commit first (see memory note). Restarted the emulator (`-memory 2560`), local Metro on 8082 and the cloud Metro on 8081 (Pixel via `adb reverse`). The local functions server stays off (not needed for these flows).

### 2026-11-29 · Task 2.5 Reader screen · IN PROGRESS: Home + smoke flows to rerun, then the Pixel device check
Changed:
- Migration `20261128220607_get_study.sql`: `private.get_study(p_user, p_study, p_now)` (allowlisted, `assert_caller`, `STUDY_NOT_ACCESSIBLE` via `can_access_study`) and the `public.get_study(p_study_id)` SECURITY INVOKER wrapper. It returns the study plus `app_config.reader_mode`. Types regenerated. SPEC §6 and §7 updated.
- `features/reader`:
  - `api/study.ts`: `toReaderStudy` (zod, https only, one row), `useStudy` (no retry offline or for a study that won't open), `recordStudyView`;
  - `lib/readerUrl.ts` (page or `?page-mode=static`);
  - `lib/viewTimer.ts` (pure R3 timer: whole seconds, carried fractions, never backwards);
  - `lib/readerStatus.ts` (loading → ready on first content or `onLoadEnd`; error and offline can't be hidden by the page; offline from Android net errors and iOS NSURL codes);
  - `lib/pageScripts.ts` (`FIRST_CONTENT_SCRIPT`: one `{"type":"content"}` after first contentful paint, idempotent, nothing from the app);
  - `messages.ts` accepts `content`;
  - `hooks/useViewTracking.ts` (counts while the page shows, the screen is focused and the app is in front; reports every 15 s and on every pause or exit);
  - `components/StudyReaderScreen.tsx`:
    - native header with the study title (from Home's cache at once, then the server);
    - the cover with "Opening the study…" until the page paints, then a 200 ms fade (none with Reduce Motion);
    - the hardened WebView (`READER_WEBVIEW_PROPS`, `decideNavigation`, injected at three points, messages only from the study's URL, `renderError` replaces Android's page);
    - its own error and offline states with Try again;
    - "Not available" with Back to Home.
- `errors.ts` `studyErrorMessage`. `jest.setup.js` WebView stand-in. The spike screen narrows the new message type.
- Header buttons: bookmark → 3.3, journal → 3.2 (PLAN notes). No buttons that do nothing.
- Maestro `reader.yaml` (tags `reader`, `backend`): Home → today's study → page appears → light, dark and scrolled screenshots → reads 25 s → Back to Home.
Proof:
- Tests first. pgTAP `get_study.test.sql` and the allowlist row in `security.test.sql` failed before the migration (function missing). The unit and screen suites failed before the code.
- `npm run test:db` → **12 files, 210 passed**: `get_study.test.sql` 16, covering in window, outside, unpublished, missing, null, someone else's `p_user`, anon, `reader_mode`, and UTC+14 / UTC−10 edges with a fixed clock.
- `npm run verify:fast` → **37 suites, 532 passed**, typecheck and lint clean.
- Mutation check (scratchpad `mut/mutate25.js`, 21 mutants across status, timer, tracking, screen, API, URL, page script and errors) → **21/21 killed**.
  - The first run caught 19. One mutant's pattern missed a reformatted line. The other was a real gap (pausing with a carried fraction), now tested.
- Maestro `--include-tags reader,home`:
  - **Reader passed** (5m 9s).
  - Home failed at app start-up: the greeting didn't appear in time, while the PC was critically short of memory. The same start-up passed in Reader, and the Home flow itself is unchanged. To rerun.
  - The smoke run was stopped by a memory shortage (Claude Code stopped the emulator, both Metros and the functions server).
- R3 end to end: local `study_views` for alice after the Reader flow → "Sample study for Saturday 28 November", **82 s, completed**.
- Screenshots checked: `reader-page-light` / `-dark` show the native header with the title and Back (themed in dark), and Adobe's study page (cover photo, "Grow365", "November 18") under it, with no error. `reader-page-scrolled` was taken.
To finish:
1. With memory free: rerun `npm run e2e -- --include-tags home` and `npm run e2e:smoke`.
2. Pixel device check (cloud dev project):
   1. Tap today's cover → the cover shows with "Opening the study…", then the page appears within a few seconds   [ ] Android
   2. Scroll the whole study → smooth; the images are sharp   [ ] Android
   3. Tap a link in the page (for example Instagram at the bottom) → it opens outside the app; come back and the study is still there   [ ] Android
   4. Airplane mode, open a study → "You're offline" with Try again; airplane off, Try again → it loads   [ ] Android
   5. Read for 30 s, Back → Home (the streak chip that uses this comes in 2.6)   [ ] Android
   6. Remove animations on → the cover just disappears (no fade); still works   [ ] Android
Not verified: TalkBack reading of the page; the iPhone (Apple account).
Known limit: if a report fails (offline mid-read), those seconds are dropped; the next report counts again.

### 2026-11-29 · Task 2.4 Home screen · Android: DONE · iOS: BLOCKED: Apple Developer account
Human: ran the 7-step device check on the Pixel against the cloud dev project and reported "all checks pass":
- greeting and real cover; swipe both ways and the dots;
- pull to refresh; the offline note in airplane mode;
- cover → reader placeholder → Back;
- Remove animations on; the largest font size.
Ticked 2.4 in PLAN. The iPhone check comes when the Apple account arrives (Android sign-off is enough for the Phase 2 gate, as decided 2026-11-22).
Next: 2.5 Reader screen.

### 2026-11-29 · Task 2.4 Home screen · Android: AWAITING DEVICE CHECK (Pixel, cloud dev) · iOS: BLOCKED: Apple Developer account
Changed:
- `react-native-pager-view` 9.0.7 (in SPEC's stack). New native dev builds for the Pixel (arm64) and the emulator (x86_64); `expo run:android -d <device>` builds only that device's ABI.
- `src/lib/dates.ts`: `now`, `localDate`, `addDays`, `formatStudyDate`, `relativeDayLabel`, `greetingFor`. Tests cover UTC+14, UTC−10 and a DST change.
- `features/home`:
  - `homeStudies.ts`: `toHomePages` (always three pages; "today" from the server's rows, else the phone), `useHomePages`, `shouldRetryHome` (no retry while offline);
  - `HomeScreen` (greeting with the person's name, Profile avatar, pull to refresh, skeleton, error and offline states, a notice when showing earlier data, content fade-in);
  - `StudyPager` (native pager opening on Today, tappable page dots with accessible labels and a 180 ms CSS transition);
  - `StudyPage` (day label, date, title, scripture, cover card with expo-image or a branded placeholder, press scale, "missing study" text).
- `errors.ts` `isOfflineError`. `study/[id]` is a placeholder reader until 2.5.
- The theme picker and developer tools (server check, spike link) moved from Home to Profile.
- Streak chip: deferred to 2.6 (that task builds `get_my_streak`).
- Maestro:
  - new `home.yaml` (swipes both ways, light and dark);
  - `subflows/open-profile.yaml`;
  - every flow uses `home-screen`;
  - themes, health and spike flows go through Profile;
  - Sign up now checks Home greets the new person by name, and has its own `sign-up` tag;
  - the spike's Back returns to Profile.
Proof:
- `npm run verify:fast` → 30 suites, **464 passed**, 0 failed (typecheck and lint clean).
- Mutation check (scratchpad `mut/mutate24.js`, 15 mutants on `homeStudies.ts`, `HomeScreen.tsx`, `StudyPager.tsx` and `dates.ts`): **15/15 killed**.
  - The first run caught 14/15. The offline-retry rule survived, so it became `shouldRetryHome` with its own tests.
- Full `npm run e2e` (full suite: the task changed shared subflows and app-wide navigation) → **9/11 passed**.
  - Sign up and Reader spike failed on stale assertions in the flows: the server check, and returning to Home from the spike.
  - With the flows fixed, `npm run e2e -- --include-tags sign-up,spike` → **2/2 passed**.
- Screenshots checked:
  - `home-today-light` / `-dark`, `home-yesterday-light`, `home-tomorrow-light`: right day, date, title and cover or placeholder; dots show the current page; readable in both themes.
  - `auth-sign-up-home`: "Good morning, E2E Person" on Today.
  - `profile-theme-cream` / `-dark`: Appearance and Developer sections, readable in both.
Device check (human, Pixel against the cloud dev project):
1. Open the app → Home greets you and opens on Today with the real cover   [ ] Android
2. Swipe left and right → Yesterday and Tomorrow, smooth, the dots follow; tap a dot → it moves there   [ ] Android
3. Pull down → refreshes without a jump   [ ] Android
4. Airplane mode, pull down → "You're offline. Showing the studies loaded earlier." and the studies stay   [ ] Android
5. Tap the cover → the reader placeholder opens; Back returns to Home   [ ] Android
6. With Remove animations on (Settings → Accessibility) → no scaling or fading, still works   [ ] Android
7. Largest font size → nothing cut off on Home   [ ] Android
Not verified: motion feel and real cover image quality (device only); iPhone (Apple account).
Next: the human's Pixel check, then tick 2.4. After that, 2.5 Reader screen.

### 2026-11-29 · Task 2.3 Google Form, Sheet and Apps Script · DONE (developer's Google account, cloud dev project)
Human:
- set up the Form, Sheet and script in their own Google account (DECISIONS D14: migrate before release);
- hit "The Sheet has no "Adobe Express link" column", fixed by `e2d0163` (forgiving title match);
- pasted the updated `Code.gs`, synced the four test rows, and reported "synced, as expected": OK on yesterday, today and tomorrow, and ERROR with the plain bad-link message on the fourth.
Checked from the PC without using the secret:
- `supabase logs --service function-edge`: `ingest-study` POSTs from the Sheet returned 200 (the upserts and the cover upload and finalise calls). 422s came from the bad-link row and earlier attempts before the column fix.
- Public cover URLs answer 200:
  - `study-covers/2026-11-28.png` (1,228,052 bytes);
  - `2026-11-29.png` (2,945,139);
  - `2026-11-30.png` (2,076,676).
  - `finalise_cover` only sets a cover for an existing study, so the three studies exist.
Not verified: reading the study rows themselves (RPC-only, needs a signed-in user). The Home screen (2.4) will show them on the Pixel.
Note for the content team: these covers are 1.2–2.9 MB PNGs. About 1 MB JPEGs would save readers' mobile data (SPEC R11 recommends under 1 MB).
Responder link: `apps-script/README.md` and memory.

### 2026-11-29 · Cover limit raised to 5 MB · DONE (local and cloud dev)
The human asked for cover images up to 5 MB.
- New migration `20261128200218_study_covers_5mb.sql` (bucket `file_size_limit` 5242880). The original bucket migration was already applied on cloud, so it wasn't edited.
- `ingest-study` `MAX_COVER_BYTES` and the "over 5 MB" warning; `apps-script/Code.gs` limit and message; README, SPEC R11 and `.claude/rules/apps-script.md`.
- Tests first: the storage test (5 MB), the Deno handler (a 5 MB `og:image` is copied; 5 MB + 1 gives `COVER_TOO_LARGE`) and the Apps Script limit all failed before the change and pass after.
- `npm run verify` → Jest **27 / 420**, pgTAP **194**, Deno **62**, format clean. Commit `ad8ac2f`.
- Cloud (human: "deploy"): `db push --remote` applied only `20261128200218_study_covers_5mb.sql`; `functions deploy ingest-study` deployed.
  - A post-deploy smoke test was declined by the session's permission check (it reads `secrets/ingest-study.env`). The deploy output itself reported success; the human's Sheet sync is the real check.
- Also fixed earlier today, commit `e2d0163`: the Apps Script matches column titles ignoring case and spacing, and its error lists the titles it found. This came from the human's run: "The Sheet has no "Adobe Express link" column".
- Human: paste the updated `Code.gs`, then Sync selected rows on the four test rows.

### 2026-11-29 · Cloud deploy for 2.1/2.2 · DONE · Task 2.3 Google Form, Sheet and Apps Script · Script DONE · AWAITING human (Google setup and test rows)
Human OK (2026-11-29, "deploy both").
Cloud dev project:
- `db push --remote --dry-run` listed exactly `20261128182841_studies.sql` and `20261128185055_study_covers_bucket.sql`, no seeds. Then `--yes` applied both.
- `functions deploy ingest-study` (1.7 MB).
- `INGEST_HMAC_SECRET`: a random 32-byte value generated into `secrets/ingest-study.env` (gitignored, never printed), set with `secrets set --env-file … --yes`. `secrets list` shows it (digest only).
- Smoke test without writing data:
  - wrong secret → 401 `BAD_SIGNATURE`;
  - right secret with a bad link → 422 `INVALID_INPUT` and the plain message. This proves the cloud secret matches the file.
Reminder: the human asked (2026-11-29) to finish 1.6 (legal pages) before publishing. It's in memory and PLAN 1.6, and comes up whenever they ask what's left.
2.3, changed:
- `apps-script/Code.gs`:
  - pure helpers (`bytesToHex`, `signBody` with UTF-8, `toIsoDate` in the Sheet's zone, `driveFileId`, `columnIndex` by header title, `buildPayload`, `describeResult`);
  - `callIngest` (signed POST, Script Properties only);
  - `syncRow`: cover file from Drive (JPEG/PNG/WebP, ≤ 3 MB checked before upload) → `awaiting_cover` → PUT to the signed URL → `finalise_cover`;
  - writes Sync status, Synced at and Error;
  - installable `onFormSubmit` (defaults Status to Published);
  - menu: Sync selected rows, Sync all rows (5-minute budget, 300 ms pause, resumes from a saved row), Check links, Set up (columns, Status dropdown, trigger).
- `apps-script/appsscript.json`: V8, Sydney zone, narrow scopes (`spreadsheets.currentonly`, `script.external_request`, `script.scriptapp`, `script.container.ui`, `drive.readonly`).
- `apps-script/README.md`: step-by-step setup for the ministry account. It has no real URL or secret, only where to copy them from.
- `.claude/rules/apps-script.md`: Check links uses GET (`UrlFetchApp` has no HEAD method).
Proof (so far):
- `src/__tests__/apps-script.test.ts` (10): loads `Code.gs` in a sandbox with Apps Script-like stand-ins (signed HMAC bytes):
  - shared HMAC vector matches; UTF-8 titles match Node's HMAC; signed-byte hex;
  - columns found by title in any order (required ones enforced); Form dates read in the Sheet zone (a Sydney midnight gives the right day);
  - Drive id parsing; payload building (Unpublished → `is_published: false`); Error text;
  - no real project URL, key or 64-hex secret in the code.
- `supabase/functions/ingest-study/apps_script_contract_test.ts` (3): `Code.gs`'s `buildPayload` output passes `ingest-study`'s own `parseRequest` (published, unpublished with cover, missing date gives the plain message).
- `npm run verify` → Jest **27 / 417**, pgTAP **194**, Deno **61**; lint, typecheck and format clean.
Human (to finish 2.3), steps in `apps-script/README.md`:
1. Create the Form (six questions, exact titles) in the ministry account and link a new Sheet.
2. Paste `Code.gs` and `appsscript.json` into Extensions → Apps Script; add Script Properties `INGEST_URL` (cloud URL + `/functions/v1/ingest-study`) and `INGEST_HMAC_SECRET` (from `secrets/ingest-study.env`).
3. Grow365 → Set up (authorise).
4. Submit four test answers: yesterday, today with a cover file, tomorrow, and a bad link. Expect OK on three and a plain ERROR on the fourth.
5. Tell Claude. Claude then checks the covers' public URLs and that the studies exist on the cloud, and ticks 2.3.
Not verified / risks:
- The script hasn't run inside Google yet: triggers, Drive access, `UrlFetchApp` PUT to the signed URL and the 6-minute behaviour all need the real run.
- Forms can only cap uploads at 1, 10 or 100 MB, so the 3 MB limit is enforced by the script with a clear message.
Next: the human does the Google setup. Meanwhile 2.4 Home screen can start (it reads `home_studies`).

### 2026-11-29 · Task 2.2 Edge Function `ingest-study` · DONE (local) · Cloud deploy + secret: AWAITING human OK
Changed:
- `supabase/functions/ingest-study/`, pure modules with injected I/O:
  - `signature.ts`: HMAC-SHA256 over `timestamp.body`, WebCrypto verify (constant time), ±300 s, checked after the signature;
  - `payload.ts`: zod (`npm:zod@4.6.7`); plain messages for the Sheet; link normalisation (https, hosts express/new.express/spark.adobe.com, `/page|webpage/<id>`, no query, fragment, credentials or port);
  - `og.ts`: `og:image` with property= or name=, any attribute order or quotes, `&amp;`, relative URLs; twitter:image fallback; https only, no IP-literal or localhost hosts;
  - `handler.ts`: upsert by date with a change log, `created`/`updated`/`unchanged`; cover from `og:image` only when missing or the link changed; uploaded-cover flow (signed upload URL, then `finalise_cover`); warnings instead of failures for cover problems; 64 KB body limit; `SAVE_FAILED` without internal text;
  - `index.ts`: `@supabase/server` admin client (`auth: 'none'`; HMAC is the auth); page fetch with a 10 s timeout and 2 MB cap; image fetch with no redirects and a 3 MB cap.
- Fixtures:
  - `sample-page.property.html` (the real page's `<head>`, saved 2026-11-29);
  - `sample-page.name.html` (same, `name=` form with content first);
  - `hmac-vector.json` (computed with Node crypto; shared with Apps Script in 2.3).
- Migration `20261128185055_study_covers_bucket.sql`: public `study-covers`, 3 MB, JPEG/PNG/WebP, no client policies. `supabase/tests/storage.test.sql` (8).
- `supabase/config.toml` `[functions.ingest-study] verify_jwt = false`. Local secret in `supabase/functions/.env` (gitignored, random, never printed).
- `test:functions` also type-checks `ingest-study/index.ts` (package.json, SPEC §9). SPEC §6 has the contract.
Proof:
- Tests first: the Deno suite failed (modules missing), then passed. Three test-side fixes:
  - an empty-secret test tried to *sign* with an empty key, so it now signs with a real one while the server has none;
  - Storage forbids direct deletes, so the test asserts 42501;
  - one storage assertion is scoped to its own file.
- `npm run verify` → Jest **26 / 407**, pgTAP **11 files / 194**, Deno **58 passed** (13 existing + 45 new: signature 10, payload 10, og 8, handler 17); both entry points type-check; lint and format clean.
- Mutation checks, all caught:
  - no timestamp check → 3 failed;
  - signature ignored → 5;
  - any https host → 1;
  - query string kept → 7;
  - cover refetched on every sync → 1;
  - internal image hosts allowed → 1;
  - no 3 MB limit → 1.
- Live probe on the local stack, signed like Apps Script (the real Adobe sample page fetched):
  - create → `created`; row has the normalised link; cover `2027-01-15.jpg` (image/jpeg, 79,271 bytes); public URL 200;
  - resend → `unchanged`; title edit → `updated`;
  - wrong secret → 401 `BAD_SIGNATURE`; 400 s old → 401 `STALE_TIMESTAMP`; other host → 422 with the plain message;
  - upload flow: `awaiting_cover` + signed URL → early finalise 422 `COVER_NOT_UPLOADED` → PUT 200 → finalise `cover_saved`, `cover_path` set.
  - Probe rows deleted and probe files removed through the Storage API.
- Local quirk: inside Docker the function sees Supabase at `http://kong:8000`, so locally issued signed upload URLs use that host (the probe rewrote it to 127.0.0.1:54321). On cloud, the function's URL is the public project URL.
- Ops note: the local edge-runtime container had disappeared (memory clean-up). `supabase functions serve` recreated it on the second try.
Human (before 2.3):
1. OK to deploy `ingest-study` to the cloud dev project and set its secret: `npx supabase functions deploy ingest-study` and `npx supabase secrets set INGEST_HMAC_SECRET=<new random value>`. The same value goes into Apps Script's Script Properties in 2.3; Claude will generate it without printing it to logs.
2. OK to `db push` the 2.1 and 2.2 migrations (studies, study views, study-covers bucket) to the cloud dev project.
Not verified / risks:
- Not on the cloud yet (above). No Apps Script yet (2.3).
- If a cover changes type (for example .jpg to .png), the old file stays in the bucket. It's harmless (unused); a cleanup can come later.
- Adobe could change its page markup. The parser has fallbacks, and a missing image only produces a warning.
Next: 2.3 Google Form, Sheet and Apps Script (`[human]`).

### 2026-11-29 · Task 2.1 Studies, access rules and views · DONE (local)
Plan approved by the human ("go", 2026-11-29), with two decisions made along the way (DECISIONS D15):
- RPC-only reads of `studies`;
- a private-schema allowlist with caller checks. The CLAUDE.md wrapper pattern needs signed-in users to execute what public wrappers call, which conflicted with the old "no access to private" guard.

Changed:
- Migration `20261128182841_studies.sql`:
  - `studies` (RLS on, no policies, no client grants; https-only links, length checks);
  - `study_views` (read own; writes only via RPC; total 0–7200; `completed` ⇔ `completed_at`);
  - private `local_date`, `access_decision` (pure, immutable), `has_interaction` (false until 3.1/4.1), `has_active_entitlement` (false until 7.3), `paywall_enabled`, `can_access_study`, `assert_caller`;
  - allowlisted bodies `private.home_studies` and `private.record_study_view` (60 s per report, 7,200 total, permanent completion at `min_view_seconds`);
  - public invoker wrappers `home_studies()` and `record_study_view(p_study_id, p_seconds)`.
- `supabase/seed.sql`: one sample study a day from today − 10 to today + 3 (local only).
- `src/types/database.types.ts` regenerated.
- `security.test.sql`: the private-schema check is now an allowlist:
  - anon has no USAGE; client roles have no table or sequence privileges in `private`;
  - `authenticated` can execute exactly `home_studies` and `record_study_view`;
  - anon can execute nothing there.
- Docs: SPEC §4 (private access), §5 (studies via RPC only), §6 (`cover_path`, error codes, `completed` only until 2.6); CLAUDE.md hard rule; `.claude/rules/supabase.md`; DECISIONS D15. PLAN: the deferred §10.2 rows go to 3.1, 4.1 and 7.3; `get_study` to 2.5.
Proof:
- Tests first: new files failed (functions missing), then passed.
- Three test fixes, all in the tests:
  - one read the table in the same statement as the RPC (snapshot), so I split it into two statements;
  - one expected "0 rows" where the stricter "permission denied" applies, so it now asserts 42501;
  - `tests.clear_authentication()` leaves the anon role, so `reset role` comes before server-side setup.
  - After seeding, each file clears `studies` inside its rolled-back transaction (it owns its fixture).
- `npm run verify` → Jest **26 / 407 passed**, pgTAP **10 files / 186 passed**, Deno **13 passed**; typecheck, lint and format clean.
- New pgTAP:
  - `studies.test.sql` (33): §10.1 every row at T = 2026-11-18 14:00 UTC, both DST checks, no-profile UTC fallback, unpublished hidden, Sydney not 21 Nov, anon sees nothing, `home_studies` relative days, NOT_ALLOWED for another user, no direct reads or writes;
  - `access.test.sql` (24): all 16 combinations of `access_decision`, the named §10.2 rows, the paywall flipped on (in-window still accessible, old not), stubs false, helpers not callable by users;
  - `study_views.test.sql` (30): STUDY_NOT_ACCESSIBLE (old, unpublished, missing), INVALID_INPUT (0, −5, null), 10 s not completed, 25 s completed and stamped, 500 s counts 60, 7,200 cap, completion permanent after the threshold rises, read-own RLS, no direct writes, NOT_ALLOWED, anon refused.
- Mutation checks (throwaway test files that redefine one function inside the rolled-back transaction), all caught:
  - paywall ignored → 2 failed;
  - everything accessible → 6 failed;
  - local date always UTC → 6 failed;
  - no caller check → 3 failed;
  - no 60 s cap → 1 failed.
  - Two first attempts errored before running (different parameter names), so I redid them; the results above are the real runs.
- API probe as seed alice (local): `home_studies` → −1/0/+1 for 27/28/29 Nov (UTC); `record_study_view(25)` → completed; 0 s → INVALID_INPUT; `from('studies')` → 42501; own `study_views` readable; `schema('private').rpc(...)` → **PGRST106 Invalid schema: private**; anon → 42501.
Not verified / risks:
- Not on the cloud dev project yet: `db push` needs the human's OK. The app doesn't call these RPCs until 2.4 and 2.5, so nothing breaks meanwhile.
- No UI in this task, so no Maestro or device check.
- `has_interaction` and `has_active_entitlement` are stubs until 3.1, 4.1 and 7.3. Their §10.2 real-table rows are listed in PLAN.
Next: 2.2 Edge Function `ingest-study`.

### 2026-11-29 · Cloud dev project: delete-account deployed, support-email migration applied · DONE
The human OK'd it on 2026-11-29 ("deploy").
- `npx supabase db push --remote --dry-run` listed only `20261128122526_support_email.sql`. Then `db push --remote --yes` → applied.
  - In CLI 3.2, plain `db push` targets the local stack.
- `npx supabase functions deploy delete-account --yes` → deployed (script 983 kB).
- Smoke test against the cloud with the publishable key only, no session:
  - POST → **401 `NOT_AUTHENTICATED`** (our function's own check);
  - GET → **405 `METHOD_NOT_ALLOWED`**.
- Finding: with the new API keys, the platform's `verify_jwt = true` let a request without `Authorization` reach the function. The function's own JWT check (`@supabase/server`, `auth: 'user'`) is what protects it. Every future user-facing function must check auth in code too (`.claude/rules/supabase.md` already says to).
- Pushed to GitHub: `bf033aa..5e0461e` (design notes, 1.5, 1.6).
Device check (human): on the Pixel (cloud), create a throwaway account → Profile → Delete account → type DELETE → Welcome shows "Your account has been deleted." → that account can't sign in.   [ ] Android

### 2026-11-28 · Task 1.6 Legal and support pages · App side DONE · BLOCKED: ministry approval and publishing on Wix
Human decisions (2026-11-28):
- host on the ministry's Wix site;
- draft all five pages for ministry review;
- support email **support@grow365.net**;
- minimum age **13+**.
SPEC §12 Q4 and Q7 are updated.
Changed:
- Drafts in `docs/legal/`: `privacy.md`, `terms.md` (zero tolerance for objectionable content and abusive users), `support.md`, `delete-account.md` (Google Play: deletion without the app), `child-safety.md` (Play: CSAE standards and a designated contact).
  - `README.md` has the exact Wix slugs, publishing steps, and the `[[…]]` placeholders only the ministry can fill (legal name, address, governing law, dates, server region).
  - Written from SPEC §3–§6: what's collected (account, photo, journal, bookmarks, reading activity, groups, reports/blocks, push tokens), service providers (Supabase, Brevo, Expo/Apple/Google push, Adobe for the study pages), retention and deletion as built in 1.5.
  - Marked as drafts, not legal advice.
- `src/lib/links.ts`:
  - `LEGAL_URLS` now on the canonical `https://www.grow365.net/…` (grow365.net 301s there): privacy, terms, support, deleteAccount, childSafety;
  - `SUPPORT_EMAIL`.
- Migration `20261128122526_support_email.sql`: `app_config.support_email = "support@grow365.net"` (test changed first, failed, then passed).
- Profile, regrouped with a `ProfileRow` component: Change password › | Privacy Policy ↗, Terms of Use ↗, Help and contact ↗ (system browser, hint "Opens in your browser") | Sign out | Delete account › apart, in red.
- `scripts/check-links.js` + `npm run check:links` (package.json, SPEC §9): GETs every public page; it passes only on 200 at the same host. Its URL list is kept equal to `LEGAL_URLS` by a test.
- Maestro `profile-links.yaml` (tag `profile`).
Proof:
- Tests first: links, Profile rows and the checker failed (module missing, 5 tests), then passed.
- `npm run verify` → Jest **26 suites / 407 passed**, pgTAP **7 files / 96 passed**, Deno **13 passed**; typecheck, lint and format clean.
- `npm run e2e -- --include-tags profile` → **1/1 passed** (Profile links, 1m 33s).
  - `profile-links-light` and `-dark` checked: six rows grouped by space, ↗ on the web rows, red only on Delete account.
  - `profile-privacy-browser`: tapping Privacy Policy opened Chrome over the app (the emulator's Chrome shows its first-run screen).
- `npm run check:links` → **5 of 5 FAIL (404)**: the pages aren't published yet. This is the blocker.
Human (to unblock):
1. The ministry reviews, edits and approves the five drafts in `docs/legal/` and fills every `[[…]]`.
2. Create the mailbox support@grow365.net and make sure someone reads it (reports within 24 h).
3. Publish the pages on Wix at the slugs in `docs/legal/README.md`.
4. Tell Claude. `npm run check:links` must print "All pages load.", then 1.6 is ticked.
Also waiting for an OK: apply the support-email migration to the cloud dev project (`supabase db push`), together with deploying `delete-account` (1.5).
Not verified / risks:
- The ↗ glyph renders smaller and thinner than › in Lexend. It's fine for now; revisit with real icons in the design pass.
- The drafts describe groups, photos and moderation that arrive in Phases 4–5. They must stay true at release (README "Keeping them true").
- Wix may add its own cookie banner to these pages.
Next: 2.1 (Phase 2) can start while 1.6 waits on the ministry. Phase 1 can't close (`/phase-gate`) until 1.6 is done.

### 2026-11-28 · Task 1.5 Delete account · DONE (local stack + Android emulator) · Cloud deploy of `delete-account`: AWAITING human OK
Plan approved by the human (2026-11-28): add `@supabase/server` and `zustand`; confirm with DELETE only (no password).
Changed:
- Edge Function `supabase/functions/delete-account/`:
  - `handler.ts` (pure; caller and Auth admin call injected);
  - `index.ts` (wires `npm:@supabase/server@1.9.2` `createSupabaseContext(req, { auth: 'user' })` and `supabaseAdmin.auth.admin.deleteUser`);
  - POST only, no body read. The account comes only from the verified JWT. "Already deleted" (404 / `user_not_found`) counts as success. Errors are `METHOD_NOT_ALLOWED` 405, `NOT_AUTHENTICATED` 401 and `DELETE_FAILED` 500, with no server text.
  - `supabase/config.toml` `[functions.delete-account] verify_jwt = true`; SPEC §6 lists the codes.
- `supabase/tests/account_deletion.test.sql` (11 checks):
  - every foreign key to `auth.users` in public/private cascades or sets null;
  - after deleting a user, no row anywhere references them (catalog-driven, so future tables are covered);
  - signed-in and anon roles can't delete from `auth.users`; other users are untouched.
- App:
  - `useDeleteAccount` (`functions.invoke('delete-account', { method: 'POST' })`, then set the Welcome notice, then `signOut({ scope: 'local' })`);
  - `DeleteAccountScreen` (`/profile/delete-account`): what's deleted (all of R10), immediate and permanent, "Type DELETE to confirm" (trimmed, any case, auto-capitals, no autocorrect), **Delete my account** (danger, disabled until it matches), **Keep my account**;
  - Profile: a separated red "Delete account" row. **Sign out is now neutral text** so red marks only the destructive action;
  - Welcome: a one-off notice "Your account has been deleted." (`accessible` alert, polite live region), fading in with Reanimated `FadeIn` 250 ms + `ReduceMotion.System`. It clears when the person taps Create account or Sign in (not on mount: navigation can mount Welcome twice);
  - `src/features/auth/store/accountNotice.ts` (zustand).
- Design (with the `frontend-design` and `ui-ux-pro-max` skills): calm copy, specific action names (Delete my account / Keep my account; "has been deleted"), a plain unnumbered list, and red only on the final button. Motion: one moment (the notice).
- Theme: new `danger` / `onDanger` tokens (light/cream: white on `#A12B2B`; dark: navy on `#FF8A80`) with a contrast rule in `themes.test.ts`; Button `variant="danger"`.
- `deleteAccountErrorMessage` (`src/lib/errors.ts`): FunctionsFetchError → offline; FunctionsHttpError 401 (from the function or the gateway) → "Your session has ended. Sign in again, then delete your account from Profile."; anything else → "Your account wasn't deleted. Try again in a moment."
- Jest: `src/test/reanimatedMock.js`.
  - Reanimated 4.7's own `react-native-reanimated/mock` throws under jest-expo 58 ("setCSSEventHandler is not available in JSReanimated").
  - `expo-router/testing-library` re-mocks Reanimated with that path and silently falls back to `{}`.
  - So `jest.setup.js` maps both `react-native-reanimated` and `react-native-reanimated/mock` to the small boundary mock.
- `test:functions` (package.json and SPEC §9) first type-checks `delete-account/index.ts` with `deno check --no-lock --node-modules-dir=none`, which doesn't rewrite `deno.lock`.
- PLAN 4.1, 5.1, 6.1: R10 follow-ups (group ownership handover, avatar files, Apple token revoke) written into those tasks.
- Deps: `zustand` ^5.1.0 (`npx expo install`); `@supabase/server` 1.9.2 (Deno `npm:` import, server only; types read from the unpacked tarball before use).
Proof:
- Tests first: pgTAP 11 checks pass as guards (the schema already cascades). Deno failed (module missing), then 13 passed. Jest: 3 suites failed (16 tests), then passed.
- Live probe on the local stack through supabase-js:
  - no session → 401 `NOT_AUTHENTICATED`; GET → 405;
  - POST with a body naming another user → only the caller deleted (the other user and their profile remain);
  - retry with the same token after deletion → 200;
  - garbage token → gateway 401 `UNAUTHORIZED_INVALID_JWT_FORMAT`.
- `npm run verify` → Jest **24 suites / 397 passed**, pgTAP **7 files / 96 passed**, Deno **13 passed** (including the entry type-check), typecheck/lint/format clean.
- Mutation checks, all caught:
  - pgTAP: a table with a non-cascading FK → "Failed test 1";
  - app: user id in the body (1 failed), no sign-out (2), button enabled without DELETE (1), no notice (2), 401 treated as generic (2), notice never cleared (1).
- `npm run e2e -- --include-tags auth` (emulator-5554, local stack, `supabase functions serve`) → **5/5** (Auth session, Change password, **Delete account 2m 1s**, Password reset, Sign up). Re-run after the Sign out colour change → 5/5 in 17m 11s.
- Screenshots checked in `artifacts/screens/`:
  - `profile-with-delete-light`: neutral Sign out, red Delete account apart.
  - `delete-account-light` and `-dark`: heading, permanent warning, list, group note, field, disabled muted-red button, Keep my account.
  - `delete-account-ready-light` and `-dark`: solid red with white text, or salmon with navy text.
  - `welcome-deleted-light` and `-dark`: the notice above the buttons.
  - `delete-account-sign-in-refused`: "That email and password don't match an account."
Device check (human, after the human OKs the cloud deploy): Pixel on the cloud dev project: create a throwaway account → Profile → Delete account → type DELETE → Welcome shows the notice → that account can't sign in.   [ ] Android   [ ] iPhone (Apple account)
Not verified / risks:
- **Not deployed to the cloud dev project.** Until `supabase functions deploy delete-account` runs (needs the human's OK), deleting on the Pixel against cloud fails with "Your account wasn't deleted…".
- R10 parts whose data doesn't exist yet (group handover, avatar files, Apple revoke) are follow-ups in 4.1, 5.1 and 6.1. The pgTAP guard can't see user-id columns without a foreign key (e.g. `groups.owner_id`).
- After deletion, another signed-in device keeps a valid access token until it expires (≤ 1 h); its data is already gone, and its refresh fails.
- If sign-out fails after a successful deletion (no network at that instant), this phone keeps a dead session until the next token refresh signs it out.
- Google Play's web deletion-request page is task 6.4.
Next: the human OKs the cloud deploy (then the Pixel check). Then 1.6 Legal and support pages (`[human]`: the ministry's text).

### 2026-11-28 · Task 1.4 Change password · DONE (Android emulator; no device check required by the task)
Update (same day, after the human freed disk space; C: 88 GB free):
- `npm run e2e` (emulator-5554, local stack, `LOCAL_SUPABASE_KEY=***` in the log) → **8/8 flows passed** in 13m 7s:
  - Auth session 2m 23s, **Change password 3m 10s**, Health 39s, Launch 11s, Password reset 2m 58s, Sign up 1m 32s, Reader spike 1m 44s, Themes 30s.
  - Change password includes the second-session check: refresh 200 before the change, 400 after.
- Screenshots then showed a bug: on Profile, "Change password" had no frame and its `›` wrapped to a second line; Home's Profile link had lost its pill.
  - Cause: `<Link asChild>` drops a Pressable `style` given as a function.
  - Fix: plain `Pressable` + `router.push` for both.
  - Regression test first, failing (1 failed), then passing (`ProfileScreen.test.tsx`: the Home link has a border and the Change password row lays out as a row).
- After the fix:
  - `npm run verify:fast` → Jest **23 suites / 381 passed**, typecheck and lint clean, format clean.
  - `npm run e2e -- --include-tags auth` → **4/4 passed** in 9m 29s (Auth session, Change password, Password reset, Sign up).
- Screenshots checked in `artifacts/screens/`:
  - `profile-light` and `-dark`: heading, email, a framed Change password row with `›`, Sign out in red/salmon.
  - `change-password-wrong-light` and `-dark`: three masked fields, the hint, and "Your current password isn't right…" readable in both.
  - `change-password-done-light` and `-dark`: "Password changed", the message, Done.
  - `auth-signed-in`: Home with the Profile pill.
- The two "Not run: Maestro" items below are resolved by this update.

Original entry (before the disk space was freed):
Changed:
- `useChangePassword` (`src/features/auth/api/authMutations.ts`):
  - re-authenticates with `signInWithPassword` (the session's email + current password);
  - then `updateUser({ password })`, then `signOut({ scope: 'others' })`;
  - a wrong current password stops it before anything changes.
- `changePasswordSchema` (`src/features/auth/schemas.ts`):
  - current password is required, without today's rules (older accounts);
  - new password follows the sign-up rules, the confirmation must match, and new ≠ current.
- `changePasswordErrorMessage` (`src/lib/errors.ts`): `invalid_credentials` → "Your current password isn't right…"; `same_password` → "Choose a new password that's different from your current one." Everything else uses the shared auth messages.
- Screens:
  - `ChangePasswordScreen` (form, then a "Password changed" state with Done);
  - first `ProfileScreen` (`src/features/profile/`): email, Change password, Sign out. The full profile comes in 1.5, 1.6 and 5.1–5.3.
  - Routes `src/app/(app)/profile/index.tsx` and `profile/change-password.tsx`, with a native Back header.
  - The shared `useHeaderOptions` hook is used by the auth stack too.
- Home placeholder: Sign out moved to Profile (SPEC §2); Home has a Profile link until tabs exist.
- `src/features/profile/routes.ts` `PROFILE_HREF`: works around a Windows-only bug in Expo's typed-route generator (`@expo/router-server` `typed-routes/generate.js` removes `/index` before turning `\` into `/`, so the type says `/profile/index`). The router resolves `/profile` (tests assert it).
- Tests:
  - `fakeSupabase` `signOut` no longer emits SIGNED_OUT for `scope: 'others'`, like supabase-js.
  - root-layout sign-out tests now start on Profile; the guard test also covers `/profile` and `/profile/change-password`.
- Maestro:
  - `change-password.yaml` (new);
  - `subflows/sign-out.yaml` goes Home → Profile → Sign out;
  - `scripts/other-session.js` signs in a second "device" through the local Auth API and checks its refresh token.
  - `scripts/e2e.js` passes the local publishable key from the gitignored `.env` as `-e LOCAL_SUPABASE_KEY` (only for a local URL and an `sb_publishable_` value) and masks it in the log.
Proof:
- Probe against the local stack (supabase-js 2.119.2, throwaway user, deleted afterwards):
  - wrong current password → `invalid_credentials` 400, and the session is unchanged;
  - `same_password` 422; `weak_password` 422 with reasons `length` / `characters`;
  - after `updateUser` another session's refresh → `refresh_token_not_found`, so GoTrue already revokes other sessions;
  - `signOut({scope:'others'})` revoked a newer session and kept this one;
  - old password refused, new one works;
  - 40 wrong sign-ins in a row hit no local rate limit.
- Tests first: 6 suites failed (missing modules, routes and functions), then passed.
- `npm run verify:fast` → typecheck and lint clean, Jest **23 suites / 380 passed**, 0 failed. `npm run format:check` clean.
- New tests:
  - `changePassword.test.tsx` (12);
  - `ProfileScreen.test.tsx` (5);
  - `schemas.test.ts` (+5);
  - `errors.test.ts` (+3);
  - `e2e-script.test.ts` (+7);
  - `root-layout.test.tsx` (2 moved to Profile, guard test now 3 cases).
- Mutation check, 5 deliberate breaks, all caught:
  - skip re-auth → 4 failed;
  - `global` scope → 2 failed;
  - no sign-out of others → 1 failed;
  - allow new = current → 2 failed;
  - generic wrong-password message → 2 failed.
- **Not run: Maestro.**
  - The `Pixel_10_Pro` emulator wouldn't start. First not enough commit memory: 4,058 MB free, 4,096 needed. That cleared after stopping the leftover cloud Metro (PID 31784).
  - Then "Your device does not have enough disk space to run avd": C: has 1.5 GB free.
  - Measured (read-only): Temp 5.0 GB, npm cache 4.6 GB, Gradle caches 5.5 GB, Docker WSL disk 13.5 GB, `android/app/build` 1.45 GB.
- No screenshots yet.
Device check (human): Pixel against the local stack after the Maestro run: Profile → Change password with a wrong, then the right current password; a second phone or browser session signed out.   [ ] Android   [ ] iPhone (Apple account)
Not verified / risks:
- The Maestro flow (including `other-session.js`, which uses Maestro's `http.post`) hasn't run yet. It may need fixes.
- Other devices keep a valid access token until it expires (JWT lifetime, 1 hour); only their refresh is refused. That's standard Supabase behaviour.
- Each re-authentication creates a new session; this device's earlier one is revoked by the final `scope: 'others'` call. If someone abandons after a refused new password, an unused session stays on the server until it expires.
- Hardening for 6.2: GoTrue's `require_current_password` would also enforce the current password on the server (it would need a config change on cloud; it doesn't apply to sessions from email codes).
- Apple/Google accounts (6.1) have no password; Change password must be hidden or replaced for them then.
Next: the human frees disk space (or OKs `npm cache clean --force`, about 4.6 GB), then run `npm run e2e -- --include-tags auth`, check the screenshots, and commit 1.4.

### 2026-11-28 · Task 1.3 Sign up, verify, sign in, forgot password · Android + cloud dev: DONE · iOS: BLOCKED: Apple Developer account
Changed:
- Cloud dev project: the human set the auth settings (SETUP §1) and Brevo custom SMTP. With the human's OK, I pushed only the two email templates; details and diagnosis are in the 2026-11-22 entry's 2026-11-28 update.
- `docs/SETUP.md` §1: dev SMTP ticked; note to turn off Brevo's authorised-IP restriction.
- No app code changed since the 2026-11-22 entry.
Proof:
- `npm run verify` (2026-11-28) → Jest **21 suites / 346 passed**, pgTAP **6 files / 85 passed** (Result: PASS), Deno **4 passed**, 0 failed; typecheck, lint and format clean (exit 0).
- Pixel against the cloud dev project (`npm run start:cloud`), human-reported, backed by cloud auth logs (UTC 2026-11-27):
  1. Sign up with a real inbox: `/signup` 200 at 20:42:31, 6-digit code emailed, `/verify` 200 at 20:44:00 → Home.   [x] Android
  2. Sign out, then sign in: a wrong password gave `invalid_credentials` (20:44:31), the right one `/token` 200 (20:44:36).   [x] Android
  3. Forgot password with a code: `/recover` 200 at 21:00:27 (our template: code, no link), `/verify` 200 at 21:01:06, `PUT /user` 200 (new password saved), sign-in `/token` 200 at 21:01:21. Human: "works as intended".   [x] Android
- Earlier reset attempts (20:45, 20:51) got Supabase's default link email. Cause: the hosted Auth server timed out fetching the custom recovery template and fell back to its default. It recovered by itself, with no change from us.
Device check (human):
1. iPhone: sign up, verify, sign in, forgot password against the dev project, once the Apple account exists (expected around 2026-12-05).   [ ] iPhone
Not verified / risks:
- **Supabase template fallback can happen again.** If the platform can't fetch the template, users get a link email the app can't use. The Site URL is still `http://localhost:3000`. Watch for it in Phase 6. If it recurs: report it to Supabase with the request ids above, or move to a Send Email auth hook (needs approval). Before prod, consider pointing the Site URL at a grow365.net page that says "use the code in the app".
- Old-password refusal after the cloud reset wasn't seen in the logs (no failed sign-in after 21:01). It is covered on the local stack by `password-reset.yaml`.
- Prod project needs the same auth settings, templates and SMTP (task 6.5).
- Terms and Privacy links are still placeholders (task 1.6).
Next: task 1.4 Change password.

### 2026-11-22 · Task 1.3 Sign up, verify, sign in, forgot password · Local + Android (local stack): DONE · Cloud: AWAITING human (SMTP + auth settings) · iOS: BLOCKED: Apple Developer account
Dependencies (pinned stack, plain JS, installed with `npx expo install`): `react-hook-form` 7.92.0 and `@hookform/resolvers` 7.0.8.
Changed:
- Local auth config (`supabase/config.toml`):
  - email confirmations on, 6-digit OTP, 1 h expiry;
  - `minimum_password_length = 8` and `password_requirements = "letters_digits"`, so the server enforces the same rule as the app;
  - code-only email templates `supabase/templates/confirmation.html` and `recovery.html` (`{{ .Token }}`, no links).
- Real error shapes probed through supabase-js against the local stack before mapping them:
  - `user_already_exists`, `weak_password` (with `reasons`), `validation_failed` (bad email), `email_not_confirmed`, `otp_expired` (wrong or expired code), `over_email_send_rate_limit`.
  - **Our sign-up trigger's errors arrive as `AuthRetryableFetchError` with status 500** ("Database error saving new user"). The 1.2 `isNetworkError` would have called that "offline". It now counts only status 0/absent as network.
- `src/lib/errors.ts`: messages for every code above plus rate limits, `same_password`, `signup_disabled`, `email_address_not_authorized` (built-in SMTP), session expiry, and leaked passwords (`pwned`). Server text never shown.
- `src/features/auth/schemas.ts` (zod, mirrors the server): name 1–40 with no control characters; email; password ≥ 8 with letters and numbers (Unicode-aware); Terms required; 6-digit code; reset with a matching confirmation.
- `AuthProvider`: new `recovering` state. `PASSWORD_RECOVERY` sets it; only `finishRecovery()` or a sign-out clears it, so USER_UPDATED or TOKEN_REFRESHED can't open the app early. The root guard treats a recovery session as signed out.
- `src/features/auth/api/authMutations.ts`:
  - `useSignUp`: metadata `display_name`, `terms_accepted: true`, `timezone` from `deviceTimeZone()`.
  - `useVerifySignUp`, `useResendSignUpCode`, `useRequestPasswordReset`.
  - `useResetPassword`: verify the recovery code, then `updateUser`, then `finishRecovery`. A retry after a refused password skips the already-used code.
- Screens in `src/features/auth/components/`:
  - Welcome: Create account / Sign in.
  - Sign in: show/hide password; Forgot password? carries the email; email_not_confirmed → "Enter your code", which also sends a fresh code.
  - Sign up: name, email, password, Terms checkbox, links to Terms and Privacy.
  - Verify email and Reset password: "Send a new code" with a 60-second cooldown; an invalid email param shows a way back. Reset also has Cancel, which ends a recovery session.
  - Forgot password.
  - Routes in `src/app/(auth)/`; the auth stack shows a native Back header.
- Shared form components `src/components/form/` (TextField with password toggle, FormTextField for react-hook-form, Button, Checkbox, FormMessage), reusable by later features.
- `src/lib/dates.ts` `deviceTimeZone()`:
  - It uses Hermes `Intl` instead of expo-localization (SPEC R1 names expo-localization). This avoids a new native module now; the server falls back to UTC.
  - Revisit when R1's "send timezone on launch" is built.
- `src/lib/links.ts`: **placeholder** Terms and Privacy URLs (`https://grow365.net/terms`, `/privacy`) until task 1.6.
- Tests:
  - `src/test/appRoutes.tsx` (the shared route tree); `fakeSupabase.ts` gained signUp, verifyOtp (emits SIGNED_IN or PASSWORD_RECOVERY), resend, resetPasswordForEmail and updateUser.
  - `root-layout.test.tsx`: the sign-in tests moved to `authFlows.test.tsx`; added a guard test that signed-in users are kept off `/sign-up`.
- `supabase/tests/profiles.test.sql` line 174: `delete … where id = (select tests.get_supabase_uid('dave'))`.
  - It used to call the volatile lookup once per `auth.users` row. With the extra local users (seed plus e2e sign-ups), the lookup re-ran after dave's row was gone and raised "not found". Same assertion, evaluated once.
- Maestro:
  - `scripts/read-code.js` reads the newest 6-digit code from Mailpit's API (refuses anything but localhost); `scripts/new-email.js` makes unique `e2e.<ms>@test.local` addresses.
  - `subflows/create-account.yaml` (new); `subflows/sign-in.yaml` now goes through Welcome → Sign in.
  - New flows `sign-up.yaml` and `password-reset.yaml` (tag `auth`); `auth-session.yaml` updated.
- `docs/SETUP.md` §1: cloud auth settings checklist (confirm email, OTP length, password policy, templates).
Proof:
- Tests first: 5 suites failed (modules missing, 2 new error mappings), then passed.
- `npm run verify` → Jest **21 suites / 346 tests**, pgTAP **6 files / 85**, Deno **4**, 0 failed. Typecheck and lint clean, `format:check` clean.
- New and changed unit tests: `schemas.test.ts` (27), `errors.test.ts` (27), `authFlows.test.tsx` (41: every screen's validation, success path, server errors, cooldown, missing param, recovery guard, retry without re-using the code, cancel), `AuthProvider.test.tsx` (+2 recovery).
- Mutation check, 6 deliberate breaks, all caught:
  - guard ignores recovery → 3 failed;
  - reset always re-verifies → 1 failed;
  - 500 treated as offline → 3 failed;
  - letters+digits rule removed → 3 failed;
  - PASSWORD_RECOVERY ignored → 4 failed;
  - `terms_accepted` false → 1 failed.
- Maestro on the emulator (local stack, Mailpit):
  - Sign up (2m 52s), Password reset (4m 33s) and Auth session pass on the final run; Health, Launch and Themes in the run before; Reader spike separately. **7/7 flows**.
  - Password reset checks that the old password is refused and the new one works.
  - Two earlier failures were flow-script problems, not app bugs:
    - Maestro tapped mid-text in a filled field, so erasing left part of the old email.
    - After a failed submit the first invalid field takes focus. That's intended, for accessibility: the keyboard opens and Back first closes it. Also, Maestro's `hideKeyboard` presses Back when no keyboard is up.
    - Confirmed with a probe flow: plain Back from Sign up returns to Welcome.
- Screenshots checked in `artifacts/screens/`:
  - `auth-welcome-light`: logo, Create account (filled) and Sign in (outlined).
  - `auth-sign-up-errors-light` and `-dark`: all four messages in red or salmon, name field focused.
  - `auth-sign-up-filled`.
  - `auth-verify-email`: the address, code field, Verify, Send a new code, Use a different email.
  - `auth-reset-mismatch-light` and `-dark`: "The passwords don't match." on the confirm field; readable in dark.
  - `auth-sign-up-home` and `auth-reset-home`: home after verifying and after resetting.
  - Cosmetic: long addresses wrap at a dot ("e2e⏎.1795…").
Device check (human):
1. Pixel against the **local** stack: rebuilt dev build (`npx expo run:android -d 57021FDCH0031G --no-bundler`, BUILD SUCCESSFUL 1m 11s). Metro on 8083 with `EXPO_PUBLIC_SUPABASE_URL=http://192.168.0.90:54321`; codes read from Mailpit on the PC. Human: "test run works well". No account from the Pixel appears in the local database, so the phone run covered the app opening and the existing screens, not a full sign-up with a code (to confirm with the human).   [~] Android
2. Cloud dev project: set the auth settings in `docs/SETUP.md` §1 (confirm email, OTP 6, password policy, the two templates) and custom SMTP. Then do one real sign-up with a real inbox, and one forgot-password, on the Pixel with `npm run start:cloud`.   [ ] Android
3. iPhone: the same once the Apple account exists.   [ ] iPhone
Update 2026-11-28 (cloud check, Pixel, `npm run start:cloud`):
- Human set the auth settings and Brevo custom SMTP on the dev project. Steps 1–4 passed: real sign-up with an emailed code, verify → Home, sign out, sign in.
- Forgot password failed: the email had Supabase's default link (to Site URL `http://localhost:3000`), not a code. `supabase config diff` showed the cloud's recovery subject was still the default "Reset your password", so our template was never saved there. The app's call (`resetPasswordForEmail`) is correct.
- With the human's OK, pushed **only** the two email templates. A cut-down config was used because a full `config push` would also have changed `max_frequency` to 1 s, MFA, Site URL, redirect URLs, the pooler and storage. Command: `supabase config push --workdir <scratch dir with templates-only config.toml> --remote=<dev ref> --yes` → "2 properties pushed", auth `updated`, 19 remote properties untouched. A preview diff run first listed only the two subject updates.
- Pending: human re-runs forgot password (step 5) and confirms the code email arrives.
- Re-test after the push: the email still had a link. The human confirmed the dashboard Reset password body is our template. Cloud auth logs (`supabase logs --remote --service auth --since 3h`), times UTC 2026-11-27:
  - 20:37 sign-up email **rejected by Brevo**: `525 5.7.1 Unauthorized IP address`. Brevo's authorised-IP list blocks Supabase's sending IPs, which aren't fixed. A retry at 20:42 got through.
  - 20:45:14 `/recover` → 504. `templatemailer: template type "recovery": Get "https://api.supabase.com/platform/auth/<ref>/templates/recovery": context deadline exceeded`: the Auth server couldn't fetch the custom template from Supabase's platform.
  - 20:45:17 `/recover` 200. At 20:45:36 a GET `/verify` 303 (the email link was tapped) logged the user in and redirected to the Site URL. 20:46:08 second tap: "Email link is invalid or has expired".
  - 20:50:09 config reload (the template push). 20:51:09 `/recover` 200, with no error logged.
  - The logs don't say which template each email used. Next evidence: the subject of the newest email ("Reset your Grow365 password" means our pushed template was used).
- Human: the newest email (07:51 local = 20:51 UTC) had the subject **"Reset Your Password"**, a link and no code. That is the Auth server's built-in default, although the cloud config now holds our subject. Diagnosis:
  - Supabase docs (self-hosting, Custom Email Templates): "If Supabase Auth cannot fetch the template or if the fetched template is invalid, it falls back to the default template."
  - Not invalid: `recovery.html` and `confirmation.html` have the same structure and are plain ASCII, and the confirmation one renders correctly.
  - So the fetch is failing. The 504 at 20:45:14 and the 200 at 20:45:17 share request id `01a21ec1-26e1-70e5-b6e7-4cccc8ffaa2f`: the template fetch timed out, the server fell back to the default, and still sent the email. The 20:51:09 request (`01a21ec6-ac67-7810-9d1e-9cb0c01720b0`) took 2.7 s, about the SMTP time, with no fetch error. The fallback may have been cached.
  - Cause is on Supabase's hosted platform, not in the app, the templates or our config. Next: retry now; if it still falls back, report to Supabase support with these request ids. Fallback plan (needs approval): a Send Email auth hook that sends through Brevo's API.
- Separate issue: Brevo rejected the 20:40:40 sign-up email (`01a21ebd-12a0-7c19-aa52-a09d32beb9f1`, `525 5.7.1 Unauthorized IP address`). The human should turn off Brevo's authorised-IP restriction (Security → Authorised IPs).
Not verified / risks:
- **Cloud project not configured yet.** Until step 2 it still has link-style emails and the default password policy, so sign-up there won't work with the app. `supabase config push` could apply the settings, but only with the human's OK.
- Real email delivery (SMTP, spam folders, the 60 s resend limit) is untested; locally Mailpit catches everything.
- If the app is killed after a reset code is accepted but before the new password is saved, the next launch opens the app signed in, without the new password. The person was verified by email, and 1.4's Change password covers it.
- Signing up with an already-registered, unconfirmed email returns `over_email_send_rate_limit` locally (resend within `max_frequency`). On cloud (60 s) the message reads "We just sent an email…", which is accurate.
- Terms and Privacy links are placeholders (task 1.6).
- `deviceTimeZone()` relies on Hermes Intl. Verified on the emulator: every account created through the app recorded `Australia/Sydney` (the emulator's zone) in `profiles.timezone`. Not yet seen from a physical phone.
Next: the human finishes step 2 (cloud settings + SMTP) and confirms a real sign-up; then tick 1.3. Task 1.4 (change password) can start meanwhile if the human wants.

### 2026-11-22 · Task 1.2 Supabase client and session security · DONE
Dependencies approved by the human (2026-11-22), installed with `npx expo install`: `expo-secure-store` ~58.0.3, `@react-native-async-storage/async-storage` 2.2.0, `expo-crypto` ~58.0.8 (native) and `@noble/ciphers` 1.3.0 (plain JS).
Changed:
- `src/lib/auth/encryptedStorage.ts`: the LargeSecureStore pattern with AES-256-GCM.
  - Each storage key gets a random 256-bit key in SecureStore (`grow365.enc.<key>`). The value lives in AsyncStorage as `v1.<nonce>.<ciphertext+tag>`.
  - A fresh 12-byte nonce on every write. The storage key name is bound in as associated data.
  - A missing or wrong key, a tampered, truncated or unencrypted record, or an unreadable keystore all lead to the same result: both entries are cleared and `getItem` returns null (the person is signed out; nothing crashes).
  - Operations are serialised, so concurrent writes can't create two keys. Values and keys never appear in error messages.
- `src/lib/auth/deviceSessionStorage.ts`: wires SecureStore (iOS `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`), AsyncStorage and `expo-crypto`.
- `src/lib/auth/autoRefresh.ts`: `bindAutoRefreshToAppState()`.
  - `active` → `startAutoRefresh`; `background` or `inactive` → `stopAutoRefresh`.
  - `unknown` or null (iOS at launch) leaves supabase-js's own ticker running.
  - Failures are swallowed; unbinding stops refresh.
- `src/lib/supabase.ts`: `persistSession` and `autoRefreshToken` on, encrypted storage, `storageKey` `grow365-auth-<appEnv>` (local and cloud sessions never mix). Exports `sessionStorageKey`.
- `src/lib/errors.ts` (new, per app-code rules): `authErrorMessage()` and `isNetworkError()`. Server text never reaches the screen.
- `src/features/auth/`:
  - `components/AuthProvider.tsx`: status `loading`/`signedIn`/`signedOut` from `onAuthStateChange` (INITIAL_SESSION onwards). Binds auto-refresh to AppState. Clears the TanStack Query cache once signed out.
  - `api/useSignIn.ts` and `api/useSignOut.ts`. Sign-out uses scope `local`: this phone only; 1.4 signs out other devices on a password change.
  - `components/WelcomeScreen.tsx`: logo, tagline and a plain sign-in form. Task 1.3 adds sign-up, codes, forgot password and full validation.
- Routes:
  - `src/app/(app)/` (index and spike-reader moved here) and `src/app/(auth)/welcome.tsx`.
  - The root `_layout.tsx` uses `Stack.Protected` with `redirectTo`. The splash stays up until fonts **and** the stored session are ready, so the wrong screen never flashes.
  - `src/components/ThemedStack.tsx` is shared by the layouts.
- Placeholder home: a Sign out button with an offline error (moves to Profile later).
- `app.config.ts`: `expo-secure-store` plugin (`faceIDPermission: false`). Prebuild re-run: the manifest now has `android:fullBackupContent`/`dataExtractionRules` = `@xml/secure_store_*`, so the session key is excluded from Android Auto Backup.
- `jest.setup.js`: the AsyncStorage jest mock (native boundary). `src/test/fakeSupabase.ts`: a fake auth client for router tests.
- `supabase/seed.sql` (new, local only): `alice`, `bob` and `carol@test.local` per SPEC §11, password `grow365-local-1` (SPEC §11 updated).
  - pgTAP users moved from `@test.local` to `@pgtap.local` in `001-grow365-helpers.sql` and `profiles.test.sql`: they collided with the seed (`users_email_partial_key`). Assertions unchanged.
- Maestro:
  - `subflows/sign-in.yaml` and `subflows/sign-out.yaml` (conditional). Health, Themes and Reader spike now sign in first.
  - New `auth-session.yaml` (tags `smoke`, `auth`, `backend`).
Proof:
- Tests first: 5 new or changed suites failed (modules missing), then passed.
- `npm run verify` → Jest **19 suites / 273 tests**, pgTAP **6 files / 85 tests**, Deno **4 passed**, 0 failed. Typecheck and lint clean, `format:check` clean, `npm run doctor` 20/20.
- New unit tests:
  - `encryptedStorage.test.ts` (30): round trip (including 20 KB and unicode), ciphertext-only storage, nonce reuse, a key per slot, no key / wrong key / malformed key / keystore error, slot-swap with its own key, 7 corruption cases, concurrency, recovery after a failed write, no secrets in errors.
  - `autoRefresh.test.ts` (7), `AuthProvider.test.tsx` (7), `errors.test.ts` (10), `supabase.test.ts` (2).
  - `root-layout.test.tsx` (18). Guards: signed-out `/` and `/spike-reader` → `/welcome`; signed-in `/welcome` → `/`. Also: sign in and out, external SIGNED_OUT, cache cleared, nothing rendered before the session is known, error messages never echo the password.
- Mutation check: 5 deliberate breaks, each caught after two tests were tightened:
  - corrupt data not cleared → 11 failed;
  - associated data removed → 1 failed;
  - write queue removed → 1 failed;
  - `(app)` guard forced true → 9 failed;
  - cache clear removed → 1 failed.
- Real local GoTrue: the seed user signs in (refresh token returned); a wrong password → `invalid_credentials`.
- Android dev build rebuilt on the emulator (`npx expo run:android -d emulator-5554 --no-bundler`, BUILD SUCCESSFUL 4m 42s after prebuild).
- `npm run e2e -- --exclude-tags spike` → **4/4 passed** (Auth session 2m 35s, Health, Launch, Themes). `--include-tags spike` → **1/1 passed**. The first attempt failed only because a freshly booted emulator showed "System UI isn't responding" over the app; dismissed and re-run.
- On-device storage check (emulator, signed in): pulled `databases/RKStorage` with `run-as`. It holds one `v1.<nonce>.<hex>` record under `grow365-auth-local`; `refresh_token`, `access_token`, `eyJ` and the email are **absent** in plain text.
- Screenshots checked in `artifacts/screens/`:
  - `auth-welcome-light`: logo, tagline, form; brand blue button with white text.
  - `auth-sign-in-error`: red message "That email and password don't match an account."; password masked.
  - `auth-signed-in` and `auth-session-restored`: home after a cold restart, "Connected to the local server", Sign out button.
  - `auth-welcome-dark`: navy background, cream heading, readable fields, light-blue button with dark text.
  - The existing `home-*` theme shots still come from the Themes flow (now signed in).
Device check (human, Pixel). The Pixel's dev build is out of date: it lacks the new native modules and will fail to load this JS until rebuilt.
1. With the Pixel plugged in: `npx expo run:android -d <pixel serial> --no-bundler`, then `npm run start:cloud` and open **Grow365 Dev** → expected: the welcome screen with the sign-in form (no crash, no red screen).   [ ] Android
2. Signing in on the cloud dev project isn't possible yet. It has no users, and confirmation emails need custom SMTP (task 1.3). The full phone sign-in check happens in 1.3's "one real sign-up on each phone".   [ ] Android
3. iPhone: once the Apple account exists, check the same welcome screen and later a sign-in that survives an app restart (Keychain path).   [ ] iPhone
Not verified / risks:
- **iOS Keychain path** (SecureStore with `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`) has not run anywhere yet (Apple account pending). The code has no Android-only APIs.
- **Real-hardware Keystore:** only the emulator's Keystore was exercised. No phone has signed in yet (cloud sign-up needs SMTP).
- **Offline cold start with an expired access token:** supabase-js may spend a while retrying the refresh before INITIAL_SESSION arrives, keeping the splash up. Not measured; worth checking in 6.3 (resilience).
- **Splash:** if INITIAL_SESSION never arrives, the splash stays up. supabase-js always emits it, but there's no timeout fallback.
- **Typed routes:** `.expo/types/router.d.ts` is regenerated by `expo start`. A clean clone must run Metro once before `typecheck` sees `/welcome` (same as before for other routes).
- **Test pitfall for later tasks:** in RNTL v14 `fireEvent` is async and must be awaited. An un-awaited press inside `renderRouter` silently broke the *next* test.
Next: task 1.3 (sign up, verify, sign in, forgot password). Human first: custom SMTP on the dev project (SETUP §1).

### 2026-11-22 · Task 1.1 Profiles table · DONE
Plan approved by the human (2026-11-22).
Changed:
- SPEC §6: new error codes `INVALID_DISPLAY_NAME` and `TERMS_NOT_ACCEPTED`, and the sign-up metadata contract (`display_name`, `terms_accepted`, optional `timezone`).
- Migration `supabase/migrations/20261121221827_profiles.sql`:
  - `public.profiles` with the SPEC §4 columns. Checks: name 1–40 characters with no control characters; `avatar_path` only inside the owner's folder; `theme` in system/light/cream/dark.
  - RLS on: select own row; update own row. Privileges: select, and update of (display_name, avatar_path, theme, timezone) only. No insert or delete for clients.
  - `private.profiles_guard()` (before insert/update): normalises the name; invalid timezone → `UTC` on insert and `INVALID_TIMEZONE` on update; one timezone change per 24 h (`TIMEZONE_CHANGE_LIMIT`), and the same timezone again is a no-op; stamps `timezone_changed_at` and `updated_at`.
  - `private.handle_new_user()` (after insert on `auth.users`): requires `terms_accepted: true` (JSON boolean) or raises `TERMS_NOT_ACCEPTED`; stamps `terms_accepted_at` with the server clock.
  - `public.set_my_timezone(p_tz)` (SECURITY INVOKER, authenticated only).
  - Helpers `private.normalise_display_name` and `private.is_valid_timezone`.
- Tests:
  - `supabase/tests/001-grow365-helpers.sql`: `tests.create_grow365_user()` creates users with valid sign-up metadata. `app_config.test.sql` and `health.test.sql` now use it (assertions unchanged), because metadata-less users are refused.
  - `profiles.test.sql`: 50 tests (trigger, every policy, column privileges, anon, invalid and fallback timezones, the 24 h limit at 23 h 59 m and 24 h, avatar folder, account-deletion cascade).
- `src/types/database.types.ts` regenerated (profiles, set_my_timezone).
Proof:
- Tests first: `profiles.test.sql` failed (`relation "public.profiles" does not exist`), then **6 files, 85 tests PASS** after the migration (security.test.sql's schema-wide checks pass with the new table and functions).
- Mutation check, one at a time against the local DB, then reset. Each was caught:
  - authenticated granted UPDATE(is_moderator) → test 31;
  - select policy `using (true)` → tests 21–23, 25;
  - guard without timezone validation or the 24 h limit → tests 11, 39, 41, 44–46;
  - avatar folder check dropped → test 30;
  - sign-up without the Terms check → tests 14–16, 20.
- Real local sign-up through GoTrue (`POST /auth/v1/signup`): with metadata → profile "Real User", Australia/Sydney, Terms stamped. Without Terms → HTTP 500 `{"code":"P0001","message":"TERMS_NOT_ACCEPTED"}` and no auth user created (the code reaches the client; useful for 1.3's messages).
- `npm run verify` → Jest 14 suites / 212 tests, pgTAP 85, Deno 4 passed, 0 failed. `format:check` clean.
- Cloud (human approved): `npx supabase db push --remote --dry-run` → only `20261121221827_profiles.sql`; `db push --remote --yes` → applied. Cloud REST as anon: `profiles` → 42501; `rpc/set_my_timezone` → 42501 (401); `rpc/health` → "ok".
Device check: none (no UI in this task).
Not verified / risks:
- No real sign-up on the cloud project yet: confirmation emails need custom SMTP (task 1.3).
- **Any user created without sign-up metadata is refused from now on:** dashboard "Add user", the 6.4 reviewer account, and OAuth sign-ins (Apple/Google, task 6.1) can't pass `terms_accepted`. 6.1 needs a design for this, for example accepting the Terms in the app before starting OAuth and recording it after.
- The 24 h rule uses the database clock (`now()`); tests pin it by setting `timezone_changed_at`, not with a `p_now` parameter.
Next: task 1.2 (encrypted session storage, auth provider and route guards).

### 2026-11-22 · Task 0.7 SPIKE: Adobe Express reader · Android: AWAITING DEVICE CHECK · iOS: BLOCKED: Apple Developer account
Plan approved by the human (2026-11-22), including adding `react-native-webview` (native).
Changed:
- `react-native-webview` 14.0.1 (`npx expo install`). Dev build rebuilt and reinstalled on the Pixel (`npx expo run:android -d 57021FDCH0031G --no-bundler` → BUILD SUCCESSFUL 3m 32s) and the emulator (1m 36s).
- Kept for Phase 2, with unit tests:
  - `src/features/reader/lib/navigation.ts`: `decideNavigation()`, the link allowlist. Only the https study (same path, optional `?page-mode=static`, any #hash) loads in the reader. Other http(s), `mailto:` and `tel:` links open outside with user info stripped. `javascript:`, `data:`, `file:`, `intent:`, `about:` and `blob:` are blocked. Frames load over https but never open outside.
  - `messages.ts`: zod parser for `scroll` and `metrics` messages, 1 KB cap, everything else ignored.
  - `webviewProps.ts`: `READER_WEBVIEW_PROPS`, every safety setting in one place.
- Throwaway, deleted after the decision:
  - `src/app/spike-reader.tsx` (redirects home in prod) and `src/features/reader/spike/` (`SpikeReaderScreen`, `metricsScript.ts` with the measurement script and the optional `TOUCH_FIX_SCRIPT`).
  - "Reader spike (dev)" link on the placeholder home, hidden in prod.
  - `.maestro/spike-reader.yaml` (tag `spike`).
- **Security finding → SPEC §7 and `.claude/rules/reader.md` changed:** react-native-webview hands any URL outside `originWhitelist` straight to `Linking.openURL` before `onShouldStartLoadWithRequest` runs (`WebViewShared.tsx` `createOnShouldStartLoadWithRequest`). With the spec's `['https://*']`, `intent:` URLs could launch other apps and `http://grow@…` would open unsanitised. Now `['*']`, so `decideNavigation()` is the only gate. Tested in `webviewProps.test.ts`.
- `.maestro/subflows/start-app.yaml`: `METRO_URL` default written as a fallback, because a plain default overrode `-e METRO_URL=…`.
- SPEC §7: lessons for task 2.5 (reveal on first content; own error state; inject scripts idempotently at several points).
Proof:
- Tests first: the reader suites failed (modules missing), then passed. `npm run verify:fast` → **14 suites, 212 tests passed**, typecheck 0, lint 0. `format:check` clean.
- `npm run e2e -- -e METRO_URL=http://10.0.2.2:8082` (local Supabase and Metro) → **4/4 flows passed** (Health, Launch, Reader spike, Themes). The spike flow also passed 3 more times on its own.
- Screenshots checked in `artifacts/screens/`:
  - `spike-page-top`, `spike-page-scrolled`, `spike-static-top`, `spike-static-swipe-no-fix` (did not move), `spike-static-scrolled-fix`, `spike-static-dark` (our controls in dark mode).
  - `spike-offline-page`, `spike-offline-static`, `spike-reconnected`; `home-dark` (spike link readable).
- Diagnostics through WebView DevTools (dev builds only): touch-action, injection and the network log.

Findings (Android emulator, Pixel 10 Pro AVD, API 36; the emulator's own network is about 1.5–2 Mbps):
| Check | Page mode (as published) | Static mode (`?page-mode=static`) |
|---|---|---|
| First content (FCP) | 2.7–3.2 s cold; 5.3 s throttled to 1.5 Mbps | 3.9–4.3 s cold; 3.9 s throttled; 1.3–2.5 s warm |
| Main image (LCP, in-page) | 3.7–13 s warm; up to 58 s on the first-ever load | 3.8–7.1 s warm; 25 s once |
| `onLoadEnd` ("fully loaded") | 10–53 s | 9–59 s |
| Data, first-ever load (DevTools, storage cleared) | **11.5 MB**, about 420 requests (10.2 MB from express.adobe.com) | **18.4 MB**, about 360–390 requests (17.6 MB, full-size images) |
| Data, repeat visit (Adobe service worker cache) | 2.0 MB | 1.95 MB |
| Finger scrolling | Works with Adobe's own scroller; one swipe can jump a long way | **Doesn't scroll at all** as published: Adobe's CSS sets `body { touch-action: pinch-zoom }`. Scrolls normally with the 1-line `touch-action: auto` fix (needs the ministry's OK, SPEC §12 Q9) |
| Scroll depth for progress | Not available (Adobe's scroller emits no usable scroll events) | Works (0–100%) with the fix |
| Cookie banner (OneTrust) | Not shown on the emulator (US locale) | Not shown |
| Links | All the page's links have `target=_blank`. A main-frame navigation to instagram.com went through `decideNavigation` → Chrome opened. A script-triggered click is blocked as a popup; a real finger tap needs the phone check | Same |
| Malformed link | `http://grow@grow365.net` is in the live page (added by Adobe's script) → opens as `http://grow365.net/` | Same |
| Back | Hardware back leaves the reader (the WebView has no history of its own) | Same |
| Rotation | N/A: the app is portrait-locked (`orientation: 'portrait'`) | N/A |
| Offline | **Android's own "Webpage not available" page with the raw URL.** Our error and Retry didn't show (the reveal fired on the error page's paint) | Same |
| Large text (font 1.5×) | Changing the system font size rebuilds the screen (`fontScale` not in `configChanges`): back to home, plus the dev-only "multiple navigation containers" warning (the one seen in Expo Go). WebView text size not yet checked | Same |
| Injection | `injectedJavaScriptBeforeContentLoaded` didn't run on one Android load. Fixed in the spike with idempotent scripts injected at 3 points | Same |
| TalkBack / VoiceOver | Not checked yet (human) | Not checked yet (human) |

Recommendation (draft for D4, needs the human's choice and approval to edit DECISIONS.md):
- **Page mode for v1.** It works as Adobe publishes it, needs no change to Adobe's page (no Q9 dependency), and uses about 40% less data on a new study (11.5 vs 18.4 MB). Completion is timer-only (R3 already counts seconds, so nothing is lost).
- Static mode is the fallback **only if** page mode fails on the phones: scrolling feels wrong, or TalkBack/VoiceOver can't read it. It would need the ministry's OK for the scroll fix, and accepts about 60% more data, in exchange for scroll-depth progress.
- Either way task 2.5 must: reveal on first content; show our own error and offline states; check connectivity first; inject scripts idempotently; keep `originWhitelist={['*']}` + `decideNavigation`.
- Data: about 10–18 MB per new study on first open. Worth mentioning to the ministry (mobile data plans); a "Wi-Fi only" pre-load could come later.

Device check (human, Pixel now; iPhone once the Apple account exists):
1. Start Metro: `npm run start:cloud` (stop any old Metro first). Open **Grow365 Dev** → tap **Reader spike (dev)**.   [ ] Android
2. **Page mode:** how fast does the study appear? Scroll top to bottom: does it feel smooth and natural, or jumpy? Are the images sharp?   [ ] Android
3. **Static mode, Scroll fix off:** try to scroll (expected: stuck). Then **Scroll fix on:** scroll top to bottom. Smooth? Images sharp?   [ ] Android
4. At the bottom of the page, tap the **Instagram** icon → expected: it opens outside the app (Instagram or the browser), and "last link" shows instagram.com. Go back to the app.   [ ] Android
5. Is there a cookie banner? If so, dismiss it, tap Reload: does it stay dismissed?   [ ] Android
6. Settings → Display → Font size to the largest, then reopen the spike: is the study's text bigger? (Expect the app to restart to home when you change it.) Set it back.   [ ] Android
7. Settings → Accessibility → TalkBack on: open the spike in each mode and swipe through. Does it read the study text in order? Which mode is easier? TalkBack off.   [ ] Android
8. Airplane mode on → Reload → note what you see (expected: Android's plain error page; the real reader will have its own). Airplane mode off.   [ ] Android
9. **Your pick:** page mode or static mode (with fix), and why.   [ ] Android
10. iPhone: repeat 2–9 once the EAS dev build exists (Apple account, around 2026-12-05).   [ ] iPhone
Not verified / risks:
- All timings are from the emulator on a slowish link; the phone numbers will differ.
- Real finger taps on `target=_blank` links, WebView text size, TalkBack, cookie banner in Australia, and everything on iOS are unverified.
- Static mode's `?page-mode=static` is undocumented by Adobe and could change.
- Data use is high for a daily app.
- Local environment: the human's `npm run start:cloud` Metro on 8081 (started 07:17) hung after the native builds; I couldn't stop it (permission denied, it's the human's process), so I used Metro on 8082.
Device results so far (human, Pixel 10 Pro, 2026-11-22):
- Steps 1–2 (page mode): "loads quick enough", and the human likes Adobe's scrolling effects.   [x] Android
- Step 4: the Instagram icon opened outside the app.   [x] Android
- Step 9: **the human picks page mode**.   [x] Android
- Step 6: with the largest font size, the study's text got bigger in page mode.   [x] Android
- Step 7: TalkBack reads page mode fine.   [x] Android
- Steps 5 (cookie banner, Pixel) and 8 (airplane mode, Pixel) not reported. The offline behaviour is known from the emulator and is covered by task 2.5's requirements.
- **Decision recorded in DECISIONS.md D4: page mode**, timer-only completion, static mode plus fix as the fallback. `app_config.reader_mode` is already `"page"`, so no migration is needed.
- Status: Android half DONE. iOS half BLOCKED until the Apple account (around 2026-12-05). The spike screen stays until the iPhone check, then it's deleted.
- Human decisions (2026-11-22): Android sign-off is enough to open the Phase 2 gate for now; the app must still work on iOS. The Android half is committed locally (task stays unticked); next is task 1.1.
Next: the human does the device check 1–9 and picks a mode. Then D4 is written (with approval), the spike screen is removed, and `reader_mode` is set with a new migration if static is chosen. The iPhone half waits for the Apple account. Phase 2 starts only after sign-off.

### 2026-11-22 · Task 0.6 Supabase: cloud dev project · DONE (human confirmed)
Changed: no code. The human created the dev project "Grow365-data" (region `ap-southeast-2`, status ACTIVE_HEALTHY) and put its URL and publishable key in `.env.cloud` (gitignored; values never copied into docs or commits). They ran `npx supabase login` and `npx supabase link` in their own terminal.
Proof:
- Link check: `supabase/.temp/project-ref` matches the host in `.env.cloud`; `supabase/.temp` is gitignored.
- `npx supabase db push --remote --dry-run` → would push `20261121192834_foundation.sql` only (no seeds, no roles). CLI v3 needs `--remote`; without it, `db push` targets the local stack.
- `npx supabase db push --remote --yes` (human approved) → "Applying migration 20261121192834_foundation.sql… Finished". **This migration is now applied in the cloud and must never be edited.**
- Cloud REST as anon:
  - `rpc/health` → `"ok"` 200, with `apikey` alone and with `apikey` + `Bearer <same key>`.
  - No key → 401 "No API key found". This closes the local-only gap noted below.
  - `app_config` → 42501.
  - `Content-Profile: private` → PGRST106 (schema not exposed).
- `npm run start:cloud -- --port 8085`: the Android bundle contains the `.env.cloud` URL, no `10.0.2.2` URL and no `sb_secret_…`. So shell-set variables do win over `.env`. Temporary Metro stopped afterwards.
- Not run in the cloud: pgTAP (it would install pgTAP and the test helpers into the cloud database) and a signed-in check (it would create a real account and send a confirmation email). The same migration passed all 34 tests locally.
Device check (human):
1. Stop the running `npx expo start` (Ctrl+C), then run `npm run start:cloud` in the VS Code terminal.   [ ] done
2. On the Pixel, open **Grow365 Dev** (not Expo Go) and connect to the server shown in the terminal (scan the QR code, or pick it from the dev launcher's list) → expected "Connected to the dev server" under the theme buttons.   [ ] Android
3. Optional: turn on airplane mode and tap Retry → expected "Can't reach the server"; turn it off, tap Retry → connected again.   [ ] Android
Next: the human runs steps 1–2. Then 0.6 is ticked and committed.
Update 07:21: the human ran `npm run start:cloud` (Metro on 8081), but the Pixel showed a **white screen**. Two causes, neither in the app code:
- The dev launcher reopened a remembered server, `192.168.1.120:8082` (an old Metro on another network), and logged `Couldn't connect to ws://…:8082`.
- When pointed at `192.168.0.90:8081` (PC Wi-Fi; the phone is on 192.168.0.86), the PC itself reached Metro (200) but the phone couldn't. Most likely Windows Firewall: fnm runs Node from a new `fnm_multishells\…\node.exe` path each session, so an "allow Node.js" rule for an older path no longer matches.

Workaround: `adb reverse tcp:8081 tcp:8081`, then open `exp+grow365://?__expo_url=http://127.0.0.1:8081` over USB. The app's Supabase calls still go over the phone's own internet. Result: `artifacts/device/0.6-phone-cloud.png` shows the placeholder home in the phone's dark theme with **"Connected to the dev server"**. No JS errors in the app's logcat.

Follow-up for Wi-Fi without the cable: allow Node through Windows Firewall on private networks for the fnm path, or use `npx expo start --tunnel`. Human confirmed on the Pixel (2026-11-22): "Connected to the dev server".   [x] Android (step 3, airplane mode, not done; the error state is covered by unit tests).

### 2026-11-22 · Task 0.6 Supabase: local stack, dev project and test harness · Local: DONE · Cloud: BLOCKED: dev project + publishable key (human)
Changed:
- Decision D3 changed with the human's approval: dev project in Sydney (`ap-southeast-2`); prod region decided before 6.5. Updated DECISIONS D3, PLAN 0.6, SETUP §1.
- `npx supabase init` → `supabase/config.toml`: `project_id = "grow365"` (Docker container names), local analytics container off to save RAM. Everything else is the CLI default; `[api] schemas` stays `public, graphql_public`, so `private` is never exposed.
- Migration `supabase/migrations/20261121192834_foundation.sql`:
  - Locked-down default privileges: new public objects grant nothing to anon; authenticated never gets TRUNCATE/REFERENCES/TRIGGER; functions aren't executable by PUBLIC.
  - `private` schema (no client access) and `private.set_updated_at()` trigger function.
  - `public.app_config` (key check `^[a-z][a-z0-9_]*$`, `value jsonb`, `updated_at` by trigger), RLS on, one select policy for authenticated, privileges select-only for authenticated and none for anon. Seeded `paywall_enabled=false`, `min_view_seconds=20`, `reader_mode="page"` (provisional until the 0.7 spike), `support_email=null` (SPEC §12 Q7).
  - `public.health()` → `'ok'` (SECURITY INVOKER, `search_path = ''`), executable by anon, authenticated and service_role.
- pgTAP tests in `supabase/tests/`:
  - `000-setup-tests-hooks.sql`: pgTAP plus the Basejump helpers, vendored from commit `d90a51f` (v0.0.6, MIT licence kept in the header).
  - `security.test.sql` (10): RLS on every public table; anon has no table, sequence or function access except `health()`; no TRUNCATE for authenticated; `private` hidden; no SECURITY DEFINER in public; `search_path = ''` everywhere. Extension-owned objects are skipped, because the CLI installs pgTAP into public during runs.
  - `app_config.test.sql` (17) and `health.test.sql` (6).
- `src/types/database.types.ts` generated (`npm run gen:types`).
- App:
  - `@supabase/supabase-js`, `zod` and `@tanstack/react-query` (all JS-only; installed with `npx expo install`).
  - `src/lib/env.ts`: zod validation. A secret key gets its own error; dev/prod require https; messages never contain values.
  - `src/components/EnvErrorScreen.tsx`, rendered by `_layout.tsx` instead of the app when settings are invalid.
  - `src/lib/supabase.ts`: a plain client with no stored session (1.2 adds encrypted storage).
  - `src/lib/queryClient.ts`.
  - `src/features/home/api/health.ts` (`useHealth`, zod-checked response) and `components/ServerStatus.tsx` (loading, connected, and error with retry) on the placeholder home.
- `supabase/functions/_shared/http.ts` + `http_test.ts`: the `{ error: { code, message } }` response helper every Edge Function will use. `supabase/functions` is excluded from tsconfig and ESLint (Deno code). `deno.lock` pins `jsr:@std/assert@1.0.13`.
- `.env` (gitignored): local stack for the emulator. `.env.example` committed. `.env.cloud` (gitignored) for phones via the new `npm run start:cloud`. Documented in SETUP §5 and SPEC §5 and §9.
- `.maestro/health.yaml` (tags `smoke`, `backend`).
Proof:
- `npx supabase start` → 10 containers healthy (Postgres 17.12). `npx supabase db reset` → migration applies cleanly.
- Tests first: before the migration, `npm run test:db` → FAIL (`function public.health() does not exist`, missing table). After: **4 files, 34 tests, PASS**.
- Mutation check: disabled RLS on app_config, granted TRUNCATE to authenticated, added a table without RLS, a function with no search_path, and an anon-executable SECURITY DEFINER function → 6 security tests and 6 app_config tests failed, each naming the culprit. Reset afterwards. The same run showed the new defaults fail closed: anon had no SELECT on the new table and no EXECUTE on the new function, and authenticated had no TRUNCATE.
- REST API as anon (local):
  - `rpc/health` → `"ok"` 200, both with `apikey` only and with `apikey` + `Bearer <same key>` (what supabase-js sends when signed out).
  - `app_config` → 42501 (401).
  - `Content-Profile: private` → PGRST106 "Only the following schemas are exposed: public, graphql_public".
- REST API signed in (throwaway local user `api-check@test.local`, random password not stored): `app_config` → 4 rows; PATCH `paywall_enabled` → 42501 (403).
- `npm run verify` → typecheck 0 errors, lint 0 problems, Jest **11 suites / 163 tests passed**, pgTAP 34 passed, Deno **4 passed, 0 failed**. `npm run format:check` clean. `npm run doctor` → 20/20 checks, dependencies up to date.
- Bundle check: Metro loaded `.env`; the Android bundle contains `10.0.2.2:54321` and no `sb_secret_…` key.
- `npm run e2e` (emulator-5554) → **3/3 flows passed** (Health 35s, Launch 12s, Themes 25s).
- Screenshots checked: `artifacts/screens/health-local-light.png` and `health-local-dark.png` show the placeholder home with "Connected to the local server" in Lexend, readable in both themes, no error overlay.
Not verified / risks:
- **Cloud half not done:** no dev project yet, so the phone hasn't called `health()` against the cloud. Needs the human (below).
- The "can't reach the server" state is proven by unit tests only, not seen on a device. Update 2026-11-22: the env-error screen *was* checked on the emulator's dev build, with Metro started with the three variables blank. Screenshot `artifacts/screens/0.6-env-error.png`: heading, plain explanation, and the three variable names with no values; no red box, and no JS errors in logcat.
- Human reported (2026-11-22) a dev-only console error in **Expo Go** on the phone: "Looks like you have configured linking in multiple places". It comes from Expo Router's `useLinking` and fires when a second navigation root mounts while one is still registered. It doesn't appear in the dev build: not in the Maestro runs, not on the env-error screen, and nothing in logcat. Expo Go isn't how this project runs (CLAUDE.md: development builds; Expo Go ignores our native config). Use "Grow365 Dev". Re-check if it ever shows in the dev build.
- The local gateway answers `rpc/health` even with no `apikey`. The cloud gateway requires it; check when the dev project exists.
- supabase-js sends the publishable key as `Authorization: Bearer` on signed-out REST calls (it leaves it out for Edge Functions). Supabase's gateway accepts this when it matches `apikey`. Our own code (Apps Script, tests) must still send keys only as `apikey`.
- The Basejump helpers stay installed in the local database (schemas `tests`, `test_overrides`) after test runs. They are local only: `supabase/tests` is never pushed.
- A stale Metro from an earlier session was still holding port 8081 (PID 13992); I stopped it. The human's own `npx expo start` on 8082 was left running.
Device check (human):
1. Create the dev project in Supabase (free plan, region **Sydney / ap-southeast-2**), ideally in a ministry-owned organisation. Send Claude the Project URL and the **publishable** key (`sb_publishable_…`). Never send the secret key or the database password.   [ ] done
2. Claude then (with your OK, since it touches the cloud) runs `npx supabase link` and `npx supabase db push` to apply the migration, and writes `.env.cloud`.
3. With `npm run start:cloud` running, open Grow365 Dev on the Pixel → expected "Connected to the dev server" under the theme buttons.   [ ] Android
Next: the human creates the dev project (step 1). 0.6 stays unticked until steps 2–3 pass.

### 2026-11-21 · Task 0.3 Development builds on both phones · Android: DONE (human confirmed) · iOS: BLOCKED: Apple Developer account (expected around 2026-12-05)
Changed: no code. Records the human's Android device check from the 0.3 entry below.
Device check (human, 2026-11-21, Pixel 10 Pro `57021FDCH0031G`, 0.5 dev build):
1. Opened "Grow365 Dev" with `npx expo start` running on the PC → Grow365 heading shown.   [x] Android
2. Edited the heading text in `src/features/home/components/HomePlaceholder.tsx` (it moved there from `src/app/index.tsx` in 0.5), saved → the phone showed the new text; reverted (`git status` clean).   [x] Android
3. iPhone: still blocked; steps unchanged from the entry below.   [ ] iPhone
Not verified / risks: the iOS half is not started. The task stays unticked in PLAN.md until it is done, as PLAN allows for Phase 0.
Next: iOS half when the Apple account arrives; 0.6 can start meanwhile.

### 2026-11-21 · Task 0.5 App identity, theme and fonts · DONE
Changed:
- `src/theme/`: `tokens.ts` (palette, 4-pt spacing, radii, 48-pt min touch target, Lexend families, type scale), `themes.ts` (Light, Cream and Dark themes with 16 semantic colour roles; System resolves from the phone's setting per R12), `contrast.ts` (WCAG luminance and contrast), `ThemeProvider.tsx` (`useTheme()`; preference held in memory until Settings stores it in `profiles.theme`), `index.ts`.
- Colour decisions, with ratios computed:
  - Orange text on light surfaces is `#9A5200`, not SPEC's `#B35F00`, which is only 4.06:1 on cream (fails body text).
  - Dark-theme buttons and links use `#8CC4FF`, because brand blue on navy is 1.70:1.
  - Light themes: surface cream/white, text `#1A1A1A`, muted `#555555`, control edges `#767676`.
  - Dark theme: surface `#13294A`, muted `#B8C2D0`, edges `#8796AD`.
  - SPEC §8 updated with both changes.
- Lexend 400/500/600 via `@expo-google-fonts/lexend` (^0.4.1, JS + font files, installed with `npx expo install`) and `useFonts` in `src/app/_layout.tsx`. The splash stays up until fonts are ready; if fonts fail, the app falls back to the system font.
  - Chose `useFonts` over the expo-font config plugin because the plugin needs per-platform family names (Android filename, iOS PostScript name).
- Root layout: `ThemeProvider` around a themed `Stack` (screen background from the theme) and `StatusBar` style per theme.
- Placeholder home (`src/features/home/components/HomePlaceholder.tsx`, route `src/app/index.tsx` stays thin): Lexend heading, primary tagline, orange accent bar, and `ThemePicker` (`src/features/settings/components/ThemePicker.tsx`).
  - The picker is a radio group with `theme-option-<name>` test IDs and labels, at least 48×48. It moves to Settings later.
- Icons and splash: `scripts/make-icons.mjs` (no dependencies; supersampled shapes and a hand-written PNG encoder) generates PLACEHOLDER art in `assets/images/placeholder/`:
  - `icon.png`: 1024 RGB, full bleed, brand blue with an orange/cream tree
  - `android-foreground.png` and `android-monochrome.png`: 1024 RGBA, tree inside the safe zone
  - `splash.png`: 1024 RGBA
  - `favicon.png`: 48
  - a `README.md`.
  Fully transparent pixels take the nearby shape's colour, so Android's resizer doesn't blend black into the edges; the first version showed a grey fringe.
- `app.config.ts`:
  - icon paths point to the placeholders; adaptive icon background `#004080` (no background image); splash on `#004080` in light and dark (`imageWidth` 200)
  - `android.blockedPermissions`: `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`
  - removed the template's `assets/expo.icon` and `assets/images/*` icons.
- `.maestro/themes.yaml` (tag `theme`): taps each theme option, asserts it's checked, takes screenshots; also System with the emulator in light then dark (`setDarkMode`), leaving light mode on at the end.
Proof:
- Tests first: theme, provider, picker and identity tests failed (missing modules; template icons; no blocked permissions; no tagline), then passed.
- Contrast test `src/theme/__tests__/themes.test.ts`: 84 tests. Every text token (`text`, `textMuted`, `heading`, `link`, `textAccent`, `textDanger`) on `background` and `surface` must be ≥4.5:1; `onPrimary`/`primary` and `onAccent`/`accent` ≥4.5:1; icons, control edges and `primary` on both backgrounds ≥3:1, in all 3 themes. Every colour token must have a rule or be marked decorative (`border`, `accent`); every value must come from the palette; brand orange is never text or an icon on light themes.
- Mutation checks: `orangeText` back to `#B35F00` → 2 failed (textAccent and iconAccent on cream); dark `primary` back to brand blue → 3 failed. Both restored → 84/84.
- `npm run verify:fast` → typecheck 0 errors, lint 0 problems, Jest 8 suites / 144 tests passed, 0 failed. `npm run format:check` → clean.
- `npx expo config --type introspect`: manifest has `READ_MEDIA_IMAGES` and `READ_MEDIA_VIDEO` with `tools:node="remove"`. Generated `android/`: adaptive icon uses `@color/iconBackground` = `#004080` plus foreground and monochrome; `splashscreen_background` = `#004080` (also in `values-night`).
- Dev build rebuilt after `npx expo prebuild --clean -p android` (logs `artifacts/logs/run-android-0.5.log`, `run-android-0.5b.log`): emulator BUILD SUCCESSFUL 3m 45s, then 3m 58s; Pixel 10 Pro 3m 52s. `dumpsys package net.grow365.app.dev | grep -c READ_MEDIA` → 0 on both.
- `npm run e2e` → `[Passed] Launch (36s)`, `[Passed] Themes (34s)`, 2/2 flows, exit 0.
- Screenshots opened and checked:
  - `artifacts/screens/home-light.png`: white background; blue Lexend heading; grey tagline; orange bar; Light pill filled blue with white text; other pills cream with grey edges.
  - `artifacts/screens/home-cream.png`: cream background; Cream pill selected; unselected pills white.
  - `artifacts/screens/home-dark.png`: navy background; cream heading; light-grey tagline; Dark pill light blue with navy text; status bar icons light.
  - `artifacts/screens/home-system-light.png` and `home-system-dark.png`: System selected; follows the emulator's light/dark setting.
  - `artifacts/screens/launch.png`: as above.
  - All in Lexend (geometric letterforms), no error overlays.
Device check (human, optional for this task's proof, useful before the phase gate). Dev build already installed on the Pixel; start `npx expo start` on the PC first:
1. Look at the "Grow365 Dev" launcher icon → expected orange/cream tree on blue in a circle or squircle, nothing clipped.   [ ] Android
2. Open the app → expected a blue splash with the tree, then the home screen in Lexend.   [ ] Android
3. Tap Light / Cream / Dark / System → colours change; with System, switch the phone to dark mode → app turns navy.   [ ] Android
4. Long-press the icon area → Settings → Themed icons on (Android 13+) → expected a single-colour tree.   [ ] Android
Human (from the plan): ask the designer for full-bleed exports per SPEC §8 (iOS 1024×1024 PNG, no transparency or rounded corners; Android 1024×1024 transparent tree inside the middle 66% + a monochrome version; transparent splash art). Then replace the files in `assets/images/placeholder/` (or point `ICONS` in `app.config.ts` at new ones); the app-config tests check sizes and transparency.
Not verified / risks:
- Launcher icon and splash not seen on a launcher: adb swipes didn't open the emulator's app drawer. Checked through the generated Android resources instead (above) and device check steps 1–2.
- In "System" + phone dark mode, Android's gesture bar is drawn dark on navy (both runs). The status bar is right. Follow-up: set the navigation bar style per theme (e.g. `expo-system-ui` / `expo-navigation-bar`) when the real screens are built.
- **Metro hung twice** (port open, no HTTP response) after a native Android build ran while it was serving: `prebuild --clean` + `run:android`, then `run:android` ×2. Restarting Metro fixed it each time. Probably the file watcher and the thousands of files Gradle writes in `android/`. Follow-up: try excluding `android/` and `ios/` build folders from Metro's watcher (`metro.config.js`). Until then, restart Metro after a native build.
- Theme choice resets when the app restarts (in-memory only until Settings writes `profiles.theme`).
- iOS not checked (no Apple account yet); fonts and icons are cross-platform by design, but iOS rendering is unverified.
Next: 0.6 Supabase: local stack, dev project and test harness (needs Docker Desktop running).

### 2026-11-21 · Task 0.4 Maestro and agent tooling · DONE
Changed:
- `.maestro/launch.yaml` (tag `smoke`): runs `subflows/start-app.yaml`, asserts "Grow365", `takeScreenshot: screens/launch`.
- `.maestro/subflows/start-app.yaml`: stops the app, opens the dev build through `exp+grow365://?__expo_url=<METRO_URL>&__expo_disable_onboarding=1&__expo_disable_fab=1` (same link shape `npx expo run:android` uses, plus flags that hide the dev-menu sheet and floating dev button so screenshots show only the app), waits up to 240 s for "Grow365". Overridable env: `APP_ID` (default `net.grow365.app.dev`), `APP_SCHEME`, `METRO_URL` (default `http://10.0.2.2:8081`), `START_TIMEOUT_MS`.
- `.maestro/config.yaml`: runs every top-level flow; `subflows/` is not run on its own.
- `scripts/e2e.js` (+ `.d.ts`) and `package.json` `e2e` → `node scripts/e2e.js`. Why: plain `maestro test .maestro` silently picked the USB-connected Pixel (`Selected device 57021FDCH0031G` in its log), which can't reach `10.0.2.2`. The flow then failed after 4 m 6 s. The wrapper picks the single running emulator (never a phone), or `E2E_DEVICE=<serial>`. It fails with a clear message if there's none or more than one, runs `maestro --device <serial> test --test-output-dir artifacts/maestro .maestro`, then copies that run's screenshots to `artifacts/screens/`. Maestro 2.12 refuses `takeScreenshot` paths outside its output folder and nests files as `<run>/<flow>/takeScreenshot/<path>`, hence the copy. On Windows it starts Maestro through `cmd.exe /d /c` (avoids Node's DEP0190 shell-args warning).
- `docs/SPEC.md` §9: `e2e` script contract updated with the reason (was `maestro test .maestro`).
- `src/__tests__/app-config.test.ts`: Prettier reformat of one long line from 0.3 (no logic change); `npm run format:check` was failing on it.
- Agent tooling: Maestro MCP connected and used (`list_devices`, inline `run`); Expo plugin MCP docs tools connected. Maestro Viewer at http://127.0.0.1:9999/.
Proof:
- Tests first: `src/__tests__/e2e-script.test.ts` failed (module missing), then 14/14 passed. Mutation: making the wrapper pick the first ready device instead of the emulator → 3 failed; restored → passed.
- `npm run e2e` (emulator-5554, Metro warm) → `[Passed] Launch (1m 9s)`, 1/1 flows passed, exit 0, `artifacts/screens/launch.png` copied.
- Negative checks: `E2E_DEVICE=emulator-5999 npm run e2e` → exit 1, "not connected and ready". Changing the assertion to "Grow365 missing" → `[Failed] Launch … Assertion is false`, exit 1; restored.
- `npm run verify:fast` → typecheck 0 errors, lint 0 problems, Jest 4 suites / 36 tests passed, 0 failed.
- `npm run format:check` → all files pass.
- Screenshot `artifacts/screens/launch.png` (1280×2856, emulator) opened: the "Grow365" heading centred on a light grey background, status bar at top. No dev-menu sheet, no floating dev button, no red box or error banner. Light only; dark mode needs the theme from 0.5.
Device check (human): none for this task (emulator only).
Not verified / risks:
- Only the dev-build path is exercised. The `e2e-test` APK path (`APP_ID=net.grow365.app.preview`, `launchApp` without Metro) isn't written or tested, because that APK hasn't been built. Add it when the APK first exists.
- Flows need Metro running (`npx expo start`) and a warm cache; a cold first bundle takes about 3 min (timeout is 4 min).
- `/// <reference types="node" />` in the e2e test relies on `@types/node` arriving with Jest; it also makes Node types visible to typechecking project-wide (as before for `process`).
- `artifacts/maestro/` collects a run folder per run (gitignored); clear it by hand if it grows.
- Task 0.3 still open: Android device check steps 1–2 unconfirmed; iOS blocked until the Apple account (around 2026-12-05).
Next: 0.5 App identity, theme and fonts.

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
Update 2026-11-21: Apple Developer account expected in about 2 weeks (around **2026-12-05**). The human committed the 0.3 work (`d9e5bcd`, `30ea062`) and added a remote `origin`. Android device check steps 1–2 not yet confirmed. Started 0.4 at the human's request.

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
