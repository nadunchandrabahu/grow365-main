/**
 * Instagram videos in Lou's updates (the human's request, 2026-12-15: "i also want Instagram reels
 * links to videos to also be played inline"). The link-preview function saves the post's code and
 * the video's shape; the app plays it in Instagram's own embed page for the post (public posts
 * only), loaded straight into a WebView. The embed address is built here from the code, which must
 * be letters, digits, _ and - only, so nothing saved can point the player anywhere else.
 */

const POST_CODE = /^[A-Za-z0-9_-]{5,40}$/;

/** Instagram's embed page for the post: what the player loads. */
export function instagramPlayerUrl(code: string): string {
  if (!POST_CODE.test(code)) throw new Error('INVALID_POST_CODE');
  return `https://www.instagram.com/p/${code}/embed/`;
}

/**
 * Runs before Instagram's embed page loads. The page sets no viewport (phones lay it out as a 980 px
 * desktop page, with tiny controls), and it frames the video with the account's name, likes and
 * comment box: the card already says it's Instagram's and has "Watch on Instagram", so the video
 * alone fills the player, whole, on the given background.
 */
export function instagramStyleScript(background: string): string {
  const color = /^#[0-9a-f]{3,8}$/i.test(background) ? background : 'black';
  const css = [
    `html,body{background:${color} !important;overflow:hidden !important}`,
    'video{position:fixed !important;top:0 !important;left:0 !important;width:100vw !important;' +
      'height:100vh !important;max-width:none !important;max-height:none !important;' +
      `object-fit:contain !important;background:${color} !important;z-index:2147483647 !important}`,
  ].join('');
  return `(function () {
  var root = document.head || document.documentElement;
  var meta = document.createElement('meta');
  meta.name = 'viewport';
  meta.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';
  root.appendChild(meta);
  var style = document.createElement('style');
  style.textContent = '${css}';
  root.appendChild(style);
})();
true;`;
}

/**
 * Runs in the embed page once it has loaded: starts the video, with the phone's own controls
 * (pause, seek, full screen), with sound, as soon as the page has it: after a tap on the card, or
 * when its post scrolls into view (2026-12-15). It reads nothing and sends nothing back. Tries for
 * up to 10 s.
 */
export const INSTAGRAM_START_SCRIPT = `(function () {
  var tries = 0;
  var timer = setInterval(function () {
    tries += 1;
    var video = document.querySelector('video');
    if (video) {
      clearInterval(timer);
      video.controls = true;
      video.setAttribute('playsinline', '');
      video.muted = false;
      video.volume = 1;
      var started = video.play();
      if (started && started.catch) { started.catch(function () {}); }
    } else if (tries > 40) {
      clearInterval(timer);
    }
  }, 250);
})();
true;`;

export type InstagramNavigation = 'allow' | 'outside' | 'block';

/**
 * What the player's WebView may load: the embed page itself (with any query Instagram adds) and
 * anything inside its frames. Anything else that would take the whole view away (Instagram's
 * links all do) opens outside.
 */
export function decideInstagramNavigation(
  url: string,
  isTopFrame: boolean | undefined,
  playerUrl: string,
): InstagramNavigation {
  if (url === playerUrl || url.startsWith(`${playerUrl}?`) || url.startsWith('about:')) {
    return 'allow';
  }
  if (isTopFrame === false) return /^https:\/\//i.test(url) ? 'allow' : 'block';
  return /^https?:\/\//i.test(url) ? 'outside' : 'block';
}
