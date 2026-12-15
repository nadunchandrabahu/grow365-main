// Links in posts (the human's request, 2026-12-15; SPEC R16). Plain string work, no URL parsing,
// so it behaves the same on Hermes as in tests.

export type FoundLink = { start: number; end: number; url: string };

/** http(s):// then anything up to a space or a quote/angle bracket. */
const LINK = /\bhttps?:\/\/[^\s<>"'“”‘’]+/gi;
/** Sentence punctuation after a link isn't part of it. */
const TRAILING = /[.,;:!?'"’”*_~]+$/;

/** Drops a trailing ) ] or } that has no partner inside the link, and punctuation before it. */
function trimLink(raw: string): string {
  let url = raw;
  for (;;) {
    const before = url;
    url = url.replace(TRAILING, '');
    const last = url.at(-1);
    const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
    if (last !== undefined && last in pairs) {
      const open = url.split(pairs[last] ?? '').length - 1;
      const close = url.split(last).length - 1;
      if (close > open) url = url.slice(0, -1);
    }
    if (url === before) return url;
  }
}

/** Every http(s) link in the text, in order, with where it starts and ends. */
export function findLinks(text: string): FoundLink[] {
  const found: FoundLink[] = [];
  for (const match of text.matchAll(LINK)) {
    const url = trimLink(match[0]);
    // "https://" alone, or a link that was all punctuation.
    if (!/^https?:\/\/[^/?#]+\.[^/?#]+/i.test(url)) continue;
    const start = match.index;
    found.push({ start, end: start + url.length, url });
  }
  return found;
}

export function firstLink(text: string): string | null {
  return findLinks(text)[0]?.url ?? null;
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

/**
 * The video id of a YouTube link (watch, youtu.be, shorts, live, embed), or null. Kept in step
 * with the server's copy in supabase/functions/link-preview/links.ts (same cases in both tests).
 */
export function youtubeVideoId(link: string): string | null {
  const match = /^https?:\/\/([^/?#]+)([^?#]*)(\?[^#]*)?/i.exec(link.trim());
  if (!match) return null;
  const host = (match[1] ?? '').toLowerCase();
  const parts = (match[2] ?? '').split('/').filter((part) => part !== '');
  const query = match[3] ?? '';
  let id: string | null = null;
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    id = parts[0] ?? null;
  } else if (YOUTUBE_HOSTS.has(host)) {
    if (parts[0] === 'watch') id = /[?&]v=([^&]*)/.exec(query)?.[1] ?? null;
    else if (['shorts', 'live', 'embed', 'v'].includes(parts[0] ?? '')) id = parts[1] ?? null;
  }
  return id !== null && YOUTUBE_ID.test(id) ? id : null;
}

/** Whether link-preview will read this link (it takes public https links as written). */
export function isPreviewable(link: string): boolean {
  return link.startsWith('https://');
}

/** The video's thumbnail from YouTube's image server (no fetch of ours needed). */
export function youtubeThumbnail(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}
