import { findLinks, firstLink, isPreviewable, youtubeVideoId } from '@/features/links/lib/links';

// Links in posts (the human's request, 2026-12-15): tappable in every group; in Lou's updates the
// first one also shows a YouTube player or a page preview.

describe('findLinks', () => {
  it('finds http and https links with where they are', () => {
    const text = 'Watch https://youtu.be/dQw4w9WgXcQ and read http://example.org/a?b=1 today';
    expect(findLinks(text)).toEqual([
      { start: 6, end: 34, url: 'https://youtu.be/dQw4w9WgXcQ' },
      { start: 44, end: 68, url: 'http://example.org/a?b=1' },
    ]);
  });

  it('leaves sentence punctuation and quotes outside the link', () => {
    expect(findLinks('See https://example.org/news.').map((l) => l.url)).toEqual([
      'https://example.org/news',
    ]);
    expect(
      findLinks('(https://example.org/a), “https://example.org/b”!').map((l) => l.url),
    ).toEqual(['https://example.org/a', 'https://example.org/b']);
    expect(findLinks('https://example.org/x?y=1;').map((l) => l.url)).toEqual([
      'https://example.org/x?y=1',
    ]);
  });

  it('keeps a closing bracket that belongs to the link', () => {
    expect(findLinks('https://en.wikipedia.org/wiki/Psalm_(book)').map((l) => l.url)).toEqual([
      'https://en.wikipedia.org/wiki/Psalm_(book)',
    ]);
  });

  it('ignores text that only looks like a link', () => {
    expect(findLinks('www.example.org and grow365.net and https:// and mailto:a@b.co')).toEqual([]);
    expect(findLinks('')).toEqual([]);
  });

  it('firstLink is the first one, or null', () => {
    expect(firstLink('a https://a.org b https://b.org')).toBe('https://a.org');
    expect(firstLink('no links here')).toBeNull();
  });
});

// Same cases as supabase/functions/link-preview/links_test.ts.
describe('youtubeVideoId', () => {
  const id = 'dQw4w9WgXcQ';
  it.each([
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
  ])('%s is a video', (link) => {
    expect(youtubeVideoId(link)).toBe(id);
  });

  it.each([
    'https://www.youtube.com/',
    'https://www.youtube.com/@GrowMinistries',
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/playlist?list=PL123',
    `https://notyoutube.com/watch?v=${id}`,
    `https://youtube.com.evil.example/watch?v=${id}`,
    'https://example.org/',
  ])('%s is not', (link) => {
    expect(youtubeVideoId(link)).toBeNull();
  });
});

describe('isPreviewable', () => {
  it('only https links get a page preview (the server reads only those)', () => {
    expect(isPreviewable('https://example.org/a')).toBe(true);
    expect(isPreviewable('http://example.org/a')).toBe(false);
    expect(isPreviewable('HTTPS://example.org/a')).toBe(false);
  });
});
