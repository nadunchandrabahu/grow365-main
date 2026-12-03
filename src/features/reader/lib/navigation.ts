/**
 * Decides what happens when the study page tries to navigate (.claude/rules/reader.md, SPEC §7).
 *
 * - Only the study itself (same https origin and path, optionally ?page-mode=static, any #hash)
 *   loads in the reader's main frame.
 * - Other http(s), mailto: and tel: links leave the app (system browser or OS handler).
 *   User info is stripped from http(s) links (e.g. the malformed http://grow@grow365.net/).
 * - Everything else (javascript:, data:, file:, intent:, about:, blob:…) is blocked.
 * - Frames inside the page (iOS reports them with isTopFrame false) may load over https, and
 *   are never opened outside the app.
 *
 * Pure function: the reader screen calls Linking.openURL for 'open-external'.
 */

export type NavigationRequest = {
  url: string;
  /** iOS only. Android reports main-frame navigations only, so missing means main frame. */
  isTopFrame?: boolean;
};

export type NavigationDecision =
  | { action: 'load' }
  | { action: 'open-external'; url: string }
  | { action: 'block'; reason: 'invalid-url' | 'unsupported-scheme' | 'insecure-frame' };

const EXTERNAL_WEB = new Set(['http:', 'https:']);
const EXTERNAL_OS = new Set(['mailto:', 'tel:']);
const FRAME_ABOUT = new Set(['about:blank', 'about:srcdoc']);
const READER_QUERY = { key: 'page-mode', value: 'static' };

function parse(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

function trimSlash(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

function onlyReaderQuery(url: URL): boolean {
  for (const [key, value] of url.searchParams) {
    if (key !== READER_QUERY.key || value !== READER_QUERY.value) return false;
  }
  return true;
}

function isStudy(target: URL, study: URL): boolean {
  return (
    target.protocol === 'https:' &&
    target.origin === study.origin &&
    trimSlash(target.pathname) === trimSlash(study.pathname) &&
    target.username === '' &&
    target.password === '' &&
    onlyReaderQuery(target)
  );
}

function withoutUserInfo(original: string, url: URL): string {
  if (url.username === '' && url.password === '') return original;
  url.username = '';
  url.password = '';
  return url.toString();
}

export function decideNavigation(studyUrl: string, request: NavigationRequest): NavigationDecision {
  const target = parse(request.url);
  if (!target) return { action: 'block', reason: 'invalid-url' };

  if (request.isTopFrame === false) {
    const allowed = target.protocol === 'https:' || FRAME_ABOUT.has(request.url);
    return allowed ? { action: 'load' } : { action: 'block', reason: 'insecure-frame' };
  }

  const study = parse(studyUrl);
  if (study && isStudy(target, study)) return { action: 'load' };

  if (EXTERNAL_WEB.has(target.protocol)) {
    return { action: 'open-external', url: withoutUserInfo(request.url, target) };
  }
  if (EXTERNAL_OS.has(target.protocol)) return { action: 'open-external', url: request.url };

  return { action: 'block', reason: 'unsupported-scheme' };
}

/**
 * Whether a message the WebView passes on came from the study page (.claude/rules/reader.md).
 * iOS reports the page's full URL; Android reports only the sender's origin
 * (`https://new.express.adobe.com`, seen on the Pixel and the emulator 2026-12-04), so an origin
 * with nothing after it counts when it is the study's own https origin. Any other site, an error
 * page or a non-https sender never counts.
 */
export function isMessageFromStudy(studyUrl: string, senderUrl: string): boolean {
  if (decideNavigation(studyUrl, { url: senderUrl }).action === 'load') return true;
  const sender = parse(senderUrl);
  const study = parse(studyUrl);
  if (!sender || !study) return false;
  const originOnly =
    trimSlash(sender.pathname) === '/' &&
    sender.search === '' &&
    sender.hash === '' &&
    sender.username === '' &&
    sender.password === '';
  return originOnly && sender.protocol === 'https:' && sender.origin === study.origin;
}
