/**
 * @jest-environment node
 */
/// <reference types="node" />
import { LEGAL_URLS } from '@/lib/links';

import { checkLinks, PUBLIC_URLS } from '../../scripts/check-links';

// Task 1.6 proof: every public page the app links to answers HTTP 200 on the ministry's host.
type FakeResponse = { status: number; url: string };

function fakeFetch(answers: Record<string, FakeResponse | Error>) {
  return async (url: string): Promise<FakeResponse> => {
    const answer = answers[url];
    if (answer === undefined) throw new Error(`unexpected URL ${url}`);
    if (answer instanceof Error) throw answer;
    return answer;
  };
}

describe('checkLinks', () => {
  it('passes pages that answer 200 on the same host', async () => {
    const url = 'https://www.grow365.net/privacy';
    const results = await checkLinks([url], fakeFetch({ [url]: { status: 200, url } }));
    expect(results).toEqual([{ url, ok: true, detail: '200' }]);
  });

  it('fails missing pages', async () => {
    const url = 'https://www.grow365.net/terms';
    const results = await checkLinks([url], fakeFetch({ [url]: { status: 404, url } }));
    expect(results).toEqual([{ url, ok: false, detail: '404' }]);
  });

  it('fails a page that redirects to another host (e.g. a parked or moved site)', async () => {
    const url = 'https://www.grow365.net/support';
    const results = await checkLinks(
      [url],
      fakeFetch({ [url]: { status: 200, url: 'https://example.com/landing' } }),
    );
    expect(results).toEqual([
      { url, ok: false, detail: '200 but ended on https://example.com/landing' },
    ]);
  });

  it('fails when the request itself fails', async () => {
    const url = 'https://www.grow365.net/child-safety';
    const results = await checkLinks([url], fakeFetch({ [url]: new Error('ENOTFOUND') }));
    expect(results).toEqual([{ url, ok: false, detail: 'request failed: ENOTFOUND' }]);
  });
});

describe('PUBLIC_URLS', () => {
  it('lists exactly the pages the app links to', () => {
    expect([...PUBLIC_URLS].sort()).toEqual(Object.values(LEGAL_URLS).sort());
  });
});
