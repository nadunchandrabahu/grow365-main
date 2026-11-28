import { assertEquals } from 'jsr:@std/assert@1.0.13';

import { extractOgImage } from './og.ts';

const PAGE = 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh';
const IMAGE = `${PAGE}/resources/1794782073725?asset_id=rendition`;

async function fixture(name: string) {
  return await Deno.readTextFile(new URL(`./fixtures/${name}`, import.meta.url));
}

Deno.test('finds og:image in the saved sample page (property= form)', async () => {
  assertEquals(extractOgImage(await fixture('sample-page.property.html'), PAGE), IMAGE);
});

Deno.test('finds og:image in the name= form with content= first', async () => {
  assertEquals(extractOgImage(await fixture('sample-page.name.html'), PAGE), IMAGE);
});

Deno.test('handles single quotes, extra attributes, case and &amp;', () => {
  const html = `<HEAD><Meta data-x='1' CONTENT='https://cdn.example.com/a.jpg?w=1&amp;h=2' Property='OG:Image' /></HEAD>`;
  assertEquals(extractOgImage(html, PAGE), 'https://cdn.example.com/a.jpg?w=1&h=2');
});

Deno.test('resolves a relative og:image against the page', () => {
  const html = '<meta property="og:image" content="/webpage/x/resources/1?asset_id=rendition">';
  assertEquals(
    extractOgImage(html, PAGE),
    'https://new.express.adobe.com/webpage/x/resources/1?asset_id=rendition',
  );
});

Deno.test('ignores og:image:width and similar tags, and takes the first og:image', () => {
  const html = [
    '<meta property="og:image:width" content="1024">',
    '<meta property="og:image" content="https://a.example.com/first.jpg">',
    '<meta property="og:image" content="https://a.example.com/second.jpg">',
  ].join('');
  assertEquals(extractOgImage(html, PAGE), 'https://a.example.com/first.jpg');
});

Deno.test('falls back to twitter:image when there is no og:image', () => {
  const html = '<meta name="twitter:image:src" content="https://a.example.com/tw.jpg">';
  assertEquals(extractOgImage(html, PAGE), 'https://a.example.com/tw.jpg');
});

Deno.test('returns null when there is no usable image', () => {
  assertEquals(extractOgImage('<html><head><title>x</title></head></html>', PAGE), null);
  assertEquals(extractOgImage('<meta property="og:image" content="">', PAGE), null);
  // Only https images are copied.
  assertEquals(
    extractOgImage('<meta property="og:image" content="http://a.example.com/x.jpg">', PAGE),
    null,
  );
  assertEquals(
    extractOgImage('<meta property="og:image" content="data:image/png;base64,AAAA">', PAGE),
    null,
  );
});

Deno.test(
  'never returns an image on a local or IP-literal host (no server-side request forgery)',
  () => {
    for (const content of [
      'https://localhost/x.jpg',
      'https://127.0.0.1/x.jpg',
      'https://10.0.0.5/x.jpg',
      'https://169.254.169.254/latest/meta-data',
      'https://[::1]/x.jpg',
      'https://internal/x.jpg',
    ]) {
      assertEquals(
        extractOgImage(`<meta property="og:image" content="${content}">`, PAGE),
        null,
        content,
      );
    }
  },
);
