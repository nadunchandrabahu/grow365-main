import {
  decideInstagramNavigation,
  INSTAGRAM_START_SCRIPT,
  instagramPlayerUrl,
  instagramStyleScript,
} from '@/features/links/lib/instagram';

// Instagram videos in Lou's updates (2026-12-15): the embed page the WebView loads and the scripts
// that lay it out for the phone and start the video.
const CODE = 'CVyZ5ZOhCYI';
const PLAYER = `https://www.instagram.com/p/${CODE}/embed/`;

describe('instagramPlayerUrl', () => {
  it('is Instagram’s embed page for the post', () => {
    expect(instagramPlayerUrl(CODE)).toBe(PLAYER);
  });

  it('takes only a post code: nothing saved can point the player elsewhere', () => {
    for (const bad of ['', 'abc', 'a/../../evil', 'https://evil.example', 'C"><script>', 'a?b=c']) {
      expect(() => instagramPlayerUrl(bad)).toThrow('INVALID_POST_CODE');
    }
  });
});

describe('the scripts added to Instagram’s page', () => {
  it('give the page the phone’s width and let the video alone fill the player, whole', () => {
    const script = instagramStyleScript('#001a33');
    expect(script).toContain('width=device-width');
    expect(script).toContain('object-fit:contain');
    expect(script).toContain('background:#001a33');
  });

  it('take only a colour for the background, nothing that could break out of the page', () => {
    expect(instagramStyleScript("red'};alert(1);//")).toContain('background:black');
    expect(instagramStyleScript("red'};alert(1);//")).not.toContain('alert');
  });

  it('start the video with sound and the phone’s own controls, and send nothing back', () => {
    expect(INSTAGRAM_START_SCRIPT).toContain('video.controls = true');
    expect(INSTAGRAM_START_SCRIPT).toContain('video.muted = false');
    expect(INSTAGRAM_START_SCRIPT).toContain('video.play()');
    expect(INSTAGRAM_START_SCRIPT).not.toContain('postMessage');
    expect(instagramStyleScript('#000000')).not.toContain('postMessage');
  });
});

describe('decideInstagramNavigation', () => {
  it('loads the embed page (with Instagram’s own query) and what its frames load', () => {
    expect(decideInstagramNavigation(PLAYER, true, PLAYER)).toBe('allow');
    expect(decideInstagramNavigation(`${PLAYER}?_fb_noscript=1`, true, PLAYER)).toBe('allow');
    expect(decideInstagramNavigation('about:blank', true, PLAYER)).toBe('allow');
    expect(decideInstagramNavigation('https://www.instagram.com/x', false, PLAYER)).toBe('allow');
    expect(decideInstagramNavigation('intent://evil', false, PLAYER)).toBe('block');
  });

  it('opens anything else outside the app: the post, the account, a look-alike page', () => {
    for (const url of [
      `https://www.instagram.com/p/${CODE}/?utm_source=ig_embed`,
      'https://www.instagram.com/grow365net/',
      `${PLAYER}evil`,
      'https://evil.example/',
    ]) {
      expect(decideInstagramNavigation(url, true, PLAYER)).toBe('outside');
    }
    expect(decideInstagramNavigation('intent://evil', true, PLAYER)).toBe('block');
    expect(decideInstagramNavigation('file:///etc/hosts', true, PLAYER)).toBe('block');
  });
});
