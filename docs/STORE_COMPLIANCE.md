# Store compliance checklist

What Apple and Google require, how Grow365 meets it, and when. Checked against the stores' published rules in November 2026; re-check before each submission because both stores change their rules several times a year.
- Apple App Review Guidelines: https://developer.apple.com/app-store/review/guidelines/
- Apple account deletion guidance: https://developer.apple.com/support/offering-account-deletion-in-your-app
- Google Play target API levels: https://developer.android.com/google/play/requirements/target-sdk
- Google Play testing rule for new personal accounts: https://support.google.com/googleplay/android-developer/answer/14151465

## Apple App Store
| Rule | Requirement (paraphrased) | How Grow365 meets it | Phase |
|---|---|---|---|
| 1.2 User-generated content | Filter objectionable material, let users report content with timely responses, block abusive users, publish contact information | Blocked-terms trigger (R6); Report on every post, member and group; Block; moderator queue with a 24-hour target (moderators emailed a summary at 08:00 and 18:00 their time when reports are open, 6.1ad); support email in the app and listing; Terms with zero tolerance accepted at sign-up | 1, 4 |
| 2.1(a) App completeness | Final build; demo account details; backend live during review | Reviewer demo account with a seeded group, journal entries and studies; review notes explaining the reader and moderation | 6 |
| 3.1.1 In-app purchase | Unlocking content or features (including subscriptions) must use in-app purchase | RevenueCat with StoreKit; no other unlock mechanism | 7 |
| 3.1.2 Subscriptions | Ongoing value; period of at least 7 days; works on all the user's devices; say clearly what they get before asking them to subscribe | Access to a growing library of past studies; paywall shows price, period, renewal terms, Terms and Privacy links; restore purchases; manage-subscription link | 7 |
| 4.2 Minimum functionality | More than a repackaged website | Streaks, journal, groups, reminders and profile are native; the reader is one screen with native controls | all |
| 4.8 Login services | If a third-party login (such as Google) is the account login, also offer an option that limits data to name and email, lets users hide their email, and doesn't track: Sign in with Apple qualifies | Email/password only until Phase 6; then Apple, Google and Facebook ship together (Facebook added 2026-12-01; Apple's button on iPhones, its own style) | 6 |
| 5.1.1(v) Account deletion | Apps with account creation must let users start deletion in the app; explain timing and what's kept; Sign in with Apple tokens revoked through Apple's REST API | Profile → Delete account (R10): Close my account (deleted after 30 days, restorable; reminder and confirmation emails) or Delete everything now (6.1aa, D19); `delete-account` revokes Apple tokens; subscription warning | 1, 6, 7 |
| 5.1.1 Data minimisation | Don't require personal data the app doesn't need | Display name, email, optional avatar | 1 |
| App Privacy labels | Declare data collected | Contact info (email, name), user content (journal, posts, photo), identifiers (user ID, push token), usage data (study views); linked to the user; no tracking. Crash data (Sentry, task 6.3, D18): collected, not linked to the user, not used for tracking | 6 |
| Privacy manifest | Required-reason API declarations | Expo modules ship their own; check every third-party native library | 6 |
| Age rating | Questionnaire, including user-generated content and messaging | Answer for group messaging; 13+ suggested (SPEC open question 4) | 6 |
| Capabilities | Sign in with Apple, push and in-app purchase need the paid program | Apple Developer Program enrolled as the ministry (D14) | 0 |

## Google Play
| Rule | Requirement (paraphrased) | How Grow365 meets it | Phase |
|---|---|---|---|
| Target API level | From 31 August 2026 new apps and updates must target Android 16 (API 36) | Expo SDK 58 build settings; confirm `targetSdkVersion` in the build log | 0, 6 |
| New personal developer accounts | Accounts created after 13 November 2023 must run a closed test with at least 12 testers opted in for 14 continuous days before production | Enrol as an organisation, which is exempt (D14); otherwise plan the 14 days into the beta | 0, 6 |
| Data safety form | Declare collection, sharing and security | Same data as Apple's labels; encrypted in transit; deletion available. App info and performance → Crash logs and Diagnostics (Sentry, D18): collected, not shared, for app functionality, not linked to an account | 6 |
| Account deletion | In-app deletion plus a web link where users can ask for deletion without the app | In-app flow (R10) plus a simple web form on grow365.net. Data safety and the privacy policy say a closed account is deleted within 30 days (6.1aa) | 1, 6 |
| User-generated content | Moderation, in-app reporting and blocking, Terms | Same as Apple 1.2 | 4 |
| Child safety | Social apps must publish child-safety standards and offer in-app reporting; anonymous chat apps may not target children (from 26 August 2026) | Groups aren't anonymous (named members); publish a short child-safety standards page; don't select children as a target audience | 6 |
| Photo and video permissions | One-off photo access should use the system photo picker | expo-image-picker (task 5.1) with the system photo picker. `android.blockedPermissions` blocks `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_EXTERNAL_STORAGE` and `WRITE_EXTERNAL_STORAGE`; the plugin blocks `RECORD_AUDIO` (checked on the installed dev build: none of these are granted or requested). iOS has a photo-library usage text for older paths. Since 6.1d the photo picker no longer blocks `CAMERA` (the QR scanner needs it; see the camera row). | 0, 5 |
| Camera permission | Ask only when the feature needs it; explain why; the app must keep working if it's refused | Task 6.1d: the camera is used only by the in-app QR scanner for group invites (expo-camera). `CAMERA` is asked at runtime when the person opens Groups → Scan QR code, never earlier. Refused: the scanner explains why and offers to ask again, or the phone's Settings; everything else works, and invites also arrive as links. No microphone: `RECORD_AUDIO` stays blocked (`recordAudioAndroid: false`, the picker's `microphonePermission: false`). iOS camera text: "Grow365 uses the camera only to scan a group’s invite QR code." No microphone text. Nothing is recorded or stored. Data safety / App Privacy: no camera data is collected. | 6 |
| Notification permission | Android 13+ asks at runtime | Asked in context (R9). Built in 5.3: asked only when the person turns the daily reminder on, or accepts Home's one-time offer after their first finished study; never at launch. `POST_NOTIFICATIONS` and `RECEIVE_BOOT_COMPLETED` (to restore the reminder after a restart) come from expo-notifications. `SCHEDULE_EXACT_ALARM` and `USE_EXACT_ALARM` are blocked (Play restricts exact alarms), so Android delivers the reminder best-effort. | 5 |
| Content rating | IARC questionnaire | Answer for user-generated content and messaging | 6 |
| Play Billing | Billing Library 8 or newer required for app updates from 31 August 2026 | Current RevenueCat SDK | 7 |
| App registration | Register app package names in Play Console for developer verification | `net.grow365.app` registered | 6 |
| Subscriptions | Clear offer terms, easy cancellation | RevenueCat paywall disclosures; link to Play subscription management | 7 |

## Before every submission
- [ ] Demo account works on the build being submitted, with content for yesterday, today and tomorrow.
- [ ] Backend (prod Supabase) is live and the content pipeline has studies at least a week ahead.
- [ ] Privacy policy, Terms, support page and deletion web page links all load.
- [ ] Account deletion tested end to end on both platforms with a throwaway account.
- [ ] Report and Block tested on both platforms.
- [ ] Review notes mention: the reader shows the ministry's published Adobe Express study pages; how group moderation works; that subscriptions (if any) unlock past studies.
