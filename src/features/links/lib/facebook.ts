import { PLAYER_MIN_HEIGHT } from '@/features/links/lib/player';

/**
 * Facebook videos in Lou's updates (the human's request, 2026-12-15: "can we make facebook
 * reels/videos/clips also viewable inline?"). The link-preview function saves the video's numeric
 * id and shape; the app plays it in Facebook's own embedded player page (public videos only),
 * loaded straight into a WebView. The player address is built here from the id, which must be
 * digits, so nothing saved can point the player anywhere else.
 */

const VIDEO_ID = /^[0-9]{1,30}$/;

/** Facebook's watch address for the video: the player's href, and "Watch on Facebook". */
export function facebookWatchUrl(id: string): string {
  return `https://www.facebook.com/watch/?v=${id}`;
}

/** Facebook's embedded player for the video, laid out at width × height, starting at once. */
export function facebookPlayerUrl(id: string, width: number, height: number): string {
  if (!VIDEO_ID.test(id)) throw new Error('INVALID_VIDEO_ID');
  const params = [
    `href=${encodeURIComponent(facebookWatchUrl(id))}`,
    `width=${Math.round(width)}`,
    `height=${Math.round(height)}`,
    'show_text=false',
    'autoplay=true',
    'allowfullscreen=true',
  ];
  return `https://www.facebook.com/plugins/video.php?${params.join('&')}`;
}

/**
 * The size a video takes in a card `cardWidth` wide: a wide video fills the width; a tall one (a
 * reel) is as tall as `maxHeight` allows and as wide as its shape then gives, centred. Never under
 * the player's 200 high. A shape that makes no sense is taken as 16:9.
 */
export function facebookMediaSize(
  cardWidth: number,
  aspect: number,
  maxHeight: number,
): { width: number; height: number } {
  const shape = Number.isFinite(aspect) && aspect >= 0.25 && aspect <= 4 ? aspect : 16 / 9;
  const natural = cardWidth / shape;
  if (natural <= maxHeight) {
    return { width: cardWidth, height: Math.max(natural, PLAYER_MIN_HEIGHT) };
  }
  const height = Math.max(maxHeight, PLAYER_MIN_HEIGHT);
  return { width: Math.min(cardWidth, height * shape), height };
}

/**
 * Runs in Facebook's player page once it has loaded: Facebook ignores autoplay, so this starts the
 * video, with sound, as soon as the page has it: after a tap on the card, or when its post scrolls
 * into view (2026-12-15). It reads nothing and sends nothing back. Tries for up to 10 s.
 */
export const FACEBOOK_START_SCRIPT = `(function () {
  var tries = 0;
  var timer = setInterval(function () {
    tries += 1;
    var video = document.querySelector('video');
    if (video) {
      clearInterval(timer);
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

/**
 * Runs before Facebook's player page loads. The page sets no viewport, so phones lay it out as a
 * 980 px desktop page and shrink it (tiny controls; Android's scalesPageToFit only covers Android):
 * this gives it the player's own width, on iOS too.
 */
export const FACEBOOK_VIEWPORT_SCRIPT = `(function () {
  var meta = document.createElement('meta');
  meta.name = 'viewport';
  meta.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';
  (document.head || document.documentElement).appendChild(meta);
})();
true;`;

export type FacebookNavigation = 'allow' | 'outside' | 'block';

/**
 * What the player's WebView may load: the player page itself and anything inside its frames. A tap
 * that would take the whole view somewhere else (Facebook's name, logo, "Share") opens outside.
 */
export function decideFacebookNavigation(
  url: string,
  isTopFrame: boolean | undefined,
  playerUrl: string,
): FacebookNavigation {
  if (url === playerUrl || url.startsWith('about:')) return 'allow';
  if (isTopFrame === false) return /^https:\/\//i.test(url) ? 'allow' : 'block';
  return /^https?:\/\//i.test(url) ? 'outside' : 'block';
}
