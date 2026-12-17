import { LEGAL_URLS, SUPPORT_EMAIL } from '@/lib/links';

// Task 1.6: the pages live on the ministry's Wix site. www is the canonical host (grow365.net
// redirects there), and these exact paths are what the ministry publishes (docs/legal/README.md).
describe('public links', () => {
  it('points every page at the ministry site on https', () => {
    expect(LEGAL_URLS).toEqual({
      privacy: 'https://www.grow365.net/privacy',
      terms: 'https://www.grow365.net/terms',
      faq: 'https://www.grow365.net/faq',
      support: 'https://www.grow365.net/support',
      deleteAccount: 'https://www.grow365.net/delete-account',
      childSafety: 'https://www.grow365.net/child-safety',
    });
  });

  it('uses the confirmed support address (SPEC §12 Q7)', () => {
    expect(SUPPORT_EMAIL).toBe('support@grow365.net');
  });
});
