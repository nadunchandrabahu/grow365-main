// What a web page says about itself, for a link preview card (SPEC R16, 2026-12-15): Open Graph
// tags first, then Twitter's, then the plain <title> and meta description. Attributes can come in
// any order and with either quote. Only https pictures on public hosts are kept.

import { publicHttpsUrl } from './links.ts';

export type PageMeta = {
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  siteName: string | null;
};

export const LIMITS = { title: 300, description: 600, siteName: 100 } as const;

const META_TAG = /<meta\b[^>]*>/gi;
const TITLE_TAG = /<title\b[^>]*>([\s\S]*?)<\/title>/i;
const ATTRIBUTE = /([a-zA-Z_:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g;

const NAMED: Record<string, string> = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
};

export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith('#')) {
      const code =
        name[1] === 'x' || name[1] === 'X'
          ? parseInt(name.slice(2), 16)
          : parseInt(name.slice(1), 10);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    return NAMED[name.toLowerCase()] ?? whole;
  });
}

/** Decoded, on one line, no control characters, cut to `max` characters with "…"; null if empty. */
export function cleanText(value: string | undefined, max: number): string | null {
  if (value === undefined) return null;
  // deno-lint-ignore no-control-regex
  const text = decodeEntities(value)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (text === '') return null;
  const chars = Array.from(text);
  return chars.length <= max
    ? text
    : `${chars
        .slice(0, max - 1)
        .join('')
        .trimEnd()}…`;
}

function attributes(tag: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of tag.matchAll(ATTRIBUTE)) {
    const name = match[1]?.toLowerCase();
    const value = match[3] ?? match[4] ?? match[5] ?? '';
    if (name && !found.has(name)) found.set(name, value);
  }
  return found;
}

/** The page's <meta> tags by property or name (lower case), first one wins, content as written. */
export function metaTags(html: string): Map<string, string> {
  const tags = new Map<string, string>();
  for (const tag of html.match(META_TAG) ?? []) {
    const attrs = attributes(tag);
    const key = (attrs.get('property') ?? attrs.get('name') ?? '').toLowerCase();
    const content = attrs.get('content');
    if (key !== '' && content !== undefined && !tags.has(key)) tags.set(key, content);
  }
  return tags;
}

export function extractPageMeta(html: string, pageUrl: string): PageMeta {
  const tags = metaTags(html);
  const first = (keys: string[]) => keys.map((key) => tags.get(key)).find((v) => v?.trim());

  let imageUrl: string | null = null;
  for (const key of [
    'og:image:secure_url',
    'og:image',
    'og:image:url',
    'twitter:image',
    'twitter:image:src',
  ]) {
    const content = tags.get(key);
    if (content === undefined) continue;
    const url = publicHttpsUrl(decodeEntities(content), pageUrl);
    if (url !== null && url.href.length <= 2048) {
      imageUrl = url.href;
      break;
    }
  }

  return {
    title: cleanText(
      first(['og:title', 'twitter:title']) ?? html.match(TITLE_TAG)?.[1],
      LIMITS.title,
    ),
    description: cleanText(
      first(['og:description', 'twitter:description', 'description']),
      LIMITS.description,
    ),
    imageUrl,
    siteName: cleanText(first(['og:site_name', 'application-name']), LIMITS.siteName),
  };
}
