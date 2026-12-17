#!/usr/bin/env node
// `npm run check:links`: confirms every public page the app links to answers HTTP 200 on the
// ministry's site (task 1.6 proof; run again before each store release). Plain CommonJS so it
// runs with Node directly; types are in check-links.d.ts. Sends nothing but plain GET requests.

// Same list as LEGAL_URLS in src/lib/links.ts (a test keeps them in step).
const PUBLIC_URLS = [
  'https://www.grow365.net/privacy',
  'https://www.grow365.net/terms',
  'https://www.grow365.net/faq',
  'https://www.grow365.net/support',
  'https://www.grow365.net/delete-account',
  'https://www.grow365.net/child-safety',
];

/**
 * @param {string[]} urls
 * @param {(url: string) => Promise<{ status: number, url: string }>} fetchPage follows redirects
 * @returns {Promise<{ url: string, ok: boolean, detail: string }[]>}
 */
async function checkLinks(urls, fetchPage) {
  const results = [];
  for (const url of urls) {
    try {
      const response = await fetchPage(url);
      const sameHost = new URL(response.url).host === new URL(url).host;
      if (response.status === 200 && sameHost) {
        results.push({ url, ok: true, detail: '200' });
      } else if (response.status === 200) {
        results.push({ url, ok: false, detail: `200 but ended on ${response.url}` });
      } else {
        results.push({ url, ok: false, detail: String(response.status) });
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      results.push({ url, ok: false, detail: `request failed: ${reason}` });
    }
  }
  return results;
}

async function main() {
  const results = await checkLinks(PUBLIC_URLS, async (url) => {
    const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000) });
    return { status: response.status, url: response.url };
  });
  for (const result of results) {
    console.log(`${result.ok ? 'OK  ' : 'FAIL'} ${result.detail.padEnd(6)} ${result.url}`);
  }
  const failed = results.filter((result) => !result.ok).length;
  console.log(failed === 0 ? 'All pages load.' : `${failed} of ${results.length} pages failed.`);
  return failed === 0 ? 0 : 1;
}

module.exports = { PUBLIC_URLS, checkLinks };

if (require.main === module) {
  main().then((code) => {
    process.exitCode = code;
  });
}
