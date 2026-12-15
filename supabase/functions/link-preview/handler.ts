// link-preview (SPEC R16, §6; the human's request, 2026-12-15). A poster in Lou's updates is
// writing an update with a link: read what that page (or YouTube video) says about itself and keep
// it in link_previews, so every reader's app shows the same card without fetching the page itself.
//
// - Only Lou's updates' posters may call it (group_posters), so nobody else can make the server
//   fetch addresses for them.
// - Only public https links (links.ts). Redirects are followed by hand, at most MAX_REDIRECTS,
//   each hop checked the same way. A page has TIMEOUT_MS and MAX_BYTES; only HTML is read.
// - YouTube links read YouTube's oEmbed (title and channel); the picture is the video's thumbnail.
// - Facebook video links (2026-12-15) are followed to the video they name (share links redirect),
//   then Facebook's embedded player is asked whether it will play it and what shape it is. The
//   video's numeric id and shape are saved; the app builds the player from the id. A video the
//   player won't play (private, removed, embedding off) gets an ordinary page card.
// - Clapper video links (2026-12-15) need the video's own page, which names its .mp4 file
//   (og:video) and shape. Clapper's site refuses this server (403 from Cloudflare) but answers
//   phones, so the poster's phone reads the page and sends what it says (`clapper`); everything in
//   it is checked here (only an https .mp4 and a poster on Clapper's myclapper.com servers, a
//   believable shape, a cleaned title). Without it, the server reads the page itself; a page
//   without a file gets an ordinary page card from the same page.
// - Instagram links (2026-12-15) are followed to the post they name (share links redirect), then
//   Instagram's embed page for the post says whether it's a video, its shape, caption and poster.
//   The post's code and shape are saved; the app plays the post in Instagram's embed, built from
//   the code. A photo, a removed or private post gets an ordinary page card.
// - A preview read in the last CACHE_DAYS is returned as it is, except a page card for an Instagram
//   link that may be a video (read before Instagram videos played here), which is read again.
// - A page that can't be read or says nothing gives `{ preview: null }` (200): the link still
//   works, there's just no card.
//
// Pure module: the session, the database and fetch are injected (index.ts wires the real ones).
// Never log the link, the page or the caller.

import { z } from 'npm:zod@4.6.7';

import { errorResponse, jsonResponse } from '../_shared/http.ts';
import {
  clapperPageUrl,
  clapperVideoId,
  isClapperPoster,
  facebookVideoId,
  facebookWatchUrl,
  instagramCode,
  instagramEmbedUrl,
  isClapperVideoFile,
  isFacebookHost,
  isInstagramHost,
  isInstagramPoster,
  mayBeFacebookVideo,
  mayBeInstagramVideo,
  publicHttpsUrl,
  youtubeVideoId,
} from './links.ts';
import { cleanText, decodeEntities, extractPageMeta, LIMITS, metaTags } from './meta.ts';

export const MAX_REDIRECTS = 4;
export const TIMEOUT_MS = 6000;
export const MAX_BYTES = 512 * 1024;
export const CACHE_DAYS = 7;
const MAX_BODY = 8192;
const USER_AGENT = 'Mozilla/5.0 (compatible; Grow365LinkPreview/1.0; +https://grow365.net)';

export type Preview = {
  url: string;
  kind: 'page' | 'video';
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  siteName: string | null;
  /** A Facebook video (2026-12-15): its numeric id. Absent otherwise. */
  facebookVideoId?: string;
  /** A Clapper video (2026-12-15): its .mp4 on myclapper.com. Absent otherwise. */
  clapperVideoUrl?: string;
  /** An Instagram video (2026-12-15): its post's code. Absent otherwise. */
  instagramCode?: string;
  /** A Facebook, Clapper or Instagram video's width / height. */
  videoAspect?: number;
};

/** The verified caller, with database actions bound to the project's secret key. */
export type Caller = {
  userId: string;
  /** Whether they may post in Lou's updates. */
  isPoster: () => Promise<boolean>;
  /** A preview of this link read at or after `since`, or null. */
  cached: (url: string, since: Date) => Promise<Preview | null>;
  save: (preview: Preview) => Promise<void>;
};

export type LinkPreviewDeps = {
  /** The caller from a valid session, or null. */
  authenticate: (request: Request) => Promise<Caller | null>;
  fetch: typeof fetch;
  now: () => Date;
};

/** What the poster's phone read on a Clapper video page (checked again in clapperPreview). */
const ClapperDetails = z.strictObject({
  file: z.string().max(2048),
  poster: z.string().max(2048).nullable(),
  title: z.string().max(1000).nullable(),
  width: z.number().int().positive().max(100000).nullable(),
  height: z.number().int().positive().max(100000).nullable(),
});
type ClapperDetails = z.infer<typeof ClapperDetails>;

const Body = z.strictObject({
  url: z.string().min(1).max(2048),
  clapper: ClapperDetails.optional(),
});
const OEmbed = z.object({
  title: z.string().optional(),
  author_name: z.string().optional(),
});

/**
 * The page's HTML (at most MAX_BYTES of it), or null when it isn't a readable HTML page. With
 * `enough`, reading stops as soon as what's been read has everything needed. `onRefused` hears the
 * status of a final answer that wasn't a readable page.
 */
export async function fetchHtml(
  fetchFn: typeof fetch,
  start: URL,
  enough?: (html: string) => boolean,
  onRefused?: (status: number) => void,
): Promise<string | null> {
  let current = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetchFn(current.href, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml' },
    });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      const location = response.headers.get('location');
      const next = location === null ? null : publicHttpsUrl(location, current.href);
      if (next === null) return null;
      current = next;
      continue;
    }
    const type = response.headers.get('content-type') ?? '';
    if (!response.ok || !/text\/html|application\/xhtml\+xml/i.test(type)) {
      await response.body?.cancel();
      onRefused?.(response.status);
      return null;
    }
    return await readLimited(response, enough);
  }
  return null;
}

async function readLimited(
  response: Response,
  enough?: (html: string) => boolean,
): Promise<string> {
  if (response.body === null) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let html = '';
  let bytes = 0;
  while (bytes < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = value.subarray(0, MAX_BYTES - bytes);
    bytes += chunk.byteLength;
    html += decoder.decode(chunk, { stream: true });
    if (enough?.(html)) break;
  }
  await reader.cancel().catch(() => undefined);
  return html + decoder.decode();
}

async function videoPreview(fetchFn: typeof fetch, url: string, id: string): Promise<Preview> {
  let title: string | null = null;
  let channel: string | null = null;
  try {
    const watch = `https://www.youtube.com/watch?v=${id}`;
    const response = await fetchFn(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`,
      { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'user-agent': USER_AGENT } },
    );
    if (response.ok) {
      const parsed = OEmbed.safeParse(await response.json());
      if (parsed.success) {
        title = cleanText(parsed.data.title, LIMITS.title);
        channel = cleanText(parsed.data.author_name, LIMITS.description);
      }
    } else {
      await response.body?.cancel();
    }
  } catch {
    // A private or removed video, or YouTube is slow: the video still plays (or says why).
  }
  return {
    url,
    kind: 'video',
    title,
    description: channel,
    imageUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    siteName: 'YouTube',
  };
}

/** The width Facebook's player is asked to lay out for (it only changes the page it sends). */
const PLAYER_WIDTH = 500;

/** Facebook's embedded player page for a video, as the server reads it to check the video. */
export function facebookPlayerUrl(id: string): string {
  return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
    facebookWatchUrl(id),
  )}&show_text=false&width=${PLAYER_WIDTH}`;
}

/**
 * Follows a link's redirects (each hop public https, on the site, at most MAX_REDIRECTS) until it
 * names what `named` reads from it (a Facebook video's id, an Instagram post's code). That and the
 * address that named it, or null.
 */
async function resolveNamed(
  fetchFn: typeof fetch,
  start: URL,
  named: (raw: string) => string | null,
  onSite: (raw: string) => boolean,
): Promise<{ id: string; at: URL } | null> {
  let current = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const id = named(current.href);
    if (id !== null) return { id, at: current };
    if (!onSite(current.href)) return null;
    const response = await fetchFn(current.href, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml' },
    });
    await response.body?.cancel();
    if (response.status < 300 || response.status >= 400) return null;
    const location = response.headers.get('location');
    const next = location === null ? null : publicHttpsUrl(location, current.href);
    if (next === null) return null;
    current = next;
  }
  return null;
}

/**
 * The video's width / height from Facebook's player page, or null when the player won't play it
 * (its page then has no video) or reports a shape no real video has.
 */
async function facebookVideoAspect(fetchFn: typeof fetch, id: string): Promise<number | null> {
  const html = await fetchHtml(fetchFn, new URL(facebookPlayerUrl(id)));
  if (html === null) return null;
  const width = Number(/"original_width":(\d{1,5})\b/.exec(html)?.[1] ?? 0);
  const height = Number(/"original_height":(\d{1,5})\b/.exec(html)?.[1] ?? 0);
  if (width <= 0 || height <= 0) return null;
  const aspect = width / height;
  return aspect >= 0.25 && aspect <= 4 ? aspect : null;
}

/**
 * Facebook's title for a video starts with its counts ("9.6K views · 149 reactions | ") and runs
 * on through the whole post: keep the post's first line.
 */
export function facebookTitle(title: string | null): string | null {
  if (title === null) return null;
  const words = title
    .replace(/^[^|]*\b(?:views?|reactions?|comments?|shares?|plays?)\b[^|]*\|\s*/i, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line !== '');
  return cleanText(words, LIMITS.title);
}

/** Facebook's og:title as written (line breaks kept), or the page's tidied title. */
function facebookPageTitle(html: string, tidied: string | null): string | null {
  const raw =
    /<meta\s+property="og:title"\s+content="([^"]*)"/i.exec(html)?.[1] ??
    /<meta\s+content="([^"]*)"\s+property="og:title"/i.exec(html)?.[1];
  return facebookTitle(raw === undefined ? tidied : decodeEntities(raw)) ?? tidied;
}

/** The video page's tags come first: stop once the title and poster are in (or the head ends). */
function facebookTagsRead(html: string): boolean {
  return /property="og:image"/.test(html) && /property="og:title"/.test(html)
    ? true
    : /<\/head>/i.test(html);
}

/** The video's title (the post's first line) and poster, from its Facebook page. */
async function facebookMeta(
  fetchFn: typeof fetch,
  at: URL,
): Promise<{ title: string | null; imageUrl: string | null }> {
  const html = await fetchHtml(fetchFn, at, facebookTagsRead);
  if (html === null) return { title: null, imageUrl: null };
  // Up to the end of the last tag read, so a tag cut off mid-way isn't taken.
  const page = extractPageMeta(html.slice(0, html.lastIndexOf('>') + 1), at.href);
  return { title: facebookPageTitle(html, page.title), imageUrl: page.imageUrl };
}

async function facebookPreview(
  fetchFn: typeof fetch,
  url: string,
  target: URL,
): Promise<Preview | null> {
  let video: { id: string; at: URL } | null;
  try {
    video = await resolveNamed(fetchFn, target, facebookVideoId, isFacebookHost);
  } catch {
    return null;
  }
  if (video === null) return null;
  const at = video.at;
  // The player's answer and the video page's title and poster are fetched side by side.
  const [aspect, meta] = await Promise.all([
    facebookVideoAspect(fetchFn, video.id).catch(() => null),
    facebookMeta(fetchFn, at).catch(() => ({ title: null, imageUrl: null })),
  ]);
  if (aspect === null) return null;
  return {
    url,
    kind: 'video',
    title: meta.title,
    description: null,
    imageUrl: meta.imageUrl,
    siteName: 'Facebook',
    facebookVideoId: video.id,
    videoAspect: aspect,
  };
}

/**
 * What Instagram's embed page (with caption) says about the post `code`, or null unless the post
 * itself is a video (not a photo, nor a carousel holding one) with a believable shape. The post's
 * data sits in the page as escaped JSON; the caption and poster are plain HTML.
 */
export function readInstagramEmbed(
  html: string,
  code: string,
): { aspect: number; title: string | null; imageUrl: string | null } | null {
  const q = String.raw`\\*"`;
  const video = new RegExp(
    `${q}context${q}:\\{${q}type${q}:${q}GraphVideo${q},${q}shortcode${q}:${q}${code}${q}`,
  );
  if (!video.test(html)) return null;
  const shape = new RegExp(`${q}dimensions${q}:\\{([^}]{0,80})\\}`).exec(html)?.[1] ?? '';
  const width = Number(new RegExp(`${q}width${q}:(\\d{1,5})\\b`).exec(shape)?.[1] ?? 0);
  const height = Number(new RegExp(`${q}height${q}:(\\d{1,5})\\b`).exec(shape)?.[1] ?? 0);
  if (width <= 0 || height <= 0) return null;
  const aspect = width / height;
  if (aspect < 0.25 || aspect > 4) return null;
  return { aspect, title: instagramTitle(html), imageUrl: instagramPoster(html) };
}

/** The caption's first line (after the account's name), tidied; null without one. */
function instagramTitle(html: string): string | null {
  const caption = /<div class="Caption">([\s\S]{0,20000}?)<\/div>/.exec(html)?.[1];
  if (caption === undefined) return null;
  const text = decodeEntities(
    caption
      .replace(/<a\b[^>]*class="CaptionUsername"[^>]*>[\s\S]*?<\/a>/, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]*>/g, ''),
  );
  const line = text
    .split('\n')
    .map((part) => part.trim())
    .find((part) => part !== '');
  return cleanText(line, LIMITS.title);
}

/** The post's picture, when it's one of Instagram's own. */
function instagramPoster(html: string): string | null {
  const raw = /<img\b[^>]*class="EmbeddedMediaImage"[^>]*\bsrc="([^"]+)"/.exec(html)?.[1];
  if (raw === undefined) return null;
  const src = decodeEntities(raw);
  return isInstagramPoster(src) ? src : null;
}

async function instagramPreview(
  fetchFn: typeof fetch,
  url: string,
  target: URL,
): Promise<Preview | null> {
  try {
    const post = await resolveNamed(fetchFn, target, instagramCode, isInstagramHost);
    if (post === null) return null;
    const html = await fetchHtml(fetchFn, new URL(instagramEmbedUrl(post.id)));
    const read = html === null ? null : readInstagramEmbed(html, post.id);
    if (read === null) return null;
    return {
      url,
      kind: 'video',
      title: read.title,
      description: null,
      imageUrl: read.imageUrl,
      siteName: 'Instagram',
      instagramCode: post.id,
      videoAspect: read.aspect,
    };
  } catch {
    return null;
  }
}

/** Clapper's videos are vertical; a page that gives no shape is taken as 9:16. */
const CLAPPER_ASPECT = 9 / 16;

/**
 * Clapper's title for a video is the post with hashtags, object-replacement marks (U+FFFC, where
 * the app had a picture) and " - Clapper" on the end: keep the words.
 */
export function clapperTitle(title: string | undefined): string | null {
  if (title === undefined) return null;
  const words = decodeEntities(title)
    .replace(/[\uFFFC\uFFFD]/g, ' ')
    .replace(/\s+-\s+Clapper\s*$/i, '')
    .replace(/(\s*#[^\s#]+)+\s*$/u, '');
  return cleanText(words, LIMITS.title);
}

/** The video's tags come first: stop once its file and poster are in (or the head ends). */
function clapperTagsRead(html: string): boolean {
  return /property="og:video"/.test(html) && /property="og:image"/.test(html)
    ? true
    : /<\/head>/i.test(html);
}

/** The video from what the poster's phone read, when its file is Clapper's own; null otherwise. */
function clapperFromPhone(url: string, details: ClapperDetails): Preview | null {
  const file = details.file.trim();
  if (!isClapperVideoFile(file)) return null;
  const poster = details.poster?.trim() ?? '';
  const shape =
    details.width !== null && details.height !== null
      ? details.width / details.height
      : CLAPPER_ASPECT;
  return {
    url,
    kind: 'video',
    title: clapperTitle(details.title ?? undefined),
    description: null,
    imageUrl: isClapperPoster(poster) ? poster : null,
    siteName: 'Clapper',
    clapperVideoUrl: file,
    videoAspect: shape >= 0.25 && shape <= 4 ? shape : CLAPPER_ASPECT,
  };
}

async function clapperPreview(
  fetchFn: typeof fetch,
  url: string,
  id: string,
  details?: ClapperDetails,
): Promise<Preview | null> {
  const fromPhone = details === undefined ? null : clapperFromPhone(url, details);
  if (fromPhone !== null) return fromPhone;
  const page = new URL(clapperPageUrl(id));
  // Why a Clapper page gave no video, without the link or the page (2026-12-15: Clapper's site sits
  // behind Cloudflare, which may answer the server differently from a phone).
  const report = (outcome: Record<string, unknown>) =>
    console.warn(JSON.stringify({ fn: 'link-preview', event: 'clapper-page', ...outcome }));
  let html: string | null;
  try {
    html = await fetchHtml(fetchFn, page, clapperTagsRead, (status) => report({ status }));
  } catch (error) {
    report({ failed: error instanceof Error ? error.name : 'unknown' });
    return null;
  }
  if (html === null) return null;
  // Up to the end of the last tag read, so a tag cut off mid-way isn't taken.
  const head = html.slice(0, html.lastIndexOf('>') + 1);
  const tags = metaTags(head);
  const meta = extractPageMeta(head, page.href);
  const title = clapperTitle(tags.get('og:title'));
  const file = decodeEntities(tags.get('og:video:secure_url') ?? tags.get('og:video') ?? '').trim();
  if (!isClapperVideoFile(file)) {
    report({ video: file === '' ? 'none' : 'refused', read: html.length, title: title !== null });
    if (title === null && meta.imageUrl === null) return null;
    return {
      url,
      kind: 'page',
      title,
      description: null,
      imageUrl: meta.imageUrl,
      siteName: 'Clapper',
    };
  }
  const width = Number(tags.get('og:video:width') ?? 0);
  const height = Number(tags.get('og:video:height') ?? 0);
  const shape = width > 0 && height > 0 ? width / height : CLAPPER_ASPECT;
  return {
    url,
    kind: 'video',
    title,
    description: null,
    imageUrl: meta.imageUrl,
    siteName: 'Clapper',
    clapperVideoUrl: file,
    videoAspect: shape >= 0.25 && shape <= 4 ? shape : CLAPPER_ASPECT,
  };
}

async function pagePreview(
  fetchFn: typeof fetch,
  url: string,
  target: URL,
): Promise<Preview | null> {
  let html: string | null;
  try {
    html = await fetchHtml(fetchFn, target);
  } catch {
    return null;
  }
  if (html === null) return null;
  const meta = extractPageMeta(html, target.href);
  if (meta.title === null && meta.description === null && meta.imageUrl === null) return null;
  return {
    url,
    kind: 'page',
    // Facebook's titles start with view counts (2026-12-15).
    title: isFacebookHost(target.href) ? facebookPageTitle(html, meta.title) : meta.title,
    description: meta.description,
    imageUrl: meta.imageUrl,
    siteName: meta.siteName ?? cleanText(target.hostname.replace(/^www\./, ''), LIMITS.siteName),
  };
}

export function createLinkPreviewHandler(deps: LinkPreviewDeps) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') {
      return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST.');
    }

    let caller: Caller | null;
    try {
      caller = await deps.authenticate(request);
    } catch {
      caller = null;
    }
    if (caller === null) {
      return errorResponse(401, 'NOT_AUTHENTICATED', 'Sign in again, then try again.');
    }

    const text = await request.text();
    if (text.length > MAX_BODY) {
      return errorResponse(413, 'TOO_LARGE', 'Send one link.');
    }
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    const body = Body.safeParse(json);
    // The link is kept exactly as it's written in the post, which is how the app looks it up.
    const url = body.success ? body.data.url.trim() : '';
    const clapperDetails = body.success ? body.data.clapper : undefined;
    const target = url.startsWith('https://') && !/\s/.test(url) ? publicHttpsUrl(url) : null;
    if (target === null) {
      return errorResponse(422, 'INVALID_INPUT', 'Only public https links have a preview.');
    }

    let poster: boolean;
    try {
      poster = await caller.isPoster();
    } catch {
      return errorResponse(500, 'LOOKUP_FAILED', 'Try again.');
    }
    if (!poster) {
      return errorResponse(403, 'NOT_ALLOWED', 'Only the people who post updates can do this.');
    }

    const since = new Date(deps.now().getTime() - CACHE_DAYS * 24 * 60 * 60 * 1000);
    try {
      const cached = await caller.cached(url, since);
      // An Instagram page card may predate Instagram videos playing here: read it again.
      const stale = cached?.kind === 'page' && mayBeInstagramVideo(url);
      if (cached !== null && !stale) return jsonResponse({ preview: cached });
    } catch {
      // Read it again below.
    }

    const id = youtubeVideoId(url);
    const clapper = id === null ? clapperVideoId(url) : null;
    const facebook = id === null && clapper === null && mayBeFacebookVideo(url);
    const instagram = id === null && clapper === null && mayBeInstagramVideo(url);
    const preview =
      id !== null
        ? await videoPreview(deps.fetch, url, id)
        : clapper !== null
          ? await clapperPreview(deps.fetch, url, clapper, clapperDetails)
          : ((facebook ? await facebookPreview(deps.fetch, url, target) : null) ??
            (instagram ? await instagramPreview(deps.fetch, url, target) : null) ??
            (await pagePreview(deps.fetch, url, target)));
    if (preview === null) return jsonResponse({ preview: null });

    try {
      await caller.save(preview);
    } catch {
      console.error('link-preview: SAVE_FAILED');
      return errorResponse(500, 'SAVE_FAILED', 'The preview could not be saved. Try again.');
    }
    return jsonResponse({ preview });
  };
}
