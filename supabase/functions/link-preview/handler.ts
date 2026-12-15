// link-preview (SPEC R16, §6; the human's request, 2026-12-15). A poster in Lou's updates is
// writing an update with a link: read what that page (or YouTube video) says about itself and keep
// it in link_previews, so every reader's app shows the same card without fetching the page itself.
//
// - Only Lou's updates' posters may call it (group_posters), so nobody else can make the server
//   fetch addresses for them.
// - Only public https links (links.ts). Redirects are followed by hand, at most MAX_REDIRECTS,
//   each hop checked the same way. A page has TIMEOUT_MS and MAX_BYTES; only HTML is read.
// - YouTube links read YouTube's oEmbed (title and channel); the picture is the video's thumbnail.
// - A preview read in the last CACHE_DAYS is returned as it is.
// - A page that can't be read or says nothing gives `{ preview: null }` (200): the link still
//   works, there's just no card.
//
// Pure module: the session, the database and fetch are injected (index.ts wires the real ones).
// Never log the link, the page or the caller.

import { z } from 'npm:zod@4.6.7';

import { errorResponse, jsonResponse } from '../_shared/http.ts';
import { publicHttpsUrl, youtubeVideoId } from './links.ts';
import { cleanText, extractPageMeta, LIMITS } from './meta.ts';

export const MAX_REDIRECTS = 4;
export const TIMEOUT_MS = 6000;
export const MAX_BYTES = 512 * 1024;
export const CACHE_DAYS = 7;
const MAX_BODY = 4096;
const USER_AGENT = 'Mozilla/5.0 (compatible; Grow365LinkPreview/1.0; +https://grow365.net)';

export type Preview = {
  url: string;
  kind: 'page' | 'video';
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  siteName: string | null;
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

const Body = z.strictObject({ url: z.string().min(1).max(2048) });
const OEmbed = z.object({
  title: z.string().optional(),
  author_name: z.string().optional(),
});

/** The page's HTML (at most MAX_BYTES of it), or null when it isn't a readable HTML page. */
export async function fetchHtml(fetchFn: typeof fetch, start: URL): Promise<string | null> {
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
      return null;
    }
    return await readLimited(response);
  }
  return null;
}

async function readLimited(response: Response): Promise<string> {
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
    title: meta.title,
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
      if (cached !== null) return jsonResponse({ preview: cached });
    } catch {
      // Read it again below.
    }

    const id = youtubeVideoId(url);
    const preview =
      id !== null
        ? await videoPreview(deps.fetch, url, id)
        : await pagePreview(deps.fetch, url, target);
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
