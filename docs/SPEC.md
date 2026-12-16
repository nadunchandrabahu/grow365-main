# Grow365 product and technical spec

This is the source of truth for behaviour. If code and this file disagree, ask which one is right, then update the other.

Contents: 1 Principles · 2 Screens · 3 Rules R1–R12 · 4 Data model · 5 RLS matrix · 6 RPCs and Edge Functions · 7 Reader · 8 Brand, themes, icons · 9 npm scripts · 10 Test matrices · 11 Seed data · 12 Open questions

---

## 1. Principles
- The server decides who can see what. The client only displays what Postgres returns.
- Every rule below has tests (section 10). A rule without a test isn't done.
- Keep personal data to the minimum: display name, email, avatar, timezone, and what the user writes.
- The app must be worth installing on its own (streaks, journal, groups, reminders). The reader is one screen among many.

## 2. Screens and navigation
Auth stack (signed out): Welcome (logo, "Following Jesus Every Day") → Sign up → Verify email (6-digit code) · Sign in · Forgot password (email → code → new password).
- Task 6.1: Welcome and Sign in also offer **Continue with Apple** (Apple's own button on iPhones; on Android a button drawn to Apple's rules), **Continue with Google** and **Continue with Facebook**, in that order. Google, and Apple on iPhones, use their native sheets and an ID token (`signInWithIdToken`, with a nonce); Facebook, and Apple on Android, open the provider's page in a browser sheet (after checking the backend's public auth settings, so a switched-off provider says "isn't available right now") and returns to `<scheme>://auth/callback` with a one-time PKCE code (no Facebook SDK in the app). An existing account with the same verified email is the same account.
- A new Google, Apple or Facebook account first sees **Finish sign-up** (signed in, before anything else): confirm the name (the provider's, or the name Apple shares at first sign-in) and accept the Terms. It can also sign out or delete the account from there. Accounts without a password have no Change password in Profile.

Tabs (signed in):
1. **Home**: greeting, streak chip, three-page pager (Yesterday / Today / Tomorrow) opening on Today. Each page: day label and date, study name on top, one large cover image. Tap → Reader.
   - Redesigned 2026-12-01 (human's request): the days are cards in a horizontal row, opening on Today, with about a sixth of the previous and next cards showing at the sides; each swipe snaps one card. A card is the cover photo with the day chip (Today in orange), title and scripture over a dark fade at its foot, then the date and the first three lines of the study's summary (the Form's optional field). When the summary is cut short, More opens all of it in a sheet with Open study. The header puts the greeting on a small line above the name, and the name stays on one line (it shrinks a little, then ends in "…"); screen readers hear "Good morning, <name>".
2. **Journal**: segments "Entries" and "My Studies". Entries: newest first, new-entry button, editor with optional study link. My Studies: studies the user has saved, journaled about or asked about (R2). Since 6.1j people see "Save" / "Saved", never "bookmark" (the human's request, 2026-12-14); the data keeps its `bookmarks` name.
3. **Groups**: segments "My groups" and "Discover", create-group button. Group home: today's study card, "N of M read today", discussion feed, composer. Group info: members, mute, leave, report; owner tools.
   - Built in 4.2: My groups lists the caller's memberships (newest first; "You started this group" on owned ones). Discover lists every group, largest first, 30 at a time, with a search on name and description (case-insensitive, matched anywhere, the user's `%`, `_` and `\` taken literally), a lock on password groups and "Joined" on the caller's. Changed 2026-12-04 (the human's request): Discover lists only groups the caller isn't in (the server leaves out the caller's memberships, so paging stays right); with nothing left it says "No new groups to join", and a search that finds nothing points to My groups. A group's screen shows name, members, lock and description, with **Join** (open groups), **Join with password** (a native form sheet that says plainly when the password is wrong or when five wrong tries have blocked joining for 15 minutes), or "This group is full" at 200. **Report group** (a form sheet with a reason, `report_content`) is on every group the caller doesn't own. New group: name, optional description with a counter, and "Ask for a password to join" with the password typed twice; it opens the new group.
   - Built in 4.3: a member opening a group sees its group home. Today's study card (the caller's local today, from `group_today`) shows "N of M members read today" with the readers' avatars and opens the reader. Below it is the discussion, in three tabs (added 2026-12-02 at the human's request): **Discussion** (messages), **Questions** and **Prayer** (prayer requests). Each tab lists its own top-level posts newest first, 30 at a time, with their replies under them (one level, oldest first), the linked study's title when the caller knows it (their week or My Studies), and "Former member" for people who have left. It updates live through Realtime `postgres_changes` on `group_posts` filtered by group. Deleted and hidden posts can't be announced that way (they no longer pass RLS), so the feed also refetches on pull to refresh and whenever the screen comes back into focus, and a post deleted on this phone leaves at once.
     - The composer (a pushed screen) writes a post of the open tab's kind (a message or a question with an optional study link, or a prayer request, which has no study link), a reply (quoting its post), or an edit of the caller's own post (the words only, offered for 15 minutes).
     - Each post's More sheet offers Report post and Block {author}, and Delete for the author and the group's owner and admins. Moderators delete through the 4.4 queue.
     - A post deleted by the group's owner or an admin (6.1b) keeps its place, author and time, with "This message was deleted by an admin." instead of its words and no actions; its replies stay under it.
     - An author's avatar opens their profile sheet: Report, Block or Unblock. For the owner it adds Make admin (or Remove as admin), Make owner and Remove from group. For an admin it adds Remove from group, on regular members only (6.1b).
     - Group info (header button) lists the members (the owner, then admins, then members, with Owner and Admin badges), with Leave group and Report group. The owner can't leave while others remain, and the last member leaving deletes the group. The owner and admins get Edit name and description and the password sheet (set, change or remove). Only the owner gets Delete group. Members see the password button turned off, with "Only the owner and admins can change the password." (6.1b)
     - Built in 5.3: Group info's Notifications section has a Mute notifications switch (the caller's own `group_members.muted`). Muting changes nothing in the group; it only stops pushes (5.4).
4. **Profile**: avatar, name, email, member since, current and longest streak. Rows: Edit profile, Change password, Appearance, Notifications, Privacy Policy, Terms, Help and contact, Delete account, Sign out, app version.
   - Built in 5.1: the header shows the photo (or the initial) in an orange ring, the name, the email, the two streaks, "Member since <month year>" and the account's timezone (R1); pull to refresh; its own error and offline states with Try again. Edit profile saves the photo as soon as it's chosen (Change photo, Remove photo with a confirmation) and the name with Save name. Home's profile button shows the photo too, and Home greets with the saved name. The moderator's Moderation row (4.4) sits with the account rows.
   - Built in 5.2: Appearance is its own screen (a row on Profile showing the current theme), with the options as a radio list (six since 2026-12-04), each drawn as a small preview in that theme's own colours.
   - Built in 5.3: Notifications is its own screen (its Profile row shows "Reminder 7:00 am" or "Reminder off"). It has two groups:
     - Daily reminder: a switch, then the time (Android: the system clock dialog; iOS: the system compact time button).
     - Groups: New messages and New questions switches, with a note that one group is muted from its Group info.
     - Each change saves at once and goes back, with the reason, if the save fails.
     - If notifications are off for the app in the phone's settings, a notice explains and offers Open phone settings.

Stacks: Reader (from Home, My Studies, group study cards), Group home and Group info, Moderation queue (moderators only).

## 3. Rules

**R1. Study window.** For a signed-in user U with IANA timezone TZ, `local_today = (now() at time zone TZ)::date`. U can open published studies dated `local_today − 1`, `local_today` and `local_today + 1`. The app sends the device timezone (expo-localization) on launch; the server accepts a change at most once per 24 hours and falls back to `UTC` for invalid values. Known limitation: changing timezone can shift the window by up to a day. That's accepted.

**R1a. Studies repeat every year** (6.1m, the human's request, 2026-12-15: "it's the same bible studies yearly!"). The Form still sends a study for a date. The study for a day D is the published daily study dated D, else the most recent earlier year's published daily study with D's day and month (`private.study_on`); never one dated after D. So the 365 studies come back every year, and a study sent for a later year replaces the earlier one from that year on. 29 February shows only a 29 February study (the human added one through the Form on 2026-12-15, dated 29/02/2028), so it comes in leap years only. R1's "dated" means the day a study is for this time: a study is open while it's the study for `local_today − 1`, `local_today` or `local_today + 1`. Home, the reader, My Studies, the journal and "I did it" show the date the study is (or was) for, not the year it was first sent. A read counts for the day the study was for (`study_views.read_on`), so reading it again a year later is a new read for R4 and R5; reads from before 6.1m count for the study's own date.

**R2. Access through interactions.** Interactions are: a bookmark, a journal entry linked to the study, or a group message or question authored by U and linked to the study. A study outside U's window is accessible only if U has an interaction with it **and** (`app_config.paywall_enabled` is false **or** U has an active `library` entitlement). Interactions can only be created for a study U can access at that moment. Removing the last interaction removes access to an out-of-window study.
Note for the ministry: the Adobe Express pages are public web pages. The app never shows a study's URL outside its access rules, but anyone who already has a link (for example from the email list) can open it in a browser. The paywall protects access inside the app, not the pages themselves.

**R3. Views.** The reader counts foreground seconds after the page finishes loading, pausing when the app goes to the background or the screen closes. It reports every 15 seconds and on exit through `record_study_view(study_id, seconds)`. The server rejects studies U can't access, caps each report at 60 seconds and the total at 7,200, and marks the view completed once the total reaches `app_config.min_view_seconds` (default 20). Completion is permanent.

**R4. Streak.** The current streak is the number of consecutive days that have a study (R1a), counting back from `local_today` if today's study is completed, or from `local_today − 1` if it isn't yet, where each day's study has a completed view by U for that day (`read_on`, R1a; last year's read of the same study doesn't count). When the view happened doesn't matter, so reading yesterday's study this morning still counts for yesterday. Dates with no published study are skipped and don't break the streak. Viewing tomorrow's study early counts once tomorrow arrives. The longest streak is also reported.

**R5. Groups.**
- Any signed-in user can own up to 5 groups (6.1z, the human's request, 2026-12-16; it was 10). Groups they own count however they came to own them (started, or made owner); Lou's updates has no owner and never counts. Someone made owner of more keeps them all but can't start another. New group shows how many they own of 5 and how many they can start after this one, and says when this one is the last; at 5 or more it shows, instead of the form, how to make room (delete a group, or make another member its owner) and the groups they own. Name 3–50 characters; description up to 500; optional password of at least 6 characters, stored only as a bcrypt hash in `group_secrets`.
- Every group the caller isn't in appears in Discover with name, description, member count and a lock icon if it has a password (their own groups are in My groups; since 2026-12-04).
- Joining: open groups in one tap; locked groups need the password. Five failed attempts by one user on one group within 15 minutes block further attempts for 15 minutes. Groups hold up to 200 members.
- Owner: edit name and description, set, change or remove the password (existing members stay), change the picture (6.1c), remove members, delete any post, delete the group. Members can leave. The owner must transfer ownership before leaving unless they are the last member, in which case leaving deletes the group.
- Admins (6.1b, the human's request, 2026-12-02): the owner makes members admins, and takes it back. Admins can edit the name and description, set, change or remove the password, change the picture (6.1c), remove regular members (not admins or the owner), and delete any post. Only the owner deletes the group, transfers ownership (the old owner becomes an admin), and manages admins. Admins leave like members.
- Picture (6.1c, the human's request, 2026-12-02): a group may have one picture, shown as the cover on its screens (16:9) and as a rounded-square thumbnail in My groups, Discover and the moderation queue. Without one, the group's first letter shows. The owner and admins add, change or remove it from Group info with the system photo picker (16:9 crop). The app takes the centre 16:9 again, decodes at most 2048 px, resizes to 1280 × 720 and saves JPEG at quality 0.85, stepping down to 0.4 until it fits 1 MB (as for avatars, R8). Each picture gets a new path `{group_id}/{uuid}.jpg` in the public `group-images` bucket, and the old file is removed (best effort). Before the owner deletes the group, or leaves it as the last member, the app clears the picture so its file goes too. Like avatars, no camera or storage permission is used.
- Invites (6.1d, the human's request, 2026-12-02): the owner and admins open "Invite people" in Group info, a QR code and a "Share invite link" button (the phone's share sheet), both carrying the app-only link `<scheme>://invite/<group id>`. Groups → Scan QR code reads it with the camera (permission asked there; refused → an explanation and Settings). An invite only opens the group's page: Join, and the password on locked groups, still apply. A link opened while signed out opens the group after sign-in, in the same app session. Anything else scanned, and malformed links, do nothing.
- "Today in this group": members who have completed the study for their own local today, shown as a count and avatars.

**R6. Discussion and moderation.**
- Members post messages, questions or prayer requests (1–2,000 characters). Messages and questions may link a study the poster can access; prayer requests can't, and are never replies. Replies go one level deep and are messages, whatever their parent is.
- "I prayed" (2026-12-02): on each prayer request a member can mark that they prayed, and take it back. Everyone in the group sees how many prayed and whether they did themselves, never who. Marks are kept only on the server (`prayer_marks`), read and written through `prayer_counts` and `set_prayed`, and go with the post or the account. Authors can edit for 15 minutes and delete at any time; the owner, admins and moderators can delete any post.
- Deleted by an admin (6.1b, the human's rule): when the owner, an admin or a moderator deletes someone else's post, "This message was deleted by an admin." stays in its place and its replies stay under it. The original text and study link move to `group_post_removals` (server only), so a report on it can still be reviewed. A removed post can't be edited, replied to, reported or marked "I prayed", and no longer counts as the author's interaction with the study (R2). When authors delete their own post, it disappears for everyone with its replies.
- A trigger rejects posts that contain a term from `blocked_terms` (case-insensitive, whole words) with the error `BLOCKED_CONTENT`.
- Report is available on every post, member and group, with a reason. Block hides everything the blocked user writes from the blocker and stops notifications from them.
- Moderators (`profiles.is_moderator`, ministry staff) are notified of new reports, can hide posts and resolve reports. Target response time: 24 hours.
  - Built in 4.4: each new open report emails every moderator (one email each, through Brevo; DECISIONS D16). The email says only what kind of thing was reported and when, and to open Profile → Moderation. Moderators see a **Moderation** row on Profile with the open count; the queue lists open reports oldest first (the post's words, or the person's or group's name, the reason, when) with **Hide post** (post reports, confirmed), **Mark handled** and **Dismiss**. Since 6.1c a group report shows the group's picture, if it has one, with **Remove picture** (confirmed): the picture is cleared for everyone and the report is actioned.
  - Moderator list: waiting for the ministry (§12 Q7). Until then, cloud dev has the developer's account as its only moderator, for testing; the local seed has `mod@test.local`. Addresses aren't written in the docs.
- Terms of Use, accepted at sign-up, state zero tolerance for objectionable content and abusive users.

**R7. Journal.** Entries are private to their author; there's no sharing in this version. Up to 10,000 characters, optional link to an accessible study, editable and deletable at any time. The privacy policy explains that entries are encrypted at rest by the hosting provider and shown only to the author in the app; staff with database access could technically read them. End-to-end encryption is a possible later improvement.
- "I did it"s in the journal (6.1o, the human's request, 2026-12-15): every "I did it" the person saves (R13), shared with groups or not, is listed in Journal → Entries with their notes, newest first, in its own style, and chips filter All / Notes / I did it. Its page shows the day, the study, the words and the groups it's showing in (copies not deleted, hidden or removed, in groups the person is still in), or "Just for you". It isn't edited there; Delete there is the R13 delete (off the count and out of every group). Still private: only the person sees their journal; the groups see only what was shared with them.

**R8. Profiles and avatars.** Display name 1–40 characters. Avatar: square JPEG, 512 px, at most 1 MB, picked with the system photo picker. Avatars are publicly readable by URL (unguessable path); only the owner can write to their folder. Email is visible only to its owner. Other users see names and avatars only through group RPCs. Built in 5.1: the app picks with the system photo picker (square crop on Android and iOS), takes the centre square again, decodes at most 2048 px, resizes to 512 × 512 and saves JPEG at quality 0.85, stepping down to 0.4 until it fits 1 MB. Each upload gets a new path `{user_id}/{uuid}.jpg` (never overwritten, so caches never show an old photo); after `profiles.avatar_path` points at it, the previous file is removed (best effort; leftovers go with the account, R10). No camera, microphone or storage permission is used.

**R9. Notifications.**
- Daily reminder: a local notification at the user's chosen time (default 07:00), turned on when the user grants permission. Permission is asked in context (turning the reminder on, or after the first completed study), never at first launch.
  - Built in 5.3: one repeating notification scheduled on the phone (title "Today's study is ready"), at the time on the phone's clock.
  - The account's settings (`notification_prefs`) are what other phones read: after sign-in, a phone schedules the reminder if it's on and that phone allows notifications.
  - It's removed on sign-out, and again whenever it's turned off or the phone stops allowing notifications.
  - After the first finished study, Home shows a one-time card, "Read every day?", with Turn on reminder and Not now; it isn't shown again.
  - Android delivery is best-effort: without the exact-alarm permission (not requested), Android may deliver it up to about an hour late; iOS delivers on time.
  - Android channels: Daily reminder, Group messages, Group questions, Group prayer requests (2026-12-02).
- Group pushes, built in 5.4 (plan approved 2026-12-01):
  - A third in-context ask: the first time someone is in a group (just joined or started it), the group home shows a one-time card, "Hear about new posts?". It only appears while the phone hasn't been asked yet.
  - After sign-in, a real phone saves its Expo push token to the account (`register_push_token`), but only once notifications are allowed; the app never asks just for this. Sign-out removes the token first.
  - A new visible post makes the database call `notify-group-post`. The function sends to each phone of every member except:
    - the author;
    - members who muted the group;
    - members whose toggle for that kind is off;
    - members who blocked the author.
  - Android channel: Group messages, Group questions or Group prayer requests (a reply uses Group messages). The push's data names the tab of its thread (`tab`), and tapping it opens the group on that tab. Tokens Expo reports as `DeviceNotRegistered` are removed (at send time, and from receipts every 30 minutes).
  - Open question 5 answered (2026-12-01): the text shows on the lock screen. People can hide notification content in their phone's settings.
  - Replies notify the group like any post of their kind (a reply is a message or a question). That's the built default; the ministry can ask to limit it, for example to the post's author.
  - Token ownership: a token moves to whichever signed-in account registers it (a phone that changes hands). Tokens can't be read by other users, so taking over someone's pushes would need their token from their phone.
- Group activity: push for new messages and new questions in the user's groups, each with its own toggle (default on), plus per-group mute. Never sent to the author, to users who blocked the author, or for hidden posts. Text: the group name as the title and "{author name}: {first 80 characters}" as the body (see open question 5).
- Tapping opens the group (or today's study for the reminder).

**R10. Account deletion.** In the app: Profile → Delete account → explanation of what is deleted and how long it takes → type DELETE → Edge Function `delete-account`. It deletes the profile, journal entries, bookmarks, views, notification settings, push tokens, blocks, reports filed, group memberships, the user's group posts and replies, and avatar files. For groups the user owns, ownership passes to the longest-standing admin, then the longest-standing member (6.1b); groups with no other members are deleted, and `delete-account` first removes their pictures from Storage (6.1c; pictures of groups that live on stay with the group). If the user signed in with Apple, their Apple tokens are revoked. Finally the auth user is deleted. Active store subscriptions (Phase 7) can't be cancelled by the app, so the screen first tells the user to cancel them in their store account. Google Play also needs a web page where users can request deletion without the app (Phase 6.4).

  **Closing first (6.1aa, decided with the human and the ministry 2026-12-16).** Delete account offers two choices. *Close my account* (the default) closes the account now and deletes it, as above, after 30 days; *Delete everything now* deletes it straight away and still asks for DELETE (Apple accepts a delayed deletion only alongside an immediate one). Closing (`close_account`, through `delete-account` with `{ mode: 'close' }`):
  - Groups the person owns that have someone else in them pass on now, as on deletion. Groups with nobody else stay theirs, with no members, so they don't show anywhere (`member_count > 0` to read a group; `join_group` says `NOT_FOUND`).
  - Their memberships (with read marks and Lou's updates poster rights) are set aside in `private.set_aside_memberships` and removed from the groups; push tokens are removed; every session is signed out.
  - Their posts, replies and "I prayed" marks are hidden from everyone, and so are other people's replies under their posts (the human, 2026-12-16). Their prayer requests don't count. Nothing is deleted yet.
  - `profiles.closed_at` and `delete_after` (= closed + 30 days) are set. Brevo emails the date (in their time zone).
  - Signing in again shows only the account-closed screen: *Restore my account*, *Keep it closed* (signs out), or *Delete everything now*. Every RPC answers `ACCOUNT_CLOSED` until then; their own rows stay readable.
  - Restoring (`restore_account`, until `delete_after`) puts the memberships back as they were (joined time, read marks, poster rights) in the groups that still exist, as owner where the group stayed theirs and otherwise as a member, and they rejoin Lou's updates. Posts show again.
  - A daily job (pg_cron `purge-closed-accounts` at 03:41 UTC → Edge Function `purge-closed-accounts`) deletes accounts whose `delete_after` has passed, exactly as above, and emails a confirmation; 7 days before, it emails a reminder once (`deletion_reminded_at`).

**R11. Content ingestion.**
- Form fields: Study date (date, required) · Study name (required, at most 120 characters) · Adobe Express link (required) · Cover image (optional file upload; JPEG about 1200×1500 px, under 1 MB recommended, 5 MB maximum (raised from 3 MB on 2026-11-29)) · Scripture reference (optional) · Short summary (optional, at most 300 characters).
- The response Sheet is the source of truth. Extra columns: `Status` (Published or Unpublished, default Published), `Sync status`, `Synced at`, `Error`.
- Apps Script sends each row to `ingest-study` with headers `X-Grow365-Timestamp` and `X-Grow365-Signature` = hex HMAC-SHA256 of `timestamp + "." + body`, keyed with the shared secret in Script Properties. The function rejects bad signatures and timestamps more than 5 minutes old.
- Validation: HTTPS only; host `express.adobe.com`, `new.express.adobe.com` or the legacy `spark.adobe.com`; path `/page/<id>` or `/webpage/<id>`; query string and fragment removed; date unique (re-submitting a date updates that study, and the change is logged).
- Cover image: if the row has an uploaded file, the function returns a signed Storage upload URL, Apps Script uploads the Drive file to it, then calls the function again to finalise. Without a file, the function reads the page's `og:image` (it may appear as `property=` or `name=`) and stores a copy. Covers live in the public `study-covers` bucket, each under its own name (see `ingest-study` in §6), so a replaced cover has a new address.
- Errors are written back to the row's `Error` column in plain language. To move a study to another date, mark the old row Unpublished and submit a new one.

**R12. Themes.** Options: System (follows the phone's light/dark setting), Light, Cream, Dark, Olive, Retro (the last two added 2026-12-04 at the human's request: Olive is a light sage theme with olive buttons, Retro a warm dark espresso theme with mustard headings and teal buttons). All share the brand orange accent. An app that meets a theme it doesn't know in `profiles.theme` reads it as System. The study pages keep their own Adobe Express styling. Built in 5.2: a choice applies at once, is kept on the phone (AsyncStorage, read before the splash screen hides so the app never flashes the wrong theme) and saved to `profiles.theme`. After sign-in, the account's theme replaces the phone's, unless the phone holds a choice that never reached the server (made offline), which is sent instead. Signed-out screens use the phone's choice.

**R13. "I did it"** (6.1f, the human's request and decisions, 2026-12-13). From a study's Practice section a person says how they put it into practice, and shares it.
- Name on screen (the human's request, 2026-12-15): everything people see or hear says **"Did it"** (buttons, the journal chip, switches, dialogs, messages, screen-reader names, the Android notification category "Group “Did it”"). "I did it" stays the feature's name in these docs and in code comments.
- The "I did it" mark is a thunder bolt (6.1h; it replaced 6.1f's head, heart and hands). The reader's bar has an "I did it" button. It wakes once the study's Practice section has been on screen for 20 seconds in all, added up across scrolls and visits while the app is in front; the phone remembers which studies have had their 20 seconds (this phone only; the human's decisions, 2026-12-14). The time belongs to the study on the day it's for this time (R1a), not to the study for good: within its three days on Home the time adds up and stays, but when the study comes round again next year its "I did it" starts locked with no time on it (2026-12-16, the human: "next year when these cards come around they are locked and have to be started over"). Time saved before that, under the study alone, was dropped. An injected read-only script reports `{type:'section', practice}` (§7); the sections are the template's `<h2>` headings (PRAY, Read, Process, Peek, Practice, Ponder). A study without a Practice heading keeps it asleep. This gate is in the app only: the server can't see the screen.
- The sheet asks "How did you put this into practice?" (**optional**, the human's request, 2026-12-15: the box says "Optional: a few words on how it went" until it's tapped, and screen readers hear "(optional)"; up to 1,000 characters; blocked terms refused, R6; a share with no words is kept with an empty note, shows the study in its place in the journal, no quote in groups, and its push says just "<name> did it") and offers the person's groups, none chosen (6.1o; 6.1f started with all chosen); a tap chooses one. Every "I did it" is saved to the person's journal (R7). **One a day** (6.1h): a person shares at most one "I did it" per local day (their profile's time zone, as R1), on any study they can open (R1/R2); a second that day is `I_DID_IT_TODAY`. Deleting that day's share frees the day. Shares made before 6.1h stay counted, several on one day included. With no group chosen the share still counts and the note stays private.
- Each chosen group gets a `practice` post in Discussion, linked to the study, with replies, Report, Block, the 15-minute edit and Delete like any post. An edit changes the note in every group. The author's Delete removes the whole share from every group and from the count. An owner, admin or moderator removing it in one group leaves the R6 placeholder there and doesn't change the count.
- Every share adds one to the person's count (`practice_count`), shown beside the streak on Home and in the Profile header. On Home it's an outlined pill (the mark and the number) left of the streak, shown from the first share and hidden at 0, while loading or on an error, like the streak a nicety; Profile shows it as a third number with the streak ("Put into practice", "3 times", a dash when it can't load). When the count goes up, the Home chip bursts: sparks fly out of the bolt and fade (about 500 ms, one success haptic; a colour flash only with Reduce Motion). A tap on the Home count or the streak chip shows what it means under the pair for 3 s, one at a time, in the words a screen reader hears ("You’ve put 3 studies into practice."; "5-day streak. You’ve read today’s study." / "… Read today’s study to keep it going." / "No streak yet. Read today’s study to start one."; the human's request, 2026-12-15).
- Home cards (6.1h): each card with a study (Yesterday, Today, Tomorrow and each open special; not the empty card) has an "I did it" button with the bolt, left of Read more. It's dimmed until that study has had its 20 seconds in Practice on this phone (a tap says how), then it opens the same sheet. Locked (6.1n), the button's mark is a padlock; when it unlocks, the padlock bursts into the bolt (below), on Home once the screen is in sight again. Once today's is done (`practice_status().done_today`), every "I did it" button, on the cards and in the reader, shows "Done today" and can't be used.
- In Discussion a share is a card, the one post in a frame: the mark on an orange pill, "<name> put <day>'s study into practice" (today's, yesterday's, tomorrow's, the weekday within the past week, else "the study for 3 December", from the phone's day), the note and the study link. Replies, Report, Block, the 15-minute edit and Delete as any post; the author's Delete asks "Delete your “I did it”?" and says it leaves every group and the count. At most 10 shares per person per hour (`I_DID_IT_LIMIT`), deleted ones included, so deleting and sharing again can't flood pushes.
- A shared "I did it" is a group post linked to the study, so it counts as an R2 interaction like any linked post; a private one (no group) doesn't.
- Pushes: one per share, not per group, to members of the chosen groups, with the R9 exclusions plus two switches, both on by default: `notification_prefs.group_practice` (Profile → Notifications, "“I did it”") and `group_members.notify_practice` (Group info, "“I did it” notifications", under Mute notifications and greyed out while the group is muted). Android channel `group-practice` ("Group “I did it”").

**R14. Special studies** (6.1g, the human's request and decisions, 2026-12-14). Extra studies for Christmas, Easter and other events, apart from the daily ones.
- The Form's "Special" question (No, Christmas, Easter, Other; the human may add answers) arrives as `studies.special_label`: null for "No", a blank answer or a Sheet without the column (a daily study); otherwise the answer, 1–30 characters. "Study date" is the event's date. A date holds one daily study and one special per label (any case), so the Christmas special and the daily study can share 25 December.
- A published special is open to everyone signed in while their local today (R1) is within `app_config.special_window_days` (14; held between 0 and 60) of its date, either side, inclusive. Outside that, R2 applies as for any study. Specials repeat every year like daily studies (R1a; human, 2026-12-15): the window is round each year's day, from the special's own date on, and a special sent for a later year with the same day, month and label (any case) takes over from that year.
- Specials are left out of Home's three days, the streak (R4), a group's today and "read today" (R5), and the daily reminder.
- Home: after Tomorrow, one card per open special, nearest date first, with the label as the badge ("Special" for Other) and "Open until <date>". With none open, one quiet card, "No special study right now", plus "Next: <label>, from <date>" when a later one is already in. Since specials repeat, there is always a next one once any special exists.
- The reader, Library, and "I did it" name a special by its label ("the Christmas special"), not by its day.

**R15. Unread counts** (6.1i, the human's request, 2026-12-14: "a red icon on top right of each group icon/tile showing the number of unread notifications/messages/questions/prayers (just one total number is enough)"; plan approved the same day, with the Groups tab too).
- The server keeps, per member, group and tab (Discussion, Questions, Prayer), when they last looked at it (`group_reads`). A post is unread for them when someone else wrote it after they joined and after that mark, and they can see it in that tab: not deleted, hidden or removed, not by someone they blocked, and (a reply) under a post they can see. A reply counts in its post's tab; "I did it" posts are in Discussion. Edits, "I prayed" marks and their own posts never count. Each tab's count stops at 100.
- A tab is read once its posts have loaded while the group is in front, again each time they refresh (Realtime), and once more when the person leaves the tab or the group. Nothing is marked while a tab can't load. A mark only moves forward. Marks go with the membership (leaving, removal, account deletion); joining again starts from the new joining time.
- Everyone in a group when this shipped started with every tab read.
- My groups: each tile shows its three tabs added up, in red with white numbers over the card's top-right corner ("99+" past 99; "3 unread" to screen readers), grey for a muted group, nothing at zero. The lock on password groups moved to the picture's top left. A group's tabs show their own counts beside their names.
- The Groups tab in the bottom bar shows the total of the groups that aren't muted (the platform's own badge).
- Counts refresh when My groups comes into view, on pull to refresh, live while My groups is on screen (Realtime on new posts in the person's groups), when the app comes back to the front, and when a group push arrives while it's open.

**R16. Lou's updates** (6.1l, the human's request, 2026-12-14: "a single group that by default every user is joined into. name it as "Lou's updates" - and set its description to "Updates by Lucien Fortier". - make this a group where no one can post in except for the users i tell you later on who can … the first group in the "My Groups" section and make it have a border around its outline"; decisions the same day: read only, can't leave but can mute, managed on the server only).
- One group is marked as everyone's (`groups.everyone`). Every account is in it: all accounts when it was made, and each new account at sign-up. No 200-member cap. It has no owner, so nothing about it is managed from the app (name, description, picture, password, invites, admins, removing people, deleting it); changes are made on the server when the human asks.
- Read only: only accounts on its posters list (`group_posters`, server only) may post, and only top-level messages. Nobody replies, asks, shares a prayer request or an "I did it" there (`READ_ONLY_GROUP`, or `INVALID_INPUT` for a poster's reply or other kind). Report and Block stay on every update; moderators can hide them. **The posters** (named by the human, 2026-12-15): the accounts whose confirmed email is `nadun.c.97@gmail.com` or `lou@grow365.net` (`private.everyone_poster_emails`, migration `everyone_posters_and_links`). A trigger on `auth.users` adds a named account when its address is confirmed (an email sign-up's code, or a social sign-in at once) and takes it off if it moves to another address; nobody else is added or removed by it.
- Nobody can leave it (`CANT_LEAVE`); muting works as in any group. Its updates count as unread in Discussion and notify like any group's posts.
- **Links** (the human's request, 2026-12-15): links in posts are tappable in every group (link colour, underlined, shown short such as "example.org/news"; screen readers hear "Link to example.org") and open in the in-app browser. In Lou's updates the first link in an update also shows under its words, and the words drop the link when they end with it:
  - a YouTube link (watch, youtu.be, shorts, live, embed): the video's picture with a play button; a tap plays it right there in YouTube's privacy-enhanced player (in a WebView loaded from `https://<app id>`, which is how YouTube's rules want an app to identify itself; at least 200 high, nothing drawn over it). Under it, the title and "YouTube · channel" and a full-screen button that carries on from the same moment (`/video/<id>?t=<seconds>`, a dark full-screen page with Close). One video plays at a time; leaving the screen stops it. A video YouTube won't play there offers "Watch on YouTube".
  - a Facebook video or reel (2026-12-15, the human's request: "can we make facebook reels/videos/clips also viewable inline?"; facebook.com `/reel/`, `/<page>/videos/`, `watch?v=`, `/share/r/` and `/share/v/` share links, fb.watch): `link-preview` follows the link to the video, asks Facebook's embedded player whether it will play it and what shape it is, and saves the numeric id and shape. The card shows Facebook's poster (or its own brand poster: Facebook's pictures are signed links that expire), a reel standing tall and centred (at most half the screen's height), and one tap plays it right there in Facebook's own player page with sound (the app starts it, as Facebook ignores autoplay). The WebView loads only the player address the app builds from the id; no app data goes in, no messages come out, private browsing; Facebook's own links open outside. Under it, the title and "Facebook · Reel" or "Facebook · Video" and "Watch on Facebook". One video plays at a time; leaving the screen stops it. Only public videos can be embedded: a private or removed one, or one with embedding off, gets an ordinary page card.
  - a Clapper video (2026-12-15, the human's request: "i also want links from the platform ClapperApp … i want these links to play natively through the app as well"; `https://www.clapperapp.com/video/<id>`, with or without sharing extras such as `fbclid`): Clapper has no embedded player, but its video page names the video's file (`og:video`, a plain .mp4 on Clapper's myclapper.com servers) and shape. Clapper's site refuses servers (Cloudflare answers Supabase's with 403) but answers phones, so the **poster's phone** reads Clapper's own page for the video (only `https://www.clapperapp.com/video/<id>`, built from the checked id, while they write) and sends the file, poster, title and size with the link; `link-preview` checks them all and saves the file address and shape. This is the one exception to "nobody's phone fetches the page" (the human's decision, 2026-12-15): readers' phones still never do. Only an https .mp4 on myclapper.com is ever saved or played (checked by the phone, the function, the database and the app). The card is the same as Facebook's: Clapper's poster, the video standing tall and centred, one tap plays it right there with sound in a bare HTML video player with the phone's own controls (pause, seek, full screen). The player is a page the app builds; no app data goes in, no messages come out, private browsing. Under it, the title (Clapper's, without hashtags), "Clapper · Video" and "Watch on Clapper". A Clapper page with no usable file gets an ordinary page card.
  - an Instagram reel or video (2026-12-15, the human's request: "i also want Instagram reels links to videos to also be played inline"; share links `https://www.instagram.com/share/<x>` and `/share/reel/<x>`, and `/reel/`, `/reels/`, `/p/`, `/tv/<code>`, also after an account's name): `link-preview` follows a share link to the post it names, then reads Instagram's embed page for the post (Instagram answers the server), which says whether the post itself is a video (not a photo, nor a carousel), its shape, caption and poster; it saves the post's code and shape. The card is the same as Facebook's: Instagram's poster (a signed link that expires; the card's own poster then), the video standing tall and centred, one tap plays it right there with sound in Instagram's own embed page for the post, built by the app from the code (letters, digits, _ and - only). Scripts added to the page give it the phone's width, let the video alone fill the player (the account's name, likes and comment box are left out: the card already says it's Instagram's) and start it with the phone's own controls; they read nothing and send nothing back; private browsing; anything that would leave the embed opens outside the app. Under it, the title (the caption's first line), "Instagram · Reel" (upright) or "Instagram · Video" and "Watch on Instagram". A photo, a removed or private post gets an ordinary page card.
  - Videos start as they scroll into view (2026-12-15, the human's request: "if the user scrolls to the next post, the previous post that was on the page if there is a video stops playing and the new screen's post if it has a video starts playing"; on Wi-Fi and mobile data; with sound: the human first chose muted with tap for sound, then the same evening "videos autoplay with sound ON"). In Lou's updates' feed, the topmost post in view (70% of it on screen for a quarter second, so well over half the player shows: YouTube's rule) with a YouTube, Facebook, Clapper or Instagram video starts it on its own, with sound, exactly as a tap would (the players' own controls pause and mute it). A video that scrolls out of view stops, and the next one in view starts; one video at a time still holds, and a video someone tapped carries on while it stays in view. A video someone stopped (full screen, "Watch on …", a player error) waits for a tap until it has left the view. With Reduce Motion nothing starts on its own (a tap plays it). Leaving the group stops it; the composer's card never starts on its own.
  - a web page (https only): a card with its picture (1.91 : 1), site, title and a two-line description, from `link_previews`; a tap opens the page in the in-app browser. With no saved preview it stays a link in the words.
  - Previews are read on the server by the `link-preview` function while a poster writes; the composer shows "How the link will look" (a skeleton while reading, or why there's no card). Readers only read the saved preview; nobody's phone fetches the page.
- **"Did its today"** (the human's request, 2026-12-15: "on the top of the group include modern cool, statistic that shows the total did its globally for that day, each time any user completes a Did it this value gets updated"; expanding it was left to Claude): a brand-blue card under the group's name, for everyone.
  - The number: how many people put a study into practice today, everywhere. Each "Did it" counts on its sayer's own date, and the card shows the reader's today (so at 03:00 UTC a reader in UTC+14 already sees tomorrow's count begin). One a day each (R13), so it's people. Deleting one (journal) takes it off.
  - Live: the number moves as soon as anyone's "Did it" lands (Realtime on `practice_day_totals`), with a small "Live" mark while connected. It rolls up, a "+N" rises and fades and the bolt strikes; with Reduce Motion it just changes. Coming back to the app or pulling to refresh asks again.
  - The last seven days as bars, oldest first, today's in orange; "N this week" (the seven days added up). Screen readers hear "N Did its today. … people put a study into practice today" and the days by name.
  - The reader's own part: "You're one of them" once theirs is in today; otherwise "Add yours", which opens today's study (its Practice section unlocks "Did it"). 0 says "Nobody yet today. Be the first."
  - Loading, offline ("Today's count will show when you're back") and error ("We couldn't get today's count", Try again). Only in Lou's updates; numbers only, never names.
- It holds every user, so its members see only the posters and themselves (the `group_members` rows and RPC); `group_today` leaves "who read today" empty there.
- In the app: first in My groups, its tile outlined in the brand blue (2 pt, the theme's link colour), saying "Everyone's in this group" instead of a count; while it's someone's only group, the invite to find or start a group stays under it. Its page is one feed of updates (no today card, tabs, replies or member faces), with "Post an update…" only for its posters and "No updates yet" before the first. Group info has Mute notifications and Report group, and says it can't be left; no members, settings or leaving. It's never offered when sharing "I did it".

## 4. Data model
All tables are in `public` with RLS enabled unless noted. Timestamps are `timestamptz default now()`. `uid` means `uuid references auth.users(id) on delete cascade`.

| Table | Columns | Notes |
|---|---|---|
| `app_config` | `key text pk`, `value jsonb`, `updated_at` | Keys: `paywall_enabled` (false), `min_view_seconds` (20), `reader_mode` ("static" or "page", set after the spike), `support_email`, `special_window_days` (14, 6.1g). Never secrets. |
| `profiles` | `id uid pk`, `display_name`, `avatar_path`, `timezone text default 'UTC'`, `timezone_changed_at`, `theme text default 'system'`, `is_moderator bool default false`, `terms_accepted_at` (null only for a social sign-up that hasn't accepted yet, 6.1), `created_at`, `updated_at`, `closed_at`, `delete_after`, `deletion_reminded_at` (6.1aa: a closed account, when it will be deleted, when the 7-day reminder went) | Created by trigger on `auth.users`. `is_moderator` writable only by the service role; the closing columns only by `close_account`, `restore_account` and the purge job. |
| `apple_auth_tokens` (6.1) | `user_id uid pk`, `refresh_token`, `client_id`, `created_at`, `updated_at` | Sign in with Apple refresh token, for revoking at account deletion. Server only (RLS on, no policies, no client grants). |
| `studies` | `id uuid pk`, `study_date date`, `title`, `express_url`, `cover_path`, `scripture_ref`, `summary`, `special_label text null` (6.1g, R14), `month_day smallint` (generated: month × 100 + day, 6.1m R1a), `is_published bool default true`, `source_row int`, `created_at`, `updated_at` | Written only by `ingest-study` (service role). One daily study per date (unique where `special_label` is null); one special per date and `lower(special_label)` (6.1g). |
| `study_views` | `user_id uid`, `study_id uuid`, `first_viewed_at`, `last_viewed_at`, `total_seconds int`, `completed bool`, `completed_at`, `read_on date` (the day the study was for, 6.1m R1a); pk (`user_id`, `study_id`, `read_on`) | Written only through `record_study_view`. |
| `bookmarks` | `user_id uid`, `study_id uuid`, `created_at`; pk (`user_id`, `study_id`) | Goes with the user or the study (cascade). Created only through `add_bookmark` (task 3.1). |
| `journal_entries` | `id uuid pk`, `user_id uid`, `study_id uuid null`, `body text` (≤ 10,000, not only whitespace), `created_at`, `updated_at` | Index (`user_id`, `created_at desc`). Goes with the user; deleting a study only clears the link (the writing stays). Written only through `create_journal_entry` / `update_journal_entry` (task 3.1). |
| `groups` | `id uuid pk`, `name`, `description`, `owner_id uuid`, `has_password bool`, `member_count int`, `image_path text null` (6.1c: `{id}/{uuid}.jpg` in `group-images`, checked), `created_at`, `updated_at` | `member_count` kept by trigger. Before an auth user is deleted, a trigger hands each group they own to the longest-standing admin, then the longest-standing member, or deletes it if empty (R10; task 4.1, admins first since 6.1b). |
| `group_secrets` | `group_id uuid pk`, `password_hash text` | bcrypt (cost 10). RLS on with no policies and no grants (not even the service role): only the RPC bodies touch it. |
| `group_members` | `group_id`, `user_id`, `role` (`owner`, `admin`, `member`; `admin` since 6.1b), `muted bool default false`, `notify_practice bool default true` (6.1f), `joined_at`; pk (`group_id`, `user_id`) | One owner per group (partial unique index). |
| `group_posts` | `id uuid pk`, `group_id`, `author_id`, `kind` (`message`, `question`, `prayer`, `practice`), `study_id null`, `parent_id null`, `practice_id null` (6.1f; the share of a `practice` post, set null if the share goes), `body`, `created_at`, `edited_at`, `deleted_at`, `hidden_by`, `hidden_at`, `removed_at`, `removed_by` | Realtime enabled. Index (`group_id`, `created_at desc`), and (`group_id`, `kind`, `created_at desc`) on top-level posts for one tab. A prayer request has no study and no parent. Hidden means `hidden_at` is set (`hidden_by` is cleared if the moderator's account goes). Replies go with their parent, except when it's removed. Removed (6.1b) means the owner, an admin or a moderator deleted someone else's post: `removed_at` is set, `body` is empty and `study_id` null, and members still read it as a placeholder. |
| `group_post_removals` | `post_id pk` (cascade), `body`, `study_id null`, `removed_by null`, `removed_at` | The original text and study link of removed posts (6.1b). RLS on, no policies, no client grants. Moderators read the text through `list_open_reports`. Goes with the post, so with the author's account (R10). |
| `group_join_attempts` | `id`, `group_id`, `user_id`, `succeeded bool`, `created_at` | No client access. pg_cron (`purge-group-join-attempts`, daily 03:17 UTC) deletes rows older than 7 days. |
| `reports` | `id`, `reporter_id`, `target_type` (`post`, `user`, `group`), `target_id`, `reason` (1–500), `status` (`open`, `actioned`, `dismissed`), `created_at`, `resolved_by`, `resolved_at` | One open report per reporter and target. |
| `user_blocks` | `blocker_id`, `blocked_id`, `created_at`; pk both | |
| `blocked_terms` | `term text pk` | Lower-case and trimmed. Managed by moderators in the dashboard. No client access. Starts empty. |
| `prayer_marks` | `post_id` (cascade), `user_id` (cascade), `created_at`; pk (`post_id`, `user_id`) | "I prayed" on prayer requests (2026-12-02). Server only: counts through `prayer_counts`, never who. |
| `practice_reports` | `id uuid pk`, `user_id` (cascade), `study_id null` (set null), `note` (empty, or 1–1,000 with words, 2026-12-15; blocked terms refused), `created_at`, `practiced_on date` (2026-12-15: the sayer's own day, set by a trigger) | "I did it" shares (6.1f, R13). Server only: RLS on, no policies, no client grants; written by `record_practice`, counted by `practice_count`, removed by `delete_practice`. Goes with the account (R10). |
| `group_reads` | `group_id`, `user_id`, `tab` (`discussion`, `questions`, `prayer`), `read_at`; pk (`group_id`, `user_id`, `tab`); fk (`group_id`, `user_id`) → `group_members` (cascade) | When each member last looked at each tab (6.1i, R15). Server only: RLS on, no policies, no client grants; written by `mark_group_read`, read by `group_unread_counts` and `group_read_marks` (6.1y). |
| `group_posters` | `group_id`, `user_id`, `added_at`; pk (`group_id`, `user_id`); fk (`group_id`, `user_id`) → `group_members` (cascade); only for the everyone's group (trigger) | Who may post in Lou's updates (6.1l, R16). Kept by a trigger on `auth.users` from `private.everyone_poster_emails` (2026-12-15), or added by migration; a client reads only its own row (to show the write prompt). |
| `practice_day_totals` (2026-12-15) | `day date pk`, `total integer ≥ 0`, `updated_at` | How many "Did it"s were said on each day, each on its sayer's own date (R16's "Did its today"). Kept by a trigger on `practice_reports` (insert +1, delete −1, never below 0). Numbers only; every signed-in account reads it, nobody writes it; in the `supabase_realtime` publication. |
| `link_previews` (2026-12-15) | `url text pk` (https, as written in the post), `kind` (`page`, `video`), `title` (≤ 300), `description` (≤ 600; a video's channel), `image_url` (https), `site_name` (≤ 100), `fetched_at`; for a Facebook video (2026-12-15) `facebook_video_id` (digits), for a Clapper video (2026-12-15) `clapper_video_url` (an https .mp4 on myclapper.com, ≤ 2048), for an Instagram video (2026-12-15) `instagram_code` (the post's code, `[A-Za-z0-9_-]{5,40}`), and `video_aspect` (width / height, 0.25–4): a video that plays in the app has exactly one of the three with its shape; anything else has none of them | What a linked page says about itself, for Lou's updates' cards (R16). Written only by `link-preview` (service role); every signed-in account reads it (public pages, nothing about any user). |
| `groups.everyone` (6.1l) | `boolean default false`, at most one true (unique partial index); `owner_id` may be null only there; `member_count` capped at 200 except there | Lou's updates, R16. A trigger on `group_posts` refuses every write there except a poster's top-level message. |
| `notification_prefs` | `user_id pk`, `daily_reminder_enabled bool`, `daily_reminder_time time default '07:00'`, `group_messages bool default true`, `group_questions bool default true`, `group_prayer bool default true` (2026-12-02), `group_practice bool default true` (6.1f), `updated_at` | |
| `push_tokens` | `id`, `user_id`, `expo_token text unique`, `platform`, `created_at`, `last_seen_at` | |
| `entitlements` (Phase 7) | `user_id`, `entitlement`, `status`, `expires_at`, `store`, `last_event_id`, `updated_at`; pk (`user_id`, `entitlement`) | Written only by `revenuecat-webhook`. |

Storage buckets: `study-covers` (public read, service-role writes), `avatars` (public read; insert, update and delete only under `{auth.uid()}/`; JPEG, PNG or WebP; at most 1 MB) and `group-images` (6.1c; public read; the group's owner and admins insert directly into `{group_id}/`, and they and moderators see and delete its files; no updates; JPEG only; at most 1 MB).

Server-side time logic lives in `private` functions that take `p_user` and `p_now`, for example `private.can_access_study(p_user uuid, p_study uuid, p_now timestamptz)`. They are SECURITY DEFINER with `set search_path = ''` and are not exposed by the API. Public RPCs are SECURITY INVOKER wrappers that call them with `auth.uid()` and `now()`. Tests call the private functions with fixed instants.

Private schema access (decided 2026-11-29, task 2.1): signed-in users have USAGE on `private` and EXECUTE only on an allowlist of RPC bodies (2.1: `home_studies`, `record_study_view`; 2.5: `get_study`; 2.6: `get_my_streak`; 3.1: `add_bookmark`, `create_journal_entry`, `update_journal_entry`; 3.2: `list_journal_entries`; 3.3: `my_library`; 6.1o: `journal_feed`; 4.1: the group, post and moderation RPCs in §6; 6.1aa: `close_account`, `restore_account`). Policy helpers are executable too: `private.is_group_member(p_group)` and `private.is_moderator()` (4.1), and `private.manages_group_folder(p_folder)` (6.1c, for the `group-images` bucket: is the caller the owner or an admin of the group a folder is named after; false for anything that isn't a group id), plus `private.post_shown(p_author, p_parent)` (6.1aa: false for a closed author's posts and for replies under them). They take no user and answer only about `auth.uid()`; RLS on `group_members` can't query itself without recursing. Each allowlisted body calls `private.assert_caller(p_user)`, which raises `NOT_ALLOWED` unless `p_user = auth.uid()` (the server, with no JWT, may pass any user). Helpers such as `can_access_study` stay executable only by the server. Client roles have no table access in `private`, and anon has nothing. `security.test.sql` checks the allowlist; adding an RPC means extending it there.

## 5. RLS matrix
"Own" means `user_id = auth.uid()` (or `id` for profiles). Anon gets nothing anywhere except `health()`.

Default privileges (migration `foundation`, task 0.6): new tables, sequences and functions in `public` grant nothing to `anon`; `authenticated` never gets TRUNCATE, REFERENCES or TRIGGER; new functions are not executable by PUBLIC. Each migration grants what its objects need explicitly. `supabase/tests/security.test.sql` checks all of this across every object, so a new table without RLS or a stray grant fails `npm run test:db`.

| Table | Select | Insert | Update | Delete |
|---|---|---|---|---|
| `app_config` | authenticated | – | – | – |
| `profiles` | own | trigger only | own (not `is_moderator`) | via `delete-account` |
| `studies` | – (RPC only: `home_studies`, `get_study`, `my_library`; decided 2026-11-29) | – | – | – |
| `study_views` | own | via RPC | via RPC | – |
| `bookmarks` | own | via RPC `add_bookmark` (study accessible) | – | own |
| `journal_entries` | own | via RPC `create_journal_entry` (linked study accessible) | via RPC `update_journal_entry` (access checked only when the link moves to another study: R7 keeps entries editable) | own |
| `groups` | authenticated | via RPC | via RPC (owner or admin, 6.1b; `image_path` through `set_group_image`, 6.1c) | via RPC (owner) |
| `group_secrets` | – | – | – | – |
| `group_members` | members of the same group (in Lou's updates only the posters' rows and their own, 6.1l, through `private.sees_member`) | via RPC (and at sign-up for Lou's updates) | own `muted` only | via RPC (Lou's updates: never by the member, `CANT_LEAVE`) |
| `group_posters` | own row | – (migration only) | – | with the membership |
| `link_previews` | every signed-in account | – (service role) | – (service role) | – (service role) |
| `practice_day_totals` | every signed-in account (numbers only) | – (trigger) | – (trigger) | – |
| `group_posts` | members; not deleted or hidden; author not blocked by viewer (Realtime uses this policy). Removed posts are read as placeholders with no text. | via RPC `create_group_post` (member, linked study accessible) | via RPC `edit_group_post` (author, body only, within 15 min) | via RPC (soft delete by the author; a placeholder when the owner, an admin or a moderator deletes someone else's post) |
| `group_post_removals` | – (moderators via `list_open_reports`) | via RPC `delete_group_post` | – | with the post |
| `practice_reports` | – (count via RPC `practice_count`) | via RPC `record_practice` | via a `practice` post's edit | via RPC `delete_practice`, or the author's `delete_group_post` |
| `prayer_marks` | – (counts via RPC `prayer_counts`) | via RPC `set_prayed` (member; a visible top-level prayer request) | – | via RPC `set_prayed` |
| `group_reads` | – (counts via RPC `group_unread_counts`) | via RPC `mark_group_read` (member) | via RPC `mark_group_read` (forward only) | with the membership |
| `group_join_attempts` | – | – | – | – |
| `reports` | own; moderators all | via RPC `report_content` | via RPC (moderators) | – |
| `user_blocks` | own | own | – | own |
| `blocked_terms` | – | – | – | – |
| `notification_prefs` | own | own | own | – |
| Storage `group-images` (6.1c) | the group's owner and admins, and moderators (public URLs for everyone) | the group's owner and admins, directly in `{group_id}/` | – | the group's owner and admins, and moderators |
| `push_tokens` | own | via RPC (`register_push_token`) | – | own |
| `entitlements` | own | – | – | – |

## 6. RPCs and Edge Functions
Errors are raised as exceptions whose message is a code (for example `WRONG_PASSWORD`). The client maps codes to friendly text in one place.

Public RPCs:
- `health() → text`
- `home_studies() → (id, study_date, relative_day -1|0|1, title, cover_path, express_url, scripture_ref, summary)` (`summary` added 2026-12-01 for the home cards; the app treats it as optional, so a backend without it still loads). `cover_path` is a path in the `study-covers` bucket; the app builds the public URL (`storage.from('study-covers').getPublicUrl`), because the database doesn't know the project URL (changed 2026-11-29).
- `home_specials() → (id, study_date, special_label, title, cover_path, scripture_ref, summary, opens_on, closes_on, is_open)` (6.1g, R14): the specials open to the caller today (`is_open`), nearest date first, then the next one to open, if any (`is_open` false), for the empty card. No page link (the reader asks `get_study`).
- `get_study(p_study_id) → (id, study_date, title, cover_path, express_url, scripture_ref, reader_mode, special_label)` (task 2.5; `special_label` 6.1g): the reader's one study, with `app_config.reader_mode` (`page` or `static`) so the app builds the page URL in one call. Error `STUDY_NOT_ACCESSIBLE` (unpublished, outside the window without an interaction, missing or null).
- `record_study_view(p_study_id, p_seconds) → (completed, current_streak)`: errors `STUDY_NOT_ACCESSIBLE` (unpublished, outside the window without an interaction, or missing) and `INVALID_INPUT` (seconds null or below 1). `current_streak` is the caller's R4 streak after the report (added in task 2.6, which drops and recreates both functions because the return type changed).
- Every allowlisted private body raises `NOT_ALLOWED` when a signed-in caller passes someone else's `p_user`.
- `get_my_streak() → (current, longest, today_completed)` (task 2.6): always one row. R4 over every published study dated up to the caller's `local_today`; `longest` is the longest run of consecutive published dates with completed views. The app's Home chip shows `current`, filled once `today_completed`; the reader refetches it after its first completed report.
- `add_bookmark(p_study_id)` (task 3.1): bookmarks a study the caller can access now; bookmarking it again changes nothing. Error `STUDY_NOT_ACCESSIBLE` (outside the window without an interaction, unpublished, missing or null). Removing a bookmark is a plain delete of the caller's own row (RLS).
- `create_journal_entry(p_body, p_study_id default null) → uuid` (task 3.1): errors `INVALID_INPUT` (null, empty or whitespace-only, or over 10,000 characters) and `STUDY_NOT_ACCESSIBLE` (a link to a study the caller can't access now).
- `update_journal_entry(p_entry_id, p_body, p_study_id)` (task 3.1): replaces the text and the link (`null` removes it). Errors `NOT_FOUND` (missing, or someone else's), `INVALID_INPUT`, and `STUDY_NOT_ACCESSIBLE` only when the link moves to a different study the caller can't access. Deleting an entry is a plain delete of the caller's own row (RLS).
- `list_journal_entries(p_entry_id default null, p_before_created_at default null, p_before_id default null, p_limit default 30) → (id, body, study_id, study_title, study_date, created_at, updated_at)` (task 3.2): the caller's own entries, newest first, with the linked study's title and date (users can't read `studies`). Keyset paging on (`created_at`, `id`); `p_limit` is clamped to 1–100; `p_entry_id` returns that one entry, or nothing if it isn't the caller's.
- `journal_feed(p_id default null, p_kind default null, p_before_created_at default null, p_before_id default null, p_limit default 30) → (kind, id, body, study_id, study_title, study_date, special_label, created_at, updated_at, shared_groups)` (6.1o): the caller's notes (`kind` `note`, from `journal_entries`) and "I did it"s (`practice`, from `practice_reports`) newest first by `(created_at, id)`, with an optional kind filter and one item by id. `shared_groups` is a JSON array of `{id, name}` for an "I did it" (groups whose copy isn't deleted, hidden or removed, that the caller is still in; `[]` when none) and null for a note. An unknown kind is `INVALID_INPUT`. The Journal tab reads this; the editor still reads one note through `list_journal_entries`.
- `my_library() → (study_id, study_date, title, cover_path, bookmarked, journal_count, post_count, accessible, special_label)` (task 3.3; `special_label` 6.1g, and `accessible` uses a special's own window, R14): every published study the caller has interacted with (a bookmark, a linked journal entry, or a linked group post that isn't deleted or hidden, counted in `post_count` from 4.1), newest study first. `accessible` is the R1/R2 rule for each row (in the caller's window, or reached through the interaction while the paywall is off or the caller is entitled); the app shows a lock when it's false. Unpublished studies are left out. `cover_path` like `home_studies` (changed from `cover_url`, 2026-11-30). The reader's bookmark toggle reads its state from this list.
- `set_my_timezone(p_tz)`: errors `INVALID_TIMEZONE`, `TIMEZONE_CHANGE_LIMIT`
- Profile rules (task 1.1, raised by triggers on `profiles` and on sign-up): `INVALID_DISPLAY_NAME` (not 1–40 characters after trimming, or contains control characters), `TERMS_NOT_ACCEPTED` (sign-up metadata lacks `terms_accepted: true`). Sign-up metadata: `display_name`, `terms_accepted`, `timezone` (optional; invalid → `UTC`).
  - Task 6.1: a user whose `raw_app_meta_data.provider` (written only by Supabase Auth) is `google`, `apple` or `facebook` gets a profile without the Terms: name from `full_name`, then `name`, cut to 40 characters, or `Friend`; timezone `UTC`; `terms_accepted_at` null. User metadata can't unlock this.
- `accept_terms(p_display_name, p_timezone)` (task 6.1): records the Terms (server time) with the chosen name and timezone (an invalid timezone is ignored). Once accepted it changes nothing. Errors `INVALID_DISPLAY_NAME`, `NOT_FOUND`, `NOT_ALLOWED`.
- `delete-account` (task 1.5), JSON `{ error: { code, message } }`: `METHOD_NOT_ALLOWED` (405, anything but POST), `NOT_AUTHENTICATED` (401, no valid user session), `DELETE_FAILED` (500). Success is `200 { deleted: true }`, also when the account was already gone, so retries are safe. The account comes only from the verified JWT; the body only chooses what happens to it (6.1aa): none or `{ mode: 'now' }` deletes now (then emails a confirmation); `{ mode: 'close' }` closes it (`close_account` as the caller; then emails the date and signs out every session) and answers `200 { closed: true, deleteAfter }`. Further errors: `INVALID_INPUT` (400, any other body), `ACCOUNT_CLOSED` (409, already closed), `CLOSE_FAILED` (500). Emails are best effort and never change the answer.
- `close_account() → timestamptz` (6.1aa, R10; called by `delete-account`, not by the app): closes the caller's account as R10 says and returns `delete_after`. Error `ACCOUNT_CLOSED` (already closed).
- `restore_account() → int` (6.1aa): reopens the caller's closed account and returns how many memberships came back. Errors `NOT_CLOSED` (it isn't closed; the app treats this as done), `TOO_LATE` (`delete_after` has passed), `NOT_FOUND`. The only RPC a closed account may call: `private.assert_caller` raises `ACCOUNT_CLOSED` for a signed-in caller whose account is closed, and `restore_account` checks the caller with `private.assert_same_caller` alone.
- `purge-closed-accounts` (6.1aa), POST, called by pg_cron through `pg_net` once a day (`private.call_purge_closed_accounts`, only when Vault holds `purge_closed_accounts_url` and `purge_closed_accounts_secret`); header `x-grow365-webhook-secret` (function secret `PURGE_CLOSED_ACCOUNTS_SECRET`). Deletes up to 50 closed accounts whose `delete_after` has passed (same steps as `delete-account`; one failure keeps that account for the next day) and emails each a confirmation, then sends up to 50 seven-day reminders. Answer `200 { deleted, failed, confirmed, reminded, remindFailed }`. Errors: `METHOD_NOT_ALLOWED` (405), `BAD_SECRET` (401), `LOOKUP_FAILED` (500). Email secrets: `BREVO_API_KEY`, `ACCOUNT_EMAIL_SENDER` (else `NOTIFY_REPORT_SENDER`); without them it deletes but sends nothing, and leaves reminders for later.
- `apple-token` (task 6.1), POST, user JWT. Body either `{ authorizationCode, clientId }` (iPhone: the app's bundle ID, which must be in `APPLE_CLIENT_IDS`; the code is exchanged with Apple) or `{ refreshToken }` (Android, task 6.1e: Apple's refresh token that Supabase hands the app after the browser sign-in, issued to the Services ID in `APPLE_SERVICES_ID`; used once with Apple to read whose it is). Stores the refresh token and its client ID in `apple_auth_tokens`, only if Apple's ID token names the caller's Apple identity. A body with both kinds is `INVALID_INPUT`; without `APPLE_SERVICES_ID` a refresh token is `APPLE_NOT_CONFIGURED`. Success `200 { saved: true }`. Errors: `METHOD_NOT_ALLOWED` (405), `NOT_AUTHENTICATED` (401), `INVALID_INPUT` (422), `NOT_ALLOWED` (403: client ID not allowed, no Apple identity, or another Apple ID), `APPLE_NOT_CONFIGURED` (503), `APPLE_EXCHANGE_FAILED` (502), `SAVE_FAILED` (500). The app calls it best effort right after an Apple sign-in.
- `delete-account` also revokes the account's Apple token with Apple (task 6.1) after the avatars and before deleting; if that fails (Apple refuses or can't be reached, or the Apple secrets are missing while a token exists) the account is kept and the answer is `500 DELETE_FAILED`.
- `ingest-study` (task 2.2), POST, signed (R11). Body `{action: "upsert", study_date, title, express_url, scripture_ref?, summary?, special?, is_published?, source_row?, cover?: "none"|"upload", cover_type?: "image/jpeg"|"image/png"|"image/webp"}` or `{action: "finalise_cover", study_date, special?, cover_type}`. `special` (6.1g): the Form's answer; "No", "None" or blank is a daily study. A study is found by its date and label (any case). A cover's name is `<date>`, or `<date>-<label>` for a special (the label in lower-case letters and digits joined by dashes, or `special`). Every cover is kept as `<name>-<version>.<ext>`, the version 8 random hex characters, fresh for each cover (bug fix, 2026-12-15: a replacement used to overwrite `<name>.<ext>`, so the address never changed and phones and the CDN kept the old picture). An uploaded file goes to `incoming/<name>.<ext>` through the signed URL; `finalise_cover` moves it to its versioned name, points the study at it and removes the study's previous cover file (an og:image copy does the same). Failing to remove the old file only logs `old_cover_not_removed`. Covers saved before the fix keep their `<name>.<ext>` until replaced.
  - Success: `200 {status, study_id, warnings[]}`. `status` is `created`, `updated`, `unchanged`, `awaiting_cover` (also returns `upload: {path, signed_url}`) or `cover_saved`.
  - Warnings are `{code, message}`: `PAGE_UNREACHABLE`, `COVER_NOT_FOUND`, `COVER_DOWNLOAD_FAILED`, `COVER_TOO_LARGE`, `COVER_SAVE_FAILED`. The study is still saved.
  - Errors (`{error: {code, message}}`, messages written for the Sheet): `BAD_SIGNATURE` / `STALE_TIMESTAMP` (401), `INVALID_INPUT` (422), `COVER_NOT_UPLOADED` (422), `STUDY_NOT_FOUND` (404), `METHOD_NOT_ALLOWED` (405), `TOO_LARGE` (413), `SAVE_FAILED` (500).
  - The `og:image` cover is copied only when the study has no cover yet or its link changed. Image hosts must be public (no IP literals or localhost), and image redirects are refused.
Groups (task 4.1; decided 2026-11-30: every write goes through these RPCs; members and posts are read through RLS):
- `create_group(p_name, p_description default '', p_password default null) → uuid`: `GROUP_LIMIT` (5 owned now; 6.1z), `INVALID_INPUT` (name 3–50 after trimming, no control characters; description up to 500; password 6–72 characters, since bcrypt reads only 72 bytes).
- `update_group(p_group_id, p_name, p_description)`, `set_group_password(p_group_id, p_password)` (null removes; members stay): the owner or an admin (6.1b). `NOT_GROUP_ADMIN` (anyone else, also for a missing group), `INVALID_INPUT`.
- `delete_group(p_group_id)`: `NOT_OWNER` (also for a missing group).
- `set_group_image(p_group_id, p_path) → text` (6.1c): points the group at an uploaded picture, or clears it (`null`); returns the previous path so the app can remove that file. The owner or an admin sets or clears; a moderator only clears. `NOT_GROUP_ADMIN` (anyone else, also for a missing group), `INVALID_INPUT` (a path not in this group's folder, not named `{uuid}.jpg`, or never uploaded), `NOT_FOUND` (a moderator clearing a missing group).
- `join_group(p_group_id, p_password default null) → text`: returns `JOINED`, `WRONG_PASSWORD` or `RATE_LIMITED`. These are results, not errors, because an error would undo the logged failed attempt (changed 2026-11-30). Raises `ALREADY_MEMBER`, `GROUP_FULL` (200), `NOT_FOUND`.
  - Rate limit: five failures (since the user's last successful join) within 15 minutes block that user on that group for 15 minutes from the fifth. Attempts while blocked aren't logged.
  - A password sent to an open group is ignored.
- `leave_group(p_group_id)`: `NOT_MEMBER`, `OWNER_MUST_TRANSFER`, `CANT_LEAVE` (Lou's updates, 6.1l). The last member leaving deletes the group.
- 6.1l (R16): `create_group_post` and `record_practice` refuse Lou's updates with `READ_ONLY_GROUP` for anyone not on its posters list and for any "I did it"; a poster's reply or non-message is `INVALID_INPUT`. `group_members` there returns only the posters and the caller; `group_today` there returns no readers.
- `transfer_group_ownership(p_group_id, p_new_owner)`: `NOT_OWNER`, `NOT_MEMBER`, `INVALID_INPUT` (yourself). The old owner becomes an admin (6.1b).
- `remove_group_member(p_group_id, p_user_id)`: the owner removes anyone else; an admin removes regular members (6.1b). `NOT_GROUP_ADMIN` (not the owner or an admin, or a missing group), `NOT_OWNER` (an admin removing an admin or the owner), `NOT_MEMBER`, `INVALID_INPUT` (yourself).
- `set_group_admin(p_group_id, p_user_id, p_admin boolean)` (6.1b): the owner makes a member an admin (`true`) or an admin a member again (`false`); doing it twice is the same as once. `NOT_OWNER` (also for a missing group), `NOT_MEMBER`, `INVALID_INPUT` (yourself, or no choice).
- `group_members(p_group_id) → (user_id, display_name, avatar_path, role, joined_at)`: `NOT_MEMBER`. The owner, then admins, then members, each by joining time (admins since 6.1b). `avatar_path` works like `cover_path` (changed from `avatar_url`, 2026-11-30).
- `group_today(p_group_id) → (study_id, title, member_count, completed_count, completed_user_ids)`: `NOT_MEMBER`. The study is the caller's local today (null if none). A member counts when they completed the study dated their own local today; IDs are ordered by joining time. §12 Q3 may cut this back to the count.
- `create_group_post(p_group_id, p_kind, p_body, p_study_id default null, p_parent_id default null) → uuid`: `NOT_MEMBER`, `INVALID_INPUT` (kind: `message`, `question` or `prayer`; 1–2,000 characters, not only whitespace; a reply to a reply; a prayer request with a study link or as a reply), `NOT_FOUND` (parent missing, in another group, deleted, hidden or removed), `STUDY_NOT_ACCESSIBLE`, `BLOCKED_CONTENT`.
- `prayer_counts(p_post_ids uuid[]) → (post_id, prayed_count, prayed_by_me)` (2026-12-02): for each of up to 100 posts, how many marked "I prayed" and whether the caller did. Only visible top-level prayer requests in the caller's groups (not by someone they blocked) are returned; others are left out. `INVALID_INPUT` (no list, or more than 100).
- `set_prayed(p_post_id, p_prayed boolean) → integer` (2026-12-02): marks (`true`) or unmarks (`false`) the caller's "I prayed"; doing it twice is the same as once. Returns the new count. `NOT_FOUND` (missing, or not visible to the caller: not a member, deleted, hidden, or by someone they blocked), `INVALID_INPUT` (a message, question or reply; `p_prayed` null).
- `record_practice(p_study_id, p_note, p_group_ids uuid[]) → (practice_id, practice_count)` (6.1f, R13): records an "I did it" and posts it as a `practice` post to each group in the list (none is fine; at most 50; duplicates once). A missing, empty or blank note is saved as `''` (optional since 2026-12-15; its posts get the same empty body, the one post kind allowed one). Errors `INVALID_INPUT` (no study, a note over 1,000 characters, no list, a null id, more than 50), `STUDY_NOT_ACCESSIBLE`, `NOT_MEMBER` (any listed group), `I_DID_IT_TODAY` (6.1h: a share already kept on the caller's local day), `I_DID_IT_LIMIT` (10 shares in the past hour, deleted ones included), `BLOCKED_CONTENT`. Queues one `notify-group-post` call with `{practice_id}` when at least one group was chosen.
- `practice_count() → integer` (6.1f): the caller's number of shares.
- `practice_totals() → setof (day date, total integer, is_today boolean)` (2026-12-15, R16): everyone's "Did it"s on each of the caller's last seven days, oldest first, ending on their local today (0 for a day with none). Live changes come from Realtime on `practice_day_totals`.
- `practice_status() → (practice_count integer, done_today boolean, today_study_id uuid)` (6.1h; `today_study_id` 6.1k): the count, whether the caller has a share on their local day, and that share's study (null when there's none, or its study was deleted).
- `group_unread_counts() → (group_id, discussion integer, questions integer, prayer integer, muted boolean)` (6.1i, R15): one row per group the caller is in, each tab's unread posts (at most 100), and whether they muted it.
- `mark_group_read(p_group_id, p_tab) → void` (6.1i, R15): marks one tab (`discussion`, `questions`, `prayer`) read at the server's time; an older mark never moves it back. `INVALID_INPUT` (another tab, or none), `NOT_MEMBER` (also for a missing group).
- `group_read_marks(p_group_id) → (tab text, read_at timestamptz)` (6.1y, R15): the caller's own read mark for each tab of one group (three rows), or their joining time on a tab they never looked at. `NOT_MEMBER` (also for a missing group).
- `delete_practice(p_practice_id) → integer` (6.1f): removes the caller's share from the count and its posts, with their replies, from every group. Returns the new count. `NOT_FOUND` (missing or someone else's).
- `practice_post_studies(p_post_ids uuid[]) → table(post_id, study_id, study_date, title, special_label)` (6.1f step 5; `special_label` 6.1g): which study each "I did it" post is about, for the Discussion card ("Amy put yesterday's study into practice"), since members can't read `studies`. Only top-level `practice` posts the caller can see in Discussion (a member; not deleted, hidden or removed; not by someone they blocked); others are left out. At most 100 ids (`INVALID_INPUT`). The day and title only, never the page.
- `edit_group_post(p_post_id, p_body)`: `NOT_FOUND` (not the author's, deleted, hidden or removed), `EDIT_WINDOW_CLOSED` (more than 15 minutes after posting), `INVALID_INPUT`, `BLOCKED_CONTENT`. A `practice` post (6.1f) keeps its 1–1,000 limit (an edit still needs words; adding words to one saved with none is fine), and the edit applies to the share's note and its posts in every group.
- `delete_group_post(p_post_id)`: the author's own post is soft-deleted, and its replies go with it (Phase 4 gate fix, 2026-11-30). Someone else's post, deleted by the group's owner, an admin or a moderator, is removed (6.1b): it stays as a placeholder with its replies, and its text and study link move to `group_post_removals`. A post that's already deleted or removed is left as it is. Anything else, including a missing post, is `NOT_ALLOWED`.
- `report_content(p_target_type, p_target_id, p_reason) → uuid`: `INVALID_INPUT` (type; reason 1–500 after trimming; reporting yourself), `NOT_FOUND` (missing, removed, or a post in a group the reporter isn't in). Reporting the same target again while it's open returns the open report.
- Moderators only (`NOT_ALLOWED` otherwise):
  - `list_open_reports() → (id, reporter_id, target_type, target_id, target_text, reason, created_at)`: oldest first, with the post text (a removed post's original text, 6.1b), display name or group name.
  - `resolve_report(p_report_id, p_action)`: `dismiss`, `hide_post` (post reports only), `remove_group_image` (group reports only, 6.1c: clears the picture and actions this report; the app then removes the file) or `actioned` (handled another way). `NOT_FOUND` if the report isn't open; `INVALID_INPUT`.
  - `hide_post(p_post_id)`: `NOT_FOUND`. Its replies are hidden with it, and it settles every open report about the post and its replies (Phase 4 gate fix, 2026-11-30).
- `register_push_token(p_token, p_platform) → void` (task 5.4):
  - Saves this phone's Expo token for the caller. A token another account had moves to the caller (the phone changed hands).
  - Keeps the 10 most recently seen tokens per account.
  - Error `INVALID_INPUT` (not an `ExponentPushToken[…]`, or a platform other than `ios` or `android`).
  - Removing a token is a plain delete of the caller's own row (RLS).
- `link-preview` (2026-12-15, R16), POST, user JWT, body `{ url }` (the link as written, https). Only Lou's updates' posters (`group_posters`). Public https addresses only (no IP literals, local names, other ports or user:password@), redirects followed by hand (at most 4, each hop checked), 6 s and 512 KB, HTML only. YouTube links read YouTube's oEmbed (title, channel) and use the video's thumbnail. Facebook video links (2026-12-15) are followed hop by hop while they stay on Facebook until they name a video, then Facebook's embedded player page gives its shape (no shape: not embeddable, so a page card); the preview adds `facebookVideoId` and `videoAspect`, and the title drops Facebook's view counts. Clapper video links (2026-12-15) may carry `clapper: { file, poster, title, width, height }`, what the poster's phone read on Clapper's page (Clapper refuses the server); the file must be an https .mp4 on myclapper.com and the poster a myclapper.com picture (else dropped), the shape 0.25–4 (else 9:16), and the title is cleaned; nothing else is fetched. Details sent with any other link are ignored, and the body may be 8 KB. Without them the server reads Clapper's own page for the video (no sharing extras), and its `og:video` file, kept only when it is an https .mp4 on myclapper.com, with `og:video:width`/`height` (9:16 when missing); the preview adds `clapperVideoUrl` and `videoAspect`, the title drops hashtags and " - Clapper", and a page with no usable file gets a page card from the same page. Instagram links (2026-12-15) that name a post or are share links are followed hop by hop while they stay on Instagram until they name a post, then Instagram's embed page for it (`/p/<code>/embed/captioned/`) must show that post itself is a video (`GraphVideo`) with a shape of 0.25–4; the preview adds `instagramCode` and `videoAspect`, the title is the caption's first line and the poster Instagram's own picture (cdninstagram.com or fbcdn.net, else none); anything else gets a page card. A preview read in the last 7 days is returned as saved, except a page card for an Instagram link that may be a video, which is read again. Success `200 { preview }` (`{ url, kind, title, description, imageUrl, siteName }`, saved in `link_previews`) or `200 { preview: null }` when the page can't be read or says nothing. Errors: `METHOD_NOT_ALLOWED` (405), `NOT_AUTHENTICATED` (401), `TOO_LARGE` (413), `INVALID_INPUT` (422: not a public https link), `NOT_ALLOWED` (403: not a poster), `LOOKUP_FAILED` / `SAVE_FAILED` (500).
- `notify-group-post` (task 5.4), POST, called by the database. Two triggers:
  - Trigger `group_posts_notify_members` on new visible posts, through `pg_net`, only when Vault holds `notify_group_post_url` and `notify_group_post_secret`. Body `{ post_id }`.
  - pg_cron `check-push-receipts` every 30 minutes. Body `{ check_receipts: true }`.
  - Header `x-grow365-webhook-secret` (function secret `NOTIFY_GROUP_POST_SECRET`; `EXPO_ACCESS_TOKEN` only if the Expo account requires it).
  - Answers: `200 {sent, failed, removed}`, `200 {sent: 0, failed: 0, skipped}` with `NOT_VISIBLE` or `NO_RECIPIENTS`, `200 {checked, removed}` for receipts.
  - Errors: `401 BAD_SECRET`, `404 POST_NOT_FOUND`, `422 INVALID_INPUT`, `500 LOOKUP_FAILED` or `UPDATE_FAILED`, `502 SEND_FAILED`.
  - Logs: counts, error codes and how many phones failed on each platform (ticket and receipt errors alike). For a push-key error (`InvalidCredentials`, `MismatchSenderId`) also Expo's own explanation, which names the app, with push tokens and account names taken out (plain characters, at most 300). Never tokens, names or post text. Only `DeviceNotRegistered` removes a token; a push-key error is the app's keys, not the phone (2026-12-16).
- `notify-report` (task 4.4), POST, called by the database (trigger `reports_notify_moderators` on new open reports, through `pg_net`, only when Vault holds `notify_report_url` and `notify_report_secret`). Body `{ report_id }`; header `x-grow365-webhook-secret`.
  - Success `200 {sent, failed}`, or `200 {sent: 0, failed: 0, skipped}` with `NOT_OPEN` (already settled), `NO_MODERATORS` or `EMAIL_NOT_CONFIGURED` (no `BREVO_API_KEY` or `NOTIFY_REPORT_SENDER`).
  - Errors (`{error: {code, message}}`): `METHOD_NOT_ALLOWED` (405), `BAD_SECRET` (401), `INVALID_INPUT` (422), `REPORT_NOT_FOUND` (404), `LOOKUP_FAILED` (500), `SEND_FAILED` (502, no email went out).

Edge Functions:
| Function | Auth | Purpose |
|---|---|---|
| `ingest-study` | `verify_jwt = false`; HMAC (R11) | Upsert a study from the Sheet; cover image handling. |
| `delete-account` | user JWT | Close (6.1aa) or delete the caller per R10. First removes every file under `avatars/{user_id}/` through the Storage API (task 5.1), then the pictures of groups that go with the account (`group-images/{group_id}/` for groups the caller owns with no other member, 6.1c), then revokes a stored Sign in with Apple token (task 6.1); if any step fails, the account is kept and the answer is `500 DELETE_FAILED`, so the person can try again. |
| `apple-token` | user JWT | Store the Sign in with Apple refresh token at first Apple sign-in (task 6.1). |
| `purge-closed-accounts` | `verify_jwt = false`; shared secret in `x-grow365-webhook-secret` (Vault `purge_closed_accounts_secret` = function secret `PURGE_CLOSED_ACCOUNTS_SECRET`), sent by pg_cron through `pg_net` (6.1aa) | Delete closed accounts after 30 days; 7-day reminder and confirmation emails (Brevo). |
| `notify-group-post` | `verify_jwt = false`; shared-secret header from the database webhook | Push for new posts per R9. |
| `notify-report` | `verify_jwt = false`; shared secret in `x-grow365-webhook-secret` (Vault `notify_report_secret` = function secret `NOTIFY_REPORT_SECRET`), sent by the trigger `reports_notify_moderators` through `pg_net` (task 4.4) | Email each moderator about a new open report (Brevo). |
| `revenuecat-webhook` (Phase 7) | Authorization header set in RevenueCat | Keep `entitlements` in sync. |

## 7. Reader
- Screen: native header (back, title, bookmark toggle, journal button) above a `react-native-webview` filling the rest. Loading skeleton with the cover image; error and offline states with Retry.
  - Changed 2026-12-04 (the human's request): full-screen reading. The page fills the whole screen and never changes size; the app's own header (back, title) and the reading bar (Journal, Save (Bookmark until 6.1j); from 6.1f, I did it) float over it. A tap on the page itself (reported by a second injected script, `{"type":"tap"}`: quick single touches only, not on the page's links or buttons, not a drag, long press, pinch, text selection or double tap) slides the header up and the bar down off the screen and hides the status bar; the next tap brings them back. After 5 s with nothing pressed they go by themselves; touching the bars restarts the 5 s. Only while the page is showing and the reader is in front; never with a screen reader on (WCAG 2.2.1). Slide 340 ms out / 280 ms in on the iOS sheet curve, a fade with Reduce Motion. The first two times the bars go, a note says "Tap the page to show the buttons".
- URL: the study's `express_url`, plus `?page-mode=static` if `app_config.reader_mode` is `static` (decided in spike 0.7).
- Navigation: only the study URL may load in the WebView's main frame. Any other link opens in the system browser through `Linking.openURL`; `mailto:` and `tel:` go to the OS. No new windows (`setSupportMultipleWindows={false}`, `javaScriptCanOpenWindowsAutomatically={false}`), no back/forward swipe gestures inside the WebView.
- Safety: `originWhitelist={['*']}` so that every navigation reaches the allowlist (changed in spike 0.7: react-native-webview hands URLs outside the whitelist straight to `Linking.openURL`, so `https://*` let `intent:` and `http:` links bypass it; the allowlist itself only loads the https study); `mixedContentMode="never"`; no file access; no injected tokens or app data; messages from the page are parsed defensively (expected shape only, everything else ignored); WebView debugging only in development builds.
- Media and cookies: inline media playback allowed; shared cookies on so Adobe's cookie banner is dismissed once.
- Tracking: foreground timer per R3. In static mode an injected script may also post scroll depth for a progress bar.
- Reveal (task 2.5): the injected script posts `{"type":"content"}` once the page reports its first contentful paint. The app accepts messages only from the study's own URL, so an error page can't reveal itself. `onLoadEnd` is the fallback if the script never runs.
- Practice section (6.1f, R13): a third injected script posts `{"type":"section","practice":true|false}` when that changes. The section is the largest box around the `Practice` `<h2>` holding no other `<h2>` (in Adobe's page mode, its card, which the page moves with transforms; the window never scrolls), or else the stretch to the next `<h2>`. It counts while shown and its heading is above the bottom fifth of the screen, until it has gone above the top 15%. It listens passively to scrolls of any element and re-checks every 750 ms. Checked on the emulator in page and static modes (2026-12-13). The bar is three equal tiles in one row, an icon over a short word (Journal, Save, I did it; Save reads Saved once on, 6.1j), since three labelled pills don't fit a 360 dp phone (human's go-ahead, 2026-12-13). Asleep, I did it is dimmed and a tap shows "Scroll down to Practice to say you did it" above the bar for 3 s ("Stay with Practice a little longer to say you did it" while the section shows). 6.1h: it wakes once the section has been on screen for 20 seconds in all (counted each second while the reader is in front and the app is in the foreground, kept on this phone per account, the 100 studies touched most recently), a thin orange fill along the tile's foot showing the time so far; then it stays awake for that study. It wakes in brand orange, its bolt striking (320 ms; colour only with Reduce Motion). 6.1n (the human's request, 2026-12-15: "like a power up in a video game - but don't make it too video game like"): while locked (asleep or counting) its mark is a padlock (`lock.fill` / Material `lock`), and the screen-reader hint says "Unlocks after 20 seconds in the Practice section"; on unlocking, the padlock swells and bursts away (220 ms), the bolt strikes in 120 ms later, and six short sparks in the mark's colour fly out and fade (420 ms). UI thread, transform and opacity only, no new haptic (the light one above stays). With Reduce Motion the padlock and bolt cross-fade (150 ms) with no sparks. The greyed "used" state keeps its bolt. Waking while the study is open brings the bars back if they'd gone, with one light haptic; a study that had its 20 seconds before stays quiet. Once today's is done it can't be used: for the study it was for it reads "Done today" with a tick; for any other it keeps "I did it", greyed out (6.1k, the human's request, 2026-12-14). A tap on a greyed-out one (reader tile or Home card) opens nothing and shows "You’ve already practiced today. Come back tomorrow." in the same 3 s bubble as the locked hint, with a tick (the human's request, 2026-12-15); "Done today" stays unpressable. Home's card buttons follow the same rule; a share whose study has gone greys them all. Awake, it opens the "I did it" sheet (`study/did-it/[id]`).
- Content is not modified. Hiding parts of Adobe's page needs the ministry's approval and a check of Adobe's terms (open question 9).
- Learned in spike 0.7 (Android), for task 2.5:
  - Reveal the page on its first content from the study's own origin, not on `onLoadEnd`. `onLoadEnd` fires only after every image and tracker, 30–60 s.
  - Replace Android's built-in "Webpage not available" page, which shows the raw URL, with our own error state (`renderError`), and ignore page messages from error pages.
  - Android doesn't always run document-start scripts. Injected scripts must be idempotent and injected at document start, during load and after load.

## 8. Brand, themes and icons
Source: the `Design` folder (Grow365 2026 Branding.docx and icon images).

Colours and their roles (contrast checked):
| Token | Hex | Use |
|---|---|---|
| `brandBlue` | `#004080` | Primary buttons, headers, icon background. White text on it: 10.3:1. |
| `brandOrange` | `#F7971C` | Accents, the streak, highlights. Use dark text on it (`#1A1A1A`: 7.8:1). On white it's only 2.2:1, so never use it for text or meaningful icons on light backgrounds; for orange text on light surfaces use `#9A5200` (5.9:1 on white, 5.2:1 on cream). (Changed 2026-11-21 in task 0.5: the earlier `#B35F00` is 4.6:1 on white but only 4.1:1 on cream.) On dark navy it reaches 7.8:1. |
| `cream` | `#F5F0E6` | Cream theme background, cards. Brand blue on cream: 9.0:1. |
| `gray` | `#C8C8C8` | Dividers and borders only (1.7:1 on white). |
| `white` | `#FFFFFF` | Light theme background. |
| `navy900` (derived) | `#0A1A2F` | Dark theme background. Cream on it: 15.4:1. |
| `sky300` (derived) | `#8CC4FF` | Dark theme buttons and links (brand blue on navy is only 1.7:1). Navy text on it: 9.5:1. Added in task 0.5. |
| `badgeRed` (derived) | `#D32F2F` | Unread counts (6.1i, R15), in every theme. White on it: 5.0:1. |
| `badgeGray` (derived) | `#5F6B7A` | Unread counts of a muted group. White on it: 5.4:1. |

The full token set, the five themes (Light, Cream, Dark, Olive, Retro) and their semantic roles live in `src/theme/`. Olive and Retro use their own colours for buttons, links and headings instead of brand blue; the orange rules still hold in both. `src/theme/__tests__/themes.test.ts` checks every text/background pair in every theme against WCAG AA (4.5:1 text; 3:1 icons and control edges).

Typography: Lexend (Regular 400 for body, Medium 500 and SemiBold 600 for headings), from `@expo-google-fonts/lexend`.

Taglines: "Following Jesus Every Day" (primary); "When We Open the Bible, We Open the Door for Spiritual Transformation" and "Growing Deep Roots; Producing Lasting Fruits" (secondary).

Icons and splash:
- Use the tree design from "App icon 1" (no text). Text such as "GROW365" in "App icon 2"/"App icon 3" becomes unreadable at icon sizes.
- The supplied files can't be used directly: "App icon 1.jpg" has rounded corners and a white margin baked in; the others aren't square or have dark corners. Ask for:
  - iOS: 1024×1024 PNG, square, full bleed, no transparency, no rounded corners (iOS applies the mask). Optional dark and tinted variants.
  - Android adaptive icon: 1024×1024 transparent PNG of the tree only, kept inside the central safe zone (about the middle 66%), with background colour `#004080`; plus a single-colour monochrome version for themed icons.
  - Splash: the tree or "G365 png.png" badge (transparent) on `#004080`.
- "G365 png.png" (transparent badge with tagline) suits the welcome screen and About.
- Streak icon idea: a leaf or growing tree in brand orange rather than a flame, to fit "Growing Deep Roots".

Motion (added 2026-11-28 at the human's request): fluid and calm, never showy. Animate where it helps people follow what changed:
- the Home pager and its page dots (2026-12-01: the neighbouring cards grow and brighten, the cover drifts slightly and the dots follow the finger, all on the UI thread; with Reduce Motion only the dimming stays);
- press feedback on cards and buttons;
- the streak growing (R4, task 2.6);
- items appearing and leaving in the journal and group feeds;
- sheets, success states and empty-to-content changes.
Seams between posts (2026-12-15, the human's request: "between journal entries, and between posts in groups, … a way to differentiate between successive posts - … purely visual … extremely minimalistic, but make it modern"): one mark, the brand's thread, used in both places (`src/components/Seam.tsx`). A small Warm Orange bead with a hairline in the border colour that fades out to the right; static, no motion.
- Group feeds: between threads the bead sits under the avatars' centre. An older day below adds the day ("Yesterday", "Friday 11 December", with the year when it isn't this year; a screen-reader heading). Every two threads get the bead and line, the same person's included (2026-12-16, the human: "make sure the fading line is in between every single post"; before that the same person again that day got the bead alone, which left Lou's updates, nearly all by one poster, with no visible break). Lou's updates' seams have more air above and below for its big video cards. In group feeds the bead is the line's own colour, not orange (2026-12-16, the human: "change the color of the dot to the same color as the seperator"); the journal keeps its orange bead, which sits on its orange rule. Days are the phone's calendar days (`daySeamLabel`, `feedSeam`). Replies hang off a 2 pt rail in the border colour that runs down from under the post's avatar and turns into each reply's avatar with a rounded elbow; there is no seam between a post and its replies.
- New posts (6.1y, 2026-12-16, the human: "the dot is orange only if the message is unread, if it has been read/viewed previously then it is the same color as the fading line"): in group feeds each seam's bead follows the thread below it: Warm Orange while that post or a reply under it is new to the person (written by someone else, not removed, after their read mark on that tab, R15), the line's colour otherwise. A seam (bead and line, no day) also sits above the newest thread ("make sure there is a orange dot above the newest (or top-most) post"). The marks are taken once as the group opens (`group_read_marks`), before the tab is marked read, so what was new stays orange until the person leaves the group and is grey next time; posts that arrive meanwhile are orange. If the marks can't load, every bead is the line's colour. Colour is not the only cue: the tabs' unread counts say the same in words.
- Journal: entries from the same day share one unbroken margin rule (an "I did it"'s disc sits on it) and the day is written once, on the newest; a new day gets the bead on the rule and the fading line. Screen readers still hear each entry's own day.

Don't animate the study reader's content, anything that delays input or data, or decorative loops. Short durations (about 150–300 ms) and springs for anything gesture-driven. Respect the system Reduce Motion setting: fall back to an instant change or a simple fade. The how-to is in `.claude/rules/app-code.md`.

Design process: UI is designed with the `frontend-design` and `ui-ux-pro-max` skills (Claude Code plugins installed 2026-11-28) within this brand: these tokens, Lexend and the contrast rules above always win over a skill's suggested palette or font.

## 9. npm scripts contract
```json
{
  "typecheck": "tsc --noEmit",
  "lint": "expo lint",
  "format:check": "prettier --check .",
  "test": "jest --ci",
  "test:db": "supabase test db",
  "test:functions": "deno check --no-lock --node-modules-dir=none supabase/functions/delete-account/index.ts supabase/functions/ingest-study/index.ts supabase/functions/notify-report/index.ts && deno test --allow-env --allow-net --allow-read supabase/functions",
  "e2e": "node scripts/e2e.js",
  "e2e:smoke": "node scripts/e2e.js --include-tags smoke",
  "check:links": "node scripts/check-links.js",
  "verify:fast": "npm run typecheck && npm run lint && npm run test",
  "verify": "npm run verify:fast && npm run test:db && npm run test:functions",
  "doctor": "npx expo-doctor && npx expo install --check",
  "gen:types": "supabase gen types typescript --local > src/types/database.types.ts"
}
```
The Supabase CLI is a dev dependency (`npm i -D supabase`) so `supabase` works inside npm scripts.

Added in task 0.6 (outside the contract above): `"start:cloud": "node --env-file=.env.cloud node_modules/expo/bin/cli start --dev-client"`, which starts Metro against the cloud dev project for physical phones (SETUP §5). Edge Function code in `supabase/functions/` is Deno: it is excluded from `tsconfig.json` and ESLint and checked by `deno test` instead.

`test:db` (changed 2026-12-12, task 6.2; was `supabase test db`): `supabase test db && npm run check:db-coverage`. `check:db-coverage` (`scripts/check-db-coverage.js`) reads every table, view and function in `public` and `private`, and every Storage bucket, from the local database and fails if one isn't named (as `schema.name`, or a bucket as `'id'`) in the runnable SQL of some `supabase/tests/*.sql` file. A new object needs a test that names it.

`e2e` (changed 2026-11-21, task 0.4; was `maestro test .maestro`): `scripts/e2e.js` runs `maestro --device <emulator> test --test-output-dir artifacts/maestro .maestro`. It picks the running Android emulator and never a USB phone, because plain Maestro silently picked the plugged-in phone, which can't reach `10.0.2.2`. `E2E_DEVICE=<serial>` chooses a device on purpose. After the run it copies each flow's `takeScreenshot: screens/<name>` into `artifacts/screens/<name>.png`. Extra arguments pass through, e.g. `npm run e2e -- --include-tags smoke`.

## 10. Test matrices
Fixed instant for 10.1–10.3 unless stated: **T = 2026-11-18 13:30 UTC**.

### 10.1 Access window (R1)
| User timezone | Local date at T | Visible study dates |
|---|---|---|
| `UTC` | 2026-11-18 | 17, 18, 19 Nov |
| `Australia/Sydney` (UTC+11) | 2026-11-19 | 18, 19, 20 Nov |
| `Pacific/Kiritimati` (UTC+14) | 2026-11-19 | 18, 19, 20 Nov |
| `Pacific/Honolulu` (UTC−10) | 2026-11-18 | 17, 18, 19 Nov |
| `America/Chicago` (UTC−6) | 2026-11-18 | 17, 18, 19 Nov |

Also: an unpublished study inside the window is hidden; anon sees nothing; Sydney user can't see 21 Nov.
DST checks: `America/Chicago` at 2026-11-02 05:30 UTC → local date 2026-11-01 (a fixed −5 offset would wrongly give 2 Nov). `Australia/Sydney` at 2026-10-03 13:30 UTC → local date 2026-10-03 (a fixed +11 offset would wrongly give 4 Oct).

### 10.1a Special window (R14)
A Christmas special dated 2026-12-25, window 14 days:
| User timezone | Moment (UTC) | Local date | Open? |
|---|---|---|---|
| `UTC` | 2026-12-11 12:00 | 11 Dec | yes (14 days before) |
| `UTC` | 2026-12-10 12:00 | 10 Dec | no |
| `UTC` | 2027-01-08 12:00 | 8 Jan | yes (14 days after) |
| `UTC` | 2027-01-09 12:00 | 9 Jan | no |
| `Pacific/Kiritimati` (UTC+14) | 2026-12-10 10:00 | 11 Dec | yes |
| `Pacific/Honolulu` (UTC−10) | 2027-01-09 09:00 | 8 Jan | yes |
| `Australia/Sydney` (UTC+11, summer time) | 2027-01-08 13:00 | 9 Jan | no |

Also: an unpublished special is closed even on its date; after the window a bookmark keeps it (R2); the daily study on 25 Dec keeps R1; Home's days, the streak and a group's today leave specials out.

### 10.2 Interactions and paywall (R2)
UTC user U at T; old study S dated 2026-11-10.
| Case | Expected |
|---|---|
| U has no interaction with S | not accessible |
| U bookmarked S, paywall off | accessible |
| U has a journal entry linked to S, paywall off | accessible |
| U authored a group question linked to S, paywall off | accessible |
| Another user bookmarked S | U: not accessible |
| U bookmarked S, paywall on, no entitlement | not accessible |
| U bookmarked S, paywall on, active entitlement | accessible |
| U bookmarked S, paywall on, expired entitlement | not accessible |
| Paywall on, studies in U's window, no entitlement | accessible |
| U tries to bookmark S without access | rejected |
| U deletes the only bookmark on S | not accessible again |

### 10.3 Streak (R4)
UTC user at T (today = 18 Nov). Studies exist for every date unless stated. Dates listed have completed views.
| Completed views | today_completed | current |
|---|---|---|
| none | false | 0 |
| 18 | true | 1 |
| 17, 18 | true | 2 |
| 17 | false | 1 |
| 16, 17 | false | 2 |
| 15, 17, 18 | true | 2 |
| 18, 19 (tomorrow read early) | true | 1 |
| 16, 18; no study published for 17 | true | 2 |
| 16 (read on the 17th), 17, 18 | true | 3 |
| 1–10 Nov, then 17, 18 | true | 2 (longest 10) |
| `Pacific/Kiritimati` user (local 19 Nov), views 18 and 19 | true | 2 |

### 10.4 Groups (R5, R6)
| Case | Expected |
|---|---|
| Any client role selects `group_secrets` | no rows or permission denied |
| Non-member selects `groups` | sees name, description, member_count, has_password |
| Non-member selects the group's posts | 0 rows |
| Join an open group | becomes member; member_count +1 |
| Join a locked group with a wrong password | `WRONG_PASSWORD`; attempt logged |
| Five wrong attempts within 15 min, then the right password | `RATE_LIMITED` |
| Right password after the 15-minute window | joins |
| Member posts a message | allowed |
| Non-member inserts a post | rejected |
| Post containing a blocked term | `BLOCKED_CONTENT` |
| Member links a post to an inaccessible study | rejected |
| Member posts a prayer request | allowed; listed on the Prayer tab only |
| Prayer request with a study link, or as a reply | `INVALID_INPUT` |
| Member marks "I prayed" twice | counted once; unmarking takes it back |
| Non-member, or a hidden, deleted or blocked author's request, marks "I prayed" | `NOT_FOUND`; no count returned |
| Member marks "I prayed" on a message, question or reply | `INVALID_INPUT` |
| Any client role reads `prayer_marks` directly | permission denied |
| Member shares an "I did it" to two of their groups (6.1f) | one `practice` post in each, one share counted, one push call |
| "I did it" with no group | counted; nothing posted |
| "I did it" to a group the person isn't in, or on a study they can't open | `NOT_MEMBER` / `STUDY_NOT_ACCESSIBLE`; nothing saved |
| 11th "I did it" within an hour (deleted ones included) | `I_DID_IT_LIMIT` |
| Second "I did it" on the same local day (6.1h; UTC+14, UTC−10, a DST change) | `I_DID_IT_TODAY`; nothing saved |
| "I did it" after local midnight | allowed |
| "I did it" after deleting that day's share | allowed (the day is free again) |
| Another person's share that day | doesn't block; `practice_status` is per caller |
| `create_group_post` with kind `practice` | `INVALID_INPUT` |
| Author edits an "I did it" in one group | the note changes in every group |
| Author deletes an "I did it" in one group | gone from every group, with replies; count −1 |
| Owner or admin removes someone's "I did it" | placeholder in that group; count unchanged |
| Any client role reads `practice_reports` directly | permission denied |
| Member asks which study an "I did it" in their group is about (`practice_post_studies`) | its day and title |
| The same for a group they aren't in, an author they blocked, or a missing post | nothing returned |
| `practice_post_studies` with 101 ids / as someone else / as anon | `INVALID_INPUT` / `NOT_ALLOWED` / permission denied |
| Account deleted | its "I prayed" marks are gone |
| U blocks V, then reads the feed | V's posts hidden for U only |
| Author deletes own post | soft-deleted, hidden from everyone |
| Owner deletes another member's post | allowed; a placeholder stays with its replies (6.1b) |
| Admin deletes any post, the owner's included | allowed; a placeholder stays, original text only in `group_post_removals` |
| A removed post is edited, replied to, reported or marked "I prayed" | `NOT_FOUND` |
| Any client role reads `group_post_removals` | permission denied |
| Member deletes another member's post | `NOT_ALLOWED` |
| Moderator hides a post | hidden |
| Owner leaves while others remain | `OWNER_MUST_TRANSFER` |
| Last member leaves | group deleted |
| Member (not owner or admin) calls `remove_group_member` | `NOT_GROUP_ADMIN` |
| Admin removes a member | allowed |
| Admin removes another admin or the owner | `NOT_OWNER` |
| Admin edits the group or its password | allowed |
| Member edits the group or its password | `NOT_GROUP_ADMIN` |
| Admin deletes the group, transfers it, or makes admins | `NOT_OWNER` |
| Unread (R15): another member posts a message, a question, a prayer request, a reply and an "I did it" | counted in Discussion, Questions, Prayer; the reply in its post's tab |
| Unread: posts from before joining, the person's own, deleted, hidden or removed ones, by someone they blocked, or replies under a hidden post | not counted |
| Unread: the person looks at Discussion | Discussion 0; Questions and Prayer unchanged |
| Unread: a post after the last look, or a reply to an old post | counted again |
| Unread: an older mark sent after a newer one | no change |
| Unread: 120 new posts in one tab | 100 |
| Unread: a muted group | still counted, `muted` true |
| Unread: leaving a group / joining again | marks gone / starts at the new joining time |
| `mark_group_read` with another tab, as a non-member, for a missing group, as someone else, as anon | `INVALID_INPUT`, `NOT_MEMBER`, `NOT_MEMBER`, `NOT_ALLOWED`, permission denied |
| `group_unread_counts` as someone else / as anon | `NOT_ALLOWED` / permission denied |
| `group_read_marks` as a non-member, for a missing group, as someone else, as anon | `NOT_MEMBER`, `NOT_MEMBER`, `NOT_ALLOWED`, permission denied |
| Any client role reads or changes `group_reads` directly | permission denied |
| Lou's updates (R16): an existing account / a new account | a member / a member at sign-up |
| Lou's updates: a member posts, asks, asks for prayer, replies or shares "I did it" there | `READ_ONLY_GROUP` |
| Lou's updates: a poster posts a message / replies or asks | posted / `INVALID_INPUT` |
| Lou's updates: a member leaves / mutes | `CANT_LEAVE` / muted |
| Lou's updates: anyone renames, deletes it or removes a member from the app | `NOT_GROUP_ADMIN` / `NOT_OWNER` / `NOT_GROUP_ADMIN` |
| Lou's updates: a member lists members (RPC or rows) | the posters and themselves only |
| Lou's updates: more than 200 members / a second everyone's group / posters in another group | allowed / refused / refused |
| Lou's updates: a member's or a poster's account is deleted | deleted; the group stays |
| Owner makes a member an admin, and back | allowed |
| Owner transfers ownership | the old owner becomes an admin |
| Owner's account deleted | the longest-standing admin takes over, then the longest-standing member |
| Non-member calls `group_members` | `NOT_MEMBER` |
| Owner or admin uploads a group picture, and sets or changes it (6.1c) | allowed; the previous path is returned |
| Member or non-member uploads a group picture, or sets or removes one | refused (`42501`; `NOT_GROUP_ADMIN`) |
| Owner uploads into another group's folder | refused |
| Moderator sets a group picture | `NOT_GROUP_ADMIN` |
| Moderator removes a group picture, or a reported group's picture | allowed |
| Admin or moderator deletes a group picture file | allowed |
| User creates a 6th group (6.1z; also: a group passed to them counts, and above 5 they can't start another) | `GROUP_LIMIT` |

### 10.5 Closing an account (R10, 6.1aa; `account_closure.test.sql`)
| Case | Expected |
|---|---|
| Owner closes: a group with others in it | passes to the longest-standing admin, then member |
| Owner closes: a group with nobody else | stays theirs with no members; nobody can read or join it (`NOT_FOUND`) |
| Closed: their memberships, read marks, poster rights, push tokens | set aside (tokens removed); gone from the groups |
| Closed: their posts and replies, replies under their posts, their "I prayed" marks | hidden from everyone; not counted as unread |
| Closed: any RPC as them (signed in) | `ACCOUNT_CLOSED` |
| Closed: they read their own profile | allowed |
| Closed again | `ACCOUNT_CLOSED` |
| Restore before `delete_after` | memberships back with the same joined time and read marks; owner of the groups kept for them, member elsewhere; posts show again |
| Restore at or after `delete_after` | `TOO_LATE` |
| Restore an open account | `NOT_CLOSED` |
| A group deleted while they were away | not restored |
| Someone else calls `restore_account` for them | `NOT_ALLOWED` |
| The closed account's auth user is deleted | set-aside rows, posts and kept groups go with it |

## 11. Seed data and test clock
- `supabase/seed.sql` (local only) creates `alice@test.local` (UTC), `bob@test.local` (Australia/Sydney) and `carol@test.local` (Pacific/Honolulu) with the local-only password `grow365-local-1` (task 1.2; Maestro signs in as alice). pgTAP creates its own users under `@pgtap.local`, so they never collide with the seed; studies for `current_date − 10` to `current_date + 3`, computed at seed time so local always has a yesterday, today and tomorrow; one open group and one locked group (password `grow365-test`); a few posts and journal entries.
- Server-side time tests call `private.*` functions with fixed `p_now` values.
- E2E tests that need time to pass use `scripts/shift-study-dates.js <days>` to move all study dates in the local database (refuses unless the Supabase CLI reports the local stack as its target). During `npm run e2e`, flows call it through `.maestro/scripts/shift-study-dates.js` (a helper served on 127.0.0.1 behind a random token); `DAYS: reset` and the end of the run put the dates back (task 3.3).
- Seed passwords and test accounts never go to a cloud project. The reviewer demo account (Phase 6.4) is created separately.

## 12. Open questions for the ministry
Defaults are in place so building can continue; confirm before the listed phase.
1. Is the streak definition in R4 right, including catching up on yesterday's study? (Phase 2)
2. Should tomorrow's study unlock at the user's local midnight (default) or at a fixed ministry time? (Phase 2)
3. Should group members see who has read today's study, or only a count? (Phase 4; **deferred to before launch** by the human, 2026-11-30. The build shows readers' avatars and a count.)
4. Minimum age: **answered 2026-11-28: 13+**, not aimed at children (Terms of Use, store age ratings).
5. Should group notifications show the message text on the lock screen? (Phase 5) **Answered 2026-12-01 by the human: yes** (title the group, body "{name}: {first 80 characters}"). People can hide notification content in their phone's settings.
6. What will a subscription unlock and at what price? Default: past studies you've saved, journaled or asked about. (Phase 7)
7. Who are the moderators? (Phase 4; **deferred to before launch** by the human, 2026-11-30. Until then the developer's account is the only cloud dev moderator; R6 and SETUP §5 say how to add one.) Support email **answered 2026-11-28: support@grow365.net** (`app_config.support_email`, `src/lib/links.ts`).
8. Are studies ever edited after publishing? (Edits on Adobe's side appear live in the app.)
9. May the reader hide parts of Adobe's page (footer links, cookie banner)? Needs a check of Adobe's terms. (Phase 2)
10. English only for now? (affects copy and dates)
