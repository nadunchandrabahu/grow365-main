import { LEGAL_PAGES } from '@/features/legal/pages.generated';
import type { LegalPage, LegalSlug } from '@/features/legal/lib/types';

/** The pages, in the order the app lists them. */
export const LEGAL_SLUGS: readonly LegalSlug[] = [
  'privacy',
  'terms',
  'faq',
  'support',
  'delete-account',
  'child-safety',
];

/** Pages with at least this many sections show "On this page" (as on the website). */
export const CONTENTS_MIN_SECTIONS = 5;

export function isLegalSlug(value: unknown): value is LegalSlug {
  return typeof value === 'string' && (LEGAL_SLUGS as readonly string[]).includes(value);
}

/** The in-app route of a page (`/legal/privacy`), for `router.push`. */
export function legalPath(slug: LegalSlug) {
  return { pathname: '/legal/[page]', params: { page: slug } } as const;
}

/** The page for a route parameter, or null for anything that isn't one of ours. */
export function findLegalPage(slug: unknown): LegalPage | null {
  if (!isLegalSlug(slug)) return null;
  return LEGAL_PAGES.find((page) => page.slug === slug) ?? null;
}

/** The page's ## sections, for "On this page". */
export function legalSections(page: LegalPage): { id: string; text: string }[] {
  return page.blocks.flatMap((block) =>
    block.type === 'heading' && block.level === 2 ? [{ id: block.id, text: block.text }] : [],
  );
}

export type LegalLinkTarget =
  | { kind: 'page'; slug: LegalSlug }
  | { kind: 'web'; url: string }
  | { kind: 'email'; url: string };

/**
 * Where a link in a page goes: another page in the app, a web page (the in-app browser) or an
 * email address (the mail app). Anything else is ignored; the build already refuses it.
 */
export function legalLinkTarget(href: string): LegalLinkTarget | null {
  if (isLegalSlug(href)) return { kind: 'page', slug: href };
  if (/^https:\/\//i.test(href)) return { kind: 'web', url: href };
  if (/^mailto:/i.test(href)) return { kind: 'email', url: href };
  return null;
}
