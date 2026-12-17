/**
 * The legal pages built into the app (Privacy Policy, Terms of Use, Help and contact, Delete your
 * account, Child Safety Standards). Written in docs/legal/*.md and turned into
 * `pages.generated.ts` by `npm run legal:build` (scripts/legal-pages.js).
 */

/** The pages, by their address on the ministry's website (www.grow365.net/<slug>). */
export type LegalSlug = 'privacy' | 'terms' | 'faq' | 'support' | 'delete-account' | 'child-safety';

/**
 * A run of text. `strong` is bold; `gap` marks something the ministry still has to confirm
 * (its legal name, address, governing law, the date the pages take effect); `href` is another
 * page's slug, an https address or a mailto: address.
 */
export type LegalSpan = { text: string; strong?: true; gap?: true; href?: string };

export type LegalBlock =
  | { type: 'heading'; level: 2 | 3; id: string; text: string }
  | { type: 'paragraph'; spans: LegalSpan[] }
  | { type: 'list'; items: LegalSpan[][] };

export type LegalPage = {
  slug: string;
  title: string;
  description: string;
  /** "Effective <date>", or null for pages without one (Help, Delete your account). */
  effective: LegalSpan[] | null;
  /** The "In short" box at the top. */
  summary: LegalSpan[] | null;
  blocks: LegalBlock[];
};
