/**
 * Public web pages the app links to (task 1.6). They live on the ministry's Wix site at these
 * exact paths (docs/legal/README.md); www is the canonical host, so links skip the redirect.
 * `npm run check:links` confirms each one answers HTTP 200 (scripts/check-links.js keeps the
 * same list; a test keeps them in step).
 */
export const LEGAL_URLS = {
  privacy: 'https://www.grow365.net/privacy',
  terms: 'https://www.grow365.net/terms',
  support: 'https://www.grow365.net/support',
  /** Google Play: ask for deletion without the app (R10, task 6.4). */
  deleteAccount: 'https://www.grow365.net/delete-account',
  /** Google Play: child-safety standards for apps with user messaging (task 6.4). */
  childSafety: 'https://www.grow365.net/child-safety',
} as const;

/** Confirmed by the ministry 2026-11-28 (SPEC §12 Q7); also `app_config.support_email`. */
export const SUPPORT_EMAIL = 'support@grow365.net';
