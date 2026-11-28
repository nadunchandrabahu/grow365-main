# Grow365 public pages (task 1.6): drafts for the ministry

**Status: DRAFTS for the ministry to review, edit and approve. Not legal advice.** Written by the developer from what the app actually does (SPEC §3–§6). Have someone qualified review them before release, especially the Privacy Policy and Terms.

The app, the store listings and `npm run check:links` expect these pages on the ministry's Wix site at these exact addresses:

| Page | Address | Draft | Needed for |
|---|---|---|---|
| Privacy Policy | https://www.grow365.net/privacy | [privacy.md](privacy.md) | Sign-up, Profile, both stores |
| Terms of Use | https://www.grow365.net/terms | [terms.md](terms.md) | Sign-up (accepted there), Profile, Apple 1.2 |
| Help and contact | https://www.grow365.net/support | [support.md](support.md) | Profile, both store listings (support URL) |
| Delete your account | https://www.grow365.net/delete-account | [delete-account.md](delete-account.md) | Google Play (deletion without the app) |
| Child safety standards | https://www.grow365.net/child-safety | [child-safety.md](child-safety.md) | Google Play (apps with user messaging) |

## Before publishing: fill in the placeholders
Search each draft for `[[`. Each one is something only the ministry can supply:
- `[[LEGAL NAME]]` and `[[POSTAL ADDRESS]]`: the ministry's registered name and address.
- `[[COUNTRY / STATE]]`: the law that governs the Terms.
- `[[EFFECTIVE DATE]]`: the date the page goes live.
- `[[SERVER REGION]]`: where the production database runs (planned: United States, task 6.5).

Also confirm that **support@grow365.net** exists and that someone reads it: the stores test it, and reports must be answered within 24 hours.

## Publishing on Wix
1. In the Wix editor, add a blank page for each row above.
2. Set each page's URL slug exactly (Page settings → SEO basics → URL slug): `privacy`, `terms`, `support`, `delete-account`, `child-safety`.
3. Paste the text, keeping the headings. Hiding the pages from the site menu is fine; they only need to be reachable by link. A footer link to Privacy and Terms is good practice.
4. Publish the site.
5. Tell the developer. They run `npm run check:links`, which must print `All pages load.`, then tick task 1.6.

Wix's free plans add their own cookie banner and branding; that's fine for these pages.

## Keeping them true
These drafts describe the app as built in Phases 1–5. Update the Privacy Policy before shipping any change to what's collected or who processes it, for example:
- crash reporting (6.3);
- Sign in with Apple or Google (6.1);
- subscriptions through RevenueCat (Phase 7).

The App Store privacy labels and Google's Data safety form (6.4) must match the Privacy Policy.
