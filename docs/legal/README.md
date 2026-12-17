# Grow365 legal and support pages (task 1.6)

**Status: DRAFTS for the ministry to review, edit and approve. Not legal advice.** Written by the developer from what the app actually does (SPEC §3–§6, DECISIONS D16, D18, D19), last brought up to date on 2026-12-17. Have someone qualified review them before release, especially the Privacy Policy and Terms of Use.

## One source, two places
Each page is written once, in Markdown, in this folder. `npm run legal:build` turns them into:
- **The app's built-in pages** (`src/features/legal/pages.generated.ts`). Profile (Privacy Policy, Terms of Use, Frequently asked questions, Help and contact), Sign up and Finish sign-up open them at `/legal/<page>`, signed in or out, offline, and in every build (development, preview and store). The app doesn't need the website for them.
- **Standalone web pages** (`site/<page>.html`) for the ministry's website: the same text, styled in the brand colours and Lexend, light and dark, readable on phones. Open one in a browser to preview it.

Edit the `.md` files, then run `npm run legal:build`. A unit test fails if the built files no longer match the Markdown.

**Word copies for the ministry** (the human's request, 2026-12-17): `Grow365 Privacy Policy.docx`, `Grow365 Terms of Use.docx`, `Grow365 FAQ.docx` (added the same day) and `Grow365 Help and contact.docx`, made from the same Markdown on 2026-12-17, with the gaps highlighted in yellow and a "draft, not legal advice" line at the top. Links to other pages point to their website addresses. They're snapshots: if the ministry edits a Word copy, copy the changes back into the `.md` file (the source), then ask Claude to make new Word copies.

| Page | Markdown | Website address | Needed for |
|---|---|---|---|
| Privacy Policy | [privacy.md](privacy.md) | https://www.grow365.net/privacy | Sign-up, Profile, both stores |
| Terms of Use | [terms.md](terms.md) | https://www.grow365.net/terms | Sign-up (accepted there), Profile, Apple 1.2 |
| Frequently asked questions | [faq.md](faq.md) | https://www.grow365.net/faq | Profile (added 2026-12-17; the questions moved here from Help and contact) |
| Help and contact | [support.md](support.md) | https://www.grow365.net/support | Profile, both store listings (support URL) |
| Delete your account | [delete-account.md](delete-account.md) | https://www.grow365.net/delete-account | Google Play (deletion without the app) |
| Child Safety Standards | [child-safety.md](child-safety.md) | https://www.grow365.net/child-safety | Google Play (apps with user messaging) |

### The Markdown the build accepts
A small, strict subset, so a typo fails the build instead of reaching the app:
- Front matter between `---` lines: `title:`, `description:` and, for dated pages, `effective:`.
- `> text`: the "In short" box, once, before anything else.
- `## Section` (listed under "On this page" when a page has five or more) and `### Sub-heading`.
- `- item` lists (continue an item on the next line indented by two spaces).
- `**bold**`, links `[text](privacy)` to another page, `[text](https://…)` and `[text](mailto:…)`.
- `[[…]]` marks something the ministry still has to supply. It shows highlighted, in the app and on the website.

## Before release: fill in the gaps
The human chose (2026-12-17) to show these as marked gaps until the ministry supplies them. Search the `.md` files for `[[`:
- `[[legal name to be confirmed]]` and `[[postal address to be confirmed]]`: the ministry's registered name and address.
- `[[governing law to be confirmed]]`: the country or state whose law governs the Terms.
- `[[date to be confirmed]]`: the date the pages take effect.

Also confirm:
- **support@grow365.net** exists and someone reads it. The stores test it, the pages promise a reply within a week, and reports must be reviewed within 24 hours.
- The production database's region (the pages say the United States, as planned in task 6.5).
- Sentry's project settings keep crash reports no longer than 90 days, and Supabase's plan keeps logs and backups no longer than 7 days (the Pro plan does), as the pages say.

## Publishing on the website (later)
1. In the Wix editor, add a blank page for each row above, with the URL slug exactly as shown: `privacy`, `terms`, `faq`, `support`, `delete-account`, `child-safety` (Page settings → SEO basics → URL slug).
2. Paste the text, keeping the headings, or embed the matching `site/<page>.html` (an HTML embed, or the page hosted elsewhere and linked). Links between the generated pages point to `<page>.html`; on the website they should point to the slugs above.
3. Publish the site, then run `npm run check:links`, which must print `All pages load.`, and tick task 1.6.

## Keeping them true
Update these pages before shipping any change to what's collected or who processes it, such as subscriptions through RevenueCat (Phase 7) or a new kind of post or video. The App Store privacy labels and Google's Data safety form (task 6.4) must match the Privacy Policy.
