// Which links link-preview may read (SPEC R16, 2026-12-15). The page comes from a link a poster
// typed, so the server only ever fetches public https addresses: no IP literals, localhost,
// single-label or local names, other ports, or user:password@ links. Redirects are checked hop by
// hop with the same rule (handler.ts).

const LOCAL_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa', '.lan'];

export function isPublicHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (host === '' || host.startsWith('[') || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false;
  if (/^[0-9.]+$/.test(host) || /^0x/i.test(host)) return false;
  if (host === 'localhost' || !host.includes('.')) return false;
  return !LOCAL_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

/** The link as a URL the server may fetch, or null. Drops the #fragment. */
export function publicHttpsUrl(raw: string, base?: string): URL | null {
  let url: URL;
  try {
    url = base === undefined ? new URL(raw.trim()) : new URL(raw.trim(), base);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') return null;
  if (url.port !== '' && url.port !== '443') return null;
  if (!isPublicHostname(url.hostname)) return null;
  url.hash = '';
  return url;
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
 * with the app's copy in src/features/links/lib/links.ts (same cases in both tests).
 */
export function youtubeVideoId(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split('/').filter((part) => part !== '');
  let id: string | null = null;
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    id = parts[0] ?? null;
  } else if (YOUTUBE_HOSTS.has(host)) {
    if (parts[0] === 'watch') id = url.searchParams.get('v');
    else if (['shorts', 'live', 'embed', 'v'].includes(parts[0] ?? '')) id = parts[1] ?? null;
  }
  return id !== null && YOUTUBE_ID.test(id) ? id : null;
}

const FACEBOOK_HOSTS = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'web.facebook.com',
  'mbasic.facebook.com',
  'touch.facebook.com',
  'fb.watch',
  'www.fb.watch',
]);
const FACEBOOK_ID = /^[0-9]{1,30}$/;

function parsed(raw: string): URL | null {
  try {
    return new URL(raw.trim());
  } catch {
    return null;
  }
}

/** Whether the link is on Facebook (its own sites and the fb.watch short links). */
export function isFacebookHost(raw: string): boolean {
  const url = parsed(raw);
  return (
    url !== null && url.protocol === 'https:' && FACEBOOK_HOSTS.has(url.hostname.toLowerCase())
  );
}

/**
 * The numeric id of a Facebook video link, once it's in a form that names the video (2026-12-15):
 * /reel/<id>, /reels/<id>, /<page>/videos/[<slug>/]<id>, /watch/?v=<id>, /watch/live/?v=<id> and
 * /video.php?v=<id>. Share links (/share/r/…, /share/v/…) and fb.watch links name no video until
 * they redirect; null for them and for anything else.
 */
export function facebookVideoId(raw: string): string | null {
  const url = parsed(raw);
  if (
    url === null ||
    !isFacebookHost(url.href) ||
    url.hostname.toLowerCase().endsWith('fb.watch')
  ) {
    return null;
  }
  const parts = url.pathname.split('/').filter((part) => part !== '');
  let id: string | null = null;
  if ((parts[0] === 'reel' || parts[0] === 'reels') && parts.length === 2) id = parts[1] ?? null;
  else if (parts[0] === 'watch' || parts[0] === 'video.php') id = url.searchParams.get('v');
  else if (parts.length >= 3 && parts[1] === 'videos') id = parts.at(-1) ?? null;
  return id !== null && FACEBOOK_ID.test(id) ? id : null;
}

/**
 * Whether a Facebook link may lead to a video: one that names it, a share link for a reel or a
 * video, or an fb.watch link. Other Facebook links (posts, pages, photos) get a page card.
 */
export function mayBeFacebookVideo(raw: string): boolean {
  if (facebookVideoId(raw) !== null) return true;
  const url = parsed(raw);
  if (url === null || !isFacebookHost(url.href)) return false;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split('/').filter((part) => part !== '');
  if (host.endsWith('fb.watch')) return parts.length === 1;
  return parts[0] === 'share' && (parts[1] === 'r' || parts[1] === 'v') && parts.length === 3;
}

/** Facebook's watch address for a video id: the form its embedded player takes as href. */
export function facebookWatchUrl(id: string): string {
  return `https://www.facebook.com/watch/?v=${id}`;
}

const CLAPPER_HOSTS = new Set(['clapperapp.com', 'www.clapperapp.com']);
const CLAPPER_ID = /^[A-Za-z0-9_-]{6,40}$/;

/**
 * The id of a Clapper video link (2026-12-15): https://www.clapperapp.com/video/<id>, with or
 * without the sharing extras after the "?" (fbclid, r, c…). Null for anything else. Kept in step
 * with the app's copy in src/features/links/lib/links.ts.
 */
export function clapperVideoId(raw: string): string | null {
  const url = parsed(raw);
  if (url === null || url.protocol !== 'https:' || !CLAPPER_HOSTS.has(url.hostname.toLowerCase())) {
    return null;
  }
  const parts = url.pathname.split('/').filter((part) => part !== '');
  const id = parts[0] === 'video' && parts.length === 2 ? (parts[1] ?? null) : null;
  return id !== null && CLAPPER_ID.test(id) ? id : null;
}

/** Clapper's own page for a video: what the server reads (no sharing extras). */
export function clapperPageUrl(id: string): string {
  return `https://www.clapperapp.com/video/${id}`;
}

/**
 * Whether an address is a Clapper video file the app may play: https, an .mp4 on Clapper's own
 * myclapper.com servers, nothing after it. The database checks the same (clapper_video_url).
 */
export function isClapperVideoFile(raw: string): boolean {
  return (
    raw.length <= 2048 &&
    /^https:\/\/[a-z0-9-]+\.myclapper\.com\/[A-Za-z0-9_./-]+\.mp4$/.test(raw) &&
    !raw.includes('..')
  );
}

/** Whether an address is a Clapper poster: https, a picture on Clapper's myclapper.com servers. */
export function isClapperPoster(raw: string): boolean {
  return (
    raw.length <= 2048 &&
    /^https:\/\/[a-z0-9-]+\.myclapper\.com\/[A-Za-z0-9_./,=-]+$/.test(raw) &&
    !raw.includes('..')
  );
}

const INSTAGRAM_HOSTS = new Set(['instagram.com', 'www.instagram.com', 'm.instagram.com']);
const INSTAGRAM_CODE = /^[A-Za-z0-9_-]{5,40}$/;
const INSTAGRAM_KINDS = new Set(['reel', 'reels', 'p', 'tv']);

/** Whether the link is on Instagram's own site. */
export function isInstagramHost(raw: string): boolean {
  const url = parsed(raw);
  return (
    url !== null && url.protocol === 'https:' && INSTAGRAM_HOSTS.has(url.hostname.toLowerCase())
  );
}

/**
 * The code of an Instagram post link, once it's in a form that names the post (2026-12-15):
 * /reel/<code>, /reels/<code>, /p/<code>, /tv/<code>, and the same after an account's name
 * (/<name>/reel/<code>). Share links (/share/<x>, /share/reel/<x>) name no post until they
 * redirect; null for them and for anything else. Kept in step with the app's copy
 * (src/features/links/lib/instagram.ts).
 */
export function instagramCode(raw: string): string | null {
  const url = parsed(raw);
  if (url === null || !isInstagramHost(url.href)) return null;
  const parts = url.pathname.split('/').filter((part) => part !== '');
  if (parts[0] === 'share') return null;
  const at = parts.length === 3 ? 1 : 0;
  if (parts.length !== at + 2 || !INSTAGRAM_KINDS.has(parts[at] ?? '')) return null;
  const code = parts[at + 1] ?? '';
  return INSTAGRAM_CODE.test(code) ? code : null;
}

/** Whether an Instagram link may lead to a video: one that names a post, or a share link. */
export function mayBeInstagramVideo(raw: string): boolean {
  if (instagramCode(raw) !== null) return true;
  const url = parsed(raw);
  if (url === null || !isInstagramHost(url.href)) return false;
  const parts = url.pathname.split('/').filter((part) => part !== '');
  return (
    parts[0] === 'share' &&
    (parts.length === 2 || (parts.length === 3 && INSTAGRAM_KINDS.has(parts[1] ?? ''))) &&
    INSTAGRAM_CODE.test(parts.at(-1) ?? '')
  );
}

/** Instagram's embed page for a post, with its caption: what the server reads to check it. */
export function instagramEmbedUrl(code: string): string {
  return `https://www.instagram.com/p/${code}/embed/captioned/`;
}

/** Whether a poster address is one of Instagram's own pictures (its CDNs, https only). */
export function isInstagramPoster(raw: string): boolean {
  const url = parsed(raw);
  return (
    url !== null &&
    raw.length <= 2048 &&
    url.protocol === 'https:' &&
    /(^|\.)(cdninstagram\.com|fbcdn\.net)$/i.test(url.hostname)
  );
}
