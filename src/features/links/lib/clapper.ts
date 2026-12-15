/**
 * Clapper videos in Lou's updates (the human's request, 2026-12-15: "i also want links from the
 * platform ClapperApp … i want these links to play natively through the app as well"). Clapper has
 * no embedded player, but each video page names its file: a plain .mp4 on Clapper's own
 * myclapper.com servers. The link-preview function saves that address and the video's shape; the
 * app plays the file in a bare HTML video player (playerHtml below), so there's no new native code.
 * The address is checked again here before it goes into the page: only https, only myclapper.com,
 * only an .mp4, only plain characters, so nothing saved can point the player anywhere else or
 * break out of the page.
 */

const VIDEO_FILE = /^https:\/\/[a-z0-9-]+\.myclapper\.com\/[A-Za-z0-9_./-]+\.mp4$/;
const POSTER_FILE = /^https:\/\/[a-z0-9-]+\.myclapper\.com\/[A-Za-z0-9_./,=-]+$/;

/** Whether an address is a Clapper video file the app may play (the database checks the same). */
export function isClapperVideoFile(url: string): boolean {
  return url.length <= 2048 && VIDEO_FILE.test(url) && !url.includes('..');
}

/** Whether a poster address may go into the player page (Clapper's own pictures only). */
export function isClapperPoster(url: string): boolean {
  return url.length <= 2048 && POSTER_FILE.test(url) && !url.includes('..');
}

/**
 * The page the player's WebView loads: the video filling it, shown whole on the given background,
 * starting at once with sound (after a tap on the card, or when its post scrolls into view) and
 * with the phone's own video controls (pause, seek, full screen). Nothing in it talks back to the app.
 */
export function clapperPlayerHtml(file: string, poster: string | null, background: string): string {
  if (!isClapperVideoFile(file)) throw new Error('INVALID_VIDEO_FILE');
  const color = /^#[0-9a-f]{3,8}$/i.test(background) ? background : 'black';
  const posterAttribute = poster !== null && isClapperPoster(poster) ? ` poster="${poster}"` : '';
  return `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<meta name="referrer" content="no-referrer">
<style>html,body{margin:0;padding:0;height:100%;overflow:hidden;background:${color}}video{position:absolute;top:0;left:0;width:100%;height:100%;object-fit:contain;background:${color}}</style>
</head><body>
<video src="${file}"${posterAttribute} controls autoplay playsinline webkit-playsinline preload="auto" controlslist="nodownload noremoteplayback"></video>
<script>(function(){var v=document.querySelector('video');v.muted=false;v.volume=1;var p=v.play();if(p&&p.catch){p.catch(function(){});}})();</script>
</body></html>`;
}

const CLAPPER_HOSTS = ['clapperapp.com', 'www.clapperapp.com'];
const CLAPPER_ID = /^[A-Za-z0-9_-]{6,40}$/;

/**
 * The id of a Clapper video link (https://www.clapperapp.com/video/<id>, sharing extras and all),
 * or null. Kept in step with the server's copy in supabase/functions/link-preview/links.ts.
 */
export function clapperVideoId(link: string): string | null {
  const match = /^https:\/\/([^/?#]+)\/video\/([^/?#]+)\/?(?:[?#].*)?$/i.exec(link.trim());
  if (!match || !CLAPPER_HOSTS.includes((match[1] ?? '').toLowerCase())) return null;
  const id = match[2] ?? '';
  return CLAPPER_ID.test(id) ? id : null;
}

/**
 * What a Clapper video page says about its video, read on the poster's phone (2026-12-15): Clapper's
 * site refuses the server (403 from Cloudflare) but answers phones. link-preview checks every part
 * again before saving it.
 */
export type ClapperDetails = {
  file: string;
  poster: string | null;
  title: string | null;
  width: number | null;
  height: number | null;
};

const META_TAG = /<meta\b[^>]*>/gi;
const ATTRIBUTE = /([a-zA-Z_:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;

function decode(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** The page's og: tags (first of each), decoded. */
function openGraph(html: string): Map<string, string> {
  const tags = new Map<string, string>();
  for (const tag of html.match(META_TAG) ?? []) {
    let key = '';
    let content: string | null = null;
    for (const attribute of tag.matchAll(ATTRIBUTE)) {
      const name = (attribute[1] ?? '').toLowerCase();
      const value = attribute[3] ?? attribute[4] ?? '';
      if (name === 'property' || name === 'name') key = value.toLowerCase();
      else if (name === 'content') content = decode(value);
    }
    if (key.startsWith('og:') && content !== null && !tags.has(key)) tags.set(key, content);
  }
  return tags;
}

function size(value: string | undefined): number | null {
  const number = Number(value);
  return value !== undefined && Number.isInteger(number) && number > 0 && number < 100000
    ? number
    : null;
}

/** The video's details from a Clapper page, or null when it names no playable file. */
export function readClapperPage(html: string): ClapperDetails | null {
  const tags = openGraph(html);
  const file = (tags.get('og:video:secure_url') ?? tags.get('og:video') ?? '').trim();
  if (!isClapperVideoFile(file)) return null;
  const poster = (tags.get('og:image') ?? '').trim();
  const title = (tags.get('og:title') ?? '').trim();
  return {
    file,
    poster: isClapperPoster(poster) ? poster : null,
    title: title === '' ? null : title.slice(0, 1000),
    width: size(tags.get('og:video:width')),
    height: size(tags.get('og:video:height')),
  };
}

/** How long the poster's phone waits for Clapper's page. */
export const CLAPPER_PAGE_TIMEOUT_MS = 6000;

/**
 * Reads Clapper's own page for a video on this phone (only https://www.clapperapp.com/video/<id>,
 * built here from the checked id): its details, or null when it can't be read or names no file.
 */
export async function fetchClapperDetails(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<ClapperDetails | null> {
  if (!CLAPPER_ID.test(id)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CLAPPER_PAGE_TIMEOUT_MS);
  try {
    const response = await fetchFn(`https://www.clapperapp.com/video/${id}`, {
      headers: { accept: 'text/html' },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return readClapperPage(await response.text());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
