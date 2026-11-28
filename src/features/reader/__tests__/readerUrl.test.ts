import { decideNavigation } from '@/features/reader/lib/navigation';
import { readerUrl } from '@/features/reader/lib/readerUrl';

// Task 2.5, SPEC §7: the study's express_url, plus ?page-mode=static in static mode.
const STUDY = 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh';

describe('readerUrl', () => {
  it('loads the page as published in page mode', () => {
    expect(readerUrl(STUDY, 'page')).toBe(STUDY);
  });

  it('adds page-mode=static in static mode', () => {
    expect(readerUrl(STUDY, 'static')).toBe(`${STUDY}?page-mode=static`);
  });

  it('treats an unknown mode as page mode', () => {
    expect(readerUrl(STUDY, 'something-new')).toBe(STUDY);
  });

  it('builds URLs the navigation allowlist lets load', () => {
    for (const mode of ['page', 'static']) {
      expect(decideNavigation(STUDY, { url: readerUrl(STUDY, mode) })).toEqual({ action: 'load' });
    }
  });
});
