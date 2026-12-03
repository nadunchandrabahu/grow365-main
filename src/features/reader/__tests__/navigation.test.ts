import { decideNavigation, isMessageFromStudy } from '@/features/reader/lib/navigation';

// The sample study (PLAN 0.7). Links below were taken from its published HTML on 2026-11-22.
const STUDY = 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh';

function top(url: string) {
  return decideNavigation(STUDY, { url, isTopFrame: true });
}

describe('decideNavigation: the study itself loads in the reader', () => {
  it.each([
    STUDY,
    `${STUDY}/`,
    `${STUDY}?page-mode=static`,
    `${STUDY}#section-2`,
    `${STUDY}?page-mode=static#top`,
  ])('loads %s', (url) => {
    expect(top(url)).toEqual({ action: 'load' });
  });

  it('treats a missing isTopFrame (Android) as the main frame', () => {
    expect(decideNavigation(STUDY, { url: `${STUDY}?page-mode=static` })).toEqual({
      action: 'load',
    });
  });

  it('also loads when the study URL itself is the static one', () => {
    expect(decideNavigation(`${STUDY}?page-mode=static`, { url: STUDY })).toEqual({
      action: 'load',
    });
  });
});

describe('decideNavigation: everything else leaves the reader', () => {
  it.each([
    // Social links on the sample page
    'http://twitter.com/Grow365net',
    'https://www.facebook.com/Grow365net/?modal=admin_todo_tour',
    'https://www.instagram.com/grow365net/',
    // Adobe legal links on the sample page
    'http://www.adobe.com/go/privacy',
    'http://www.adobe.com/legal/terms.html',
    // Same origin but another path: asset downloads and other Express pages
    'https://new.express.adobe.com/webpage/elcHmRtsp0EJh/resources/5ef2c62c-c719-468f-acf0-306d4c7420f9?asset_id=5ef2c62c-c719-468f-acf0-306d4c7420f9',
    'https://new.express.adobe.com/webpage/SomeOtherPage1',
  ])('opens %s in the system browser', (url) => {
    expect(top(url)).toEqual({ action: 'open-external', url });
  });

  it('does not load other query parameters inside the reader', () => {
    const url = `${STUDY}?page-mode=edit`;
    expect(top(url)).toEqual({ action: 'open-external', url });
    expect(top(`${STUDY}?utm_source=x`)).toEqual({
      action: 'open-external',
      url: `${STUDY}?utm_source=x`,
    });
  });

  it('does not load the study over plain http inside the reader', () => {
    const url = 'http://new.express.adobe.com/webpage/elcHmRtsp0EJh';
    expect(top(url)).toEqual({ action: 'open-external', url });
  });

  it('strips user info from links such as the malformed http://grow@grow365.net/', () => {
    expect(top('http://grow@grow365.net/')).toEqual({
      action: 'open-external',
      url: 'http://grow365.net/',
    });
    expect(top('https://user:pass@example.com/path?q=1')).toEqual({
      action: 'open-external',
      url: 'https://example.com/path?q=1',
    });
  });

  it.each(['mailto:grow@grow365.net', 'tel:+61400000000'])('hands %s to the OS', (url) => {
    expect(top(url)).toEqual({ action: 'open-external', url });
  });
});

describe('decideNavigation: blocked outright', () => {
  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/hosts',
    'intent://scan/#Intent;scheme=zxing;end',
    'about:blank',
    'blob:https://new.express.adobe.com/1234',
  ])('blocks %s', (url) => {
    expect(top(url)).toEqual({ action: 'block', reason: 'unsupported-scheme' });
  });

  it('blocks URLs that do not parse', () => {
    expect(top('not a url')).toEqual({ action: 'block', reason: 'invalid-url' });
    expect(top('')).toEqual({ action: 'block', reason: 'invalid-url' });
  });
});

describe('decideNavigation: frames inside the page (iOS reports these)', () => {
  it('lets https frames, such as Adobe analytics, load inside the page', () => {
    expect(
      decideNavigation(STUDY, { url: 'https://assets.adobedtm.com/frame.html', isTopFrame: false }),
    ).toEqual({ action: 'load' });
  });

  it('lets blank frames load', () => {
    expect(decideNavigation(STUDY, { url: 'about:blank', isTopFrame: false })).toEqual({
      action: 'load',
    });
  });

  it('never opens a frame in the system browser, and blocks insecure ones', () => {
    expect(
      decideNavigation(STUDY, { url: 'http://tracker.example/frame', isTopFrame: false }),
    ).toEqual({ action: 'block', reason: 'insecure-frame' });
    expect(decideNavigation(STUDY, { url: 'javascript:void(0)', isTopFrame: false })).toEqual({
      action: 'block',
      reason: 'insecure-frame',
    });
  });
});

// 2026-12-04: on Android the WebView names a message's sender by its origin alone, so taps (and
// the first-content signal) were dropped there.
describe('isMessageFromStudy', () => {
  it('accepts the study page, as iOS reports it', () => {
    expect(isMessageFromStudy(STUDY, STUDY)).toBe(true);
    expect(isMessageFromStudy(STUDY, `${STUDY}#part-2`)).toBe(true);
  });

  it('accepts the study’s origin alone, as Android reports it', () => {
    expect(isMessageFromStudy(STUDY, 'https://new.express.adobe.com')).toBe(true);
    expect(isMessageFromStudy(STUDY, 'https://new.express.adobe.com/')).toBe(true);
  });

  it('refuses other sites, other pages, plain http and blank or error pages', () => {
    for (const sender of [
      'https://evil.example',
      'https://evil.example/webpage/elcHmRtsp0EJh',
      'https://new.express.adobe.com/webpage/other',
      'https://new.express.adobe.com/?next=elsewhere',
      'http://new.express.adobe.com',
      'https://user@new.express.adobe.com',
      'https://express.adobe.com',
      'about:blank',
      'data:text/html,hi',
      '',
    ]) {
      expect({ sender, ok: isMessageFromStudy(STUDY, sender) }).toEqual({ sender, ok: false });
    }
  });
});
