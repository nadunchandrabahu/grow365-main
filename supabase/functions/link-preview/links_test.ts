import { assertEquals } from 'jsr:@std/assert@1.0.13';

import { isPublicHostname, publicHttpsUrl, youtubeVideoId } from './links.ts';

Deno.test('public https links pass, with the fragment dropped', () => {
  assertEquals(publicHttpsUrl('https://example.org/a?b=1#top')?.href, 'https://example.org/a?b=1');
  assertEquals(publicHttpsUrl('https://www.example.org:443/')?.href, 'https://www.example.org/');
  assertEquals(publicHttpsUrl('/next', 'https://example.org/a')?.href, 'https://example.org/next');
});

Deno.test('the server never fetches plain http, local or odd addresses', () => {
  for (const link of [
    'http://example.org/',
    'ftp://example.org/',
    'https://localhost/',
    'https://db.localhost/',
    'https://printer.local/',
    'https://intranet/',
    'https://127.0.0.1/',
    'https://169.254.169.254/latest/meta-data',
    'https://[::1]/',
    'https://0x7f000001/',
    'https://2130706433/',
    'https://user:pass@example.org/',
    'https://example.org:8443/',
    'https://kong.internal/',
    'not a link',
    '',
  ]) {
    assertEquals(publicHttpsUrl(link), null, link);
  }
  assertEquals(isPublicHostname('example.org.'), true);
  assertEquals(isPublicHostname('10.0.0.1'), false);
});

// Same cases as src/features/links/__tests__/links.test.ts.
Deno.test('YouTube links give their video id', () => {
  const id = 'dQw4w9WgXcQ';
  for (const link of [
    `https://www.youtube.com/watch?v=${id}`,
    `https://youtube.com/watch?v=${id}&t=42s`,
    `https://m.youtube.com/watch?feature=share&v=${id}`,
    `https://music.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}`,
    `https://youtu.be/${id}?si=abc`,
    `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube.com/live/${id}?feature=shared`,
    `https://www.youtube.com/embed/${id}`,
    `https://www.youtube-nocookie.com/embed/${id}`,
    `http://www.youtube.com/watch?v=${id}`,
  ]) {
    assertEquals(youtubeVideoId(link), id, link);
  }
  for (const link of [
    'https://www.youtube.com/',
    'https://www.youtube.com/@GrowMinistries',
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/playlist?list=PL123',
    `https://notyoutube.com/watch?v=${id}`,
    `https://youtube.com.evil.example/watch?v=${id}`,
    'https://example.org/',
  ]) {
    assertEquals(youtubeVideoId(link), null, link);
  }
});
