import { assertEquals } from 'jsr:@std/assert@1.0.13';

import { cleanText, decodeEntities, extractPageMeta } from './meta.ts';

const PAGE = 'https://www.example.org/news/easter';

Deno.test('Open Graph tags give the card, in any attribute order and quote', () => {
  const html = `<html><head>
    <title>Ignored when og:title is there</title>
    <meta content="Easter at Grow &amp; Go" property="og:title">
    <meta property='og:description' content='Join us on Sunday&#8212;everyone&#x2019;s welcome.'>
    <meta property="og:image" content="/img/easter.jpg">
    <meta property="og:site_name" content="Grow Ministries">
  </head></html>`;
  assertEquals(extractPageMeta(html, PAGE), {
    title: 'Easter at Grow & Go',
    description: 'Join us on Sunday—everyone’s welcome.',
    imageUrl: 'https://www.example.org/img/easter.jpg',
    siteName: 'Grow Ministries',
  });
});

Deno.test('without Open Graph: Twitter tags, then <title> and the meta description', () => {
  assertEquals(
    extractPageMeta(
      `<meta name="twitter:title" content="From Twitter"><meta name="twitter:image" content="https://cdn.example.org/t.png">`,
      PAGE,
    ),
    {
      title: 'From Twitter',
      description: null,
      imageUrl: 'https://cdn.example.org/t.png',
      siteName: null,
    },
  );
  assertEquals(
    extractPageMeta(
      `<title>
        A plain   page
      </title><meta name="description" content="Just words.">`,
      PAGE,
    ),
    { title: 'A plain page', description: 'Just words.', imageUrl: null, siteName: null },
  );
});

Deno.test('pictures must be public https', () => {
  for (const image of [
    'http://example.org/a.jpg',
    'https://127.0.0.1/a.jpg',
    'https://localhost/a.jpg',
    'data:image/png;base64,AAAA',
  ]) {
    assertEquals(
      extractPageMeta(
        `<meta property="og:title" content="T"><meta property="og:image" content="${image}">`,
        PAGE,
      ).imageUrl,
      null,
      image,
    );
  }
  // A bad first choice falls through to the next.
  assertEquals(
    extractPageMeta(
      `<meta property="og:image" content="http://example.org/a.jpg"><meta name="twitter:image" content="https://example.org/b.jpg">`,
      PAGE,
    ).imageUrl,
    'https://example.org/b.jpg',
  );
});

Deno.test('a page that says nothing gives nothing', () => {
  assertEquals(extractPageMeta('<html><body>Hi</body></html>', PAGE), {
    title: null,
    description: null,
    imageUrl: null,
    siteName: null,
  });
  assertEquals(extractPageMeta('<meta property="og:title" content="   ">', PAGE).title, null);
});

Deno.test('text is decoded, put on one line and cut with an ellipsis', () => {
  assertEquals(decodeEntities('&lt;b&gt; &quot;x&quot; &unknown; &#0;'), '<b> "x" &unknown; &#0;');
  assertEquals(cleanText('a\n\tb\u0007c', 50), 'a b c');
  assertEquals(cleanText('abcdefghij', 5), 'abcd…');
  assertEquals(cleanText('🙏🙏🙏🙏🙏🙏', 4), '🙏🙏🙏…');
  assertEquals(cleanText(undefined, 5), null);
});
