// Finds a study page's preview image (SPEC R11). Adobe Express pages carry
// <meta property="og:image" content="…">; some pages and tools write name= instead, and
// attributes can come in any order. Falls back to twitter:image. Only https URLs are returned.

const META_TAG = /<meta\b[^>]*>/gi;
const ATTRIBUTE = /([a-zA-Z_:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g;

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function attributes(tag: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of tag.matchAll(ATTRIBUTE)) {
    const name = match[1]?.toLowerCase();
    const value = match[3] ?? match[4] ?? match[5] ?? '';
    if (name && !found.has(name)) found.set(name, decodeEntities(value));
  }
  return found;
}

/**
 * The image URL comes from a third-party page, so never fetch a local or internal address:
 * reject IP literals, localhost and single-label names (no dot).
 */
function isPublicHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host.startsWith('[') || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false;
  if (host === 'localhost' || host.endsWith('.localhost') || !host.includes('.')) return false;
  return true;
}

function toHttpsUrl(content: string, pageUrl: string): string | null {
  if (content.trim() === '') return null;
  try {
    const url = new URL(content.trim(), pageUrl);
    return url.protocol === 'https:' && isPublicHostname(url.hostname) ? url.toString() : null;
  } catch {
    return null;
  }
}

export function extractOgImage(html: string, pageUrl: string): string | null {
  const candidates = new Map<string, string>();
  for (const tag of html.match(META_TAG) ?? []) {
    const attrs = attributes(tag);
    const key = (attrs.get('property') ?? attrs.get('name') ?? '').toLowerCase();
    const content = attrs.get('content');
    if (content !== undefined && !candidates.has(key)) candidates.set(key, content);
  }
  for (const key of [
    'og:image',
    'og:image:secure_url',
    'og:image:url',
    'twitter:image',
    'twitter:image:src',
  ]) {
    const content = candidates.get(key);
    if (content === undefined) continue;
    const url = toHttpsUrl(content, pageUrl);
    if (url !== null) return url;
  }
  return null;
}
