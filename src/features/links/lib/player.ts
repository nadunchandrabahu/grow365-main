import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { z } from 'zod';

/**
 * The YouTube player in Lou's updates (the human's request, 2026-12-15): YouTube's own embedded
 * player (privacy-enhanced youtube-nocookie.com) inside a WebView, loaded from a small page of ours.
 *
 * YouTube's Required Minimum Functionality for embeds in apps:
 * - the app identifies itself with the HTTP Referer: the page's base URL is https://<app id>
 *   (the Android package / iOS bundle id), and the referrer isn't suppressed;
 * - the player is at least 200 × 200 (PLAYER_MIN_HEIGHT; the width is the card's);
 * - nothing is drawn over the player (our controls sit under it);
 * - one autoplaying player at a time (videoStore), started only once more than half of it is on
 *   screen: after a tap, or on its own as its post scrolls into view (2026-12-15).
 *   https://developers.google.com/youtube/terms/required-minimum-functionality
 *
 * The page talks back with two messages, checked with zod: the time (so full screen carries on
 * where the card was) and YouTube's error codes (so a video that can't be embedded offers YouTube).
 */

export const PLAYER_MIN_HEIGHT = 200;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/** https://<app id>, lower case: how YouTube knows the player is in Grow365. */
export function playerBaseUrl(): string {
  const config = Constants.expoConfig;
  const id = Platform.OS === 'ios' ? config?.ios?.bundleIdentifier : config?.android?.package;
  return `https://${(id ?? 'net.grow365.app').toLowerCase()}/`;
}

/** The page the WebView loads: the IFrame API player filling it, on the given background. */
export function playerHtml(videoId: string, start: number, background: string): string {
  if (!VIDEO_ID.test(videoId)) throw new Error('INVALID_VIDEO_ID');
  const from = Number.isInteger(start) && start > 0 ? start : 0;
  const color = /^#[0-9a-f]{3,8}$/i.test(background) ? background : 'black';
  return `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<meta name="referrer" content="strict-origin-when-cross-origin">
<style>html,body{margin:0;padding:0;height:100%;overflow:hidden;background:${color}}#player{position:absolute;top:0;left:0;width:100%;height:100%}</style>
</head><body><div id="player"></div>
<script>
function send(m){if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(JSON.stringify(m));}}
var player;
function onYouTubeIframeAPIReady(){
  player=new YT.Player('player',{width:'100%',height:'100%',videoId:${JSON.stringify(videoId)},
    host:'https://www.youtube-nocookie.com',
    playerVars:{autoplay:1,playsinline:1,rel:0,start:${from}},
    events:{onReady:function(e){e.target.playVideo();},onError:function(e){send({type:'error',code:Number(e.data)||0});}}});
  setInterval(function(){if(player&&player.getCurrentTime){send({type:'time',seconds:Math.floor(player.getCurrentTime()||0)});}},1000);
}
var tag=document.createElement('script');tag.src='https://www.youtube.com/iframe_api';document.head.appendChild(tag);
</script>
</body></html>`;
}

const Message = z.discriminatedUnion('type', [
  z.object({ type: z.literal('time'), seconds: z.number().int().min(0).max(864000) }),
  z.object({ type: z.literal('error'), code: z.number().int() }),
]);
export type PlayerMessage = z.infer<typeof Message>;

/** A message from the player page, or null for anything else (ignored silently). */
export function parsePlayerMessage(data: string): PlayerMessage | null {
  try {
    const parsed = Message.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export type PlayerNavigation = 'allow' | 'outside' | 'block';

/**
 * What the WebView may load: our page, and anything inside the player's frame. A tap that would
 * take the whole view somewhere else (YouTube's logo or title) opens outside the app instead.
 */
export function decidePlayerNavigation(
  url: string,
  isTopFrame: boolean | undefined,
  baseUrl: string,
): PlayerNavigation {
  if (url === baseUrl || url.startsWith('about:')) return 'allow';
  if (isTopFrame === false) return /^https:\/\//i.test(url) ? 'allow' : 'block';
  return /^https?:\/\//i.test(url) ? 'outside' : 'block';
}

/** YouTube's watch page for a video, for "Watch on YouTube". */
export function watchUrl(videoId: string, start = 0): string {
  return `https://www.youtube.com/watch?v=${videoId}${start > 0 ? `&t=${start}s` : ''}`;
}
