import {
  decideFacebookNavigation,
  FACEBOOK_START_SCRIPT,
  FACEBOOK_VIEWPORT_SCRIPT,
  facebookMediaSize,
  facebookPlayerUrl,
  facebookWatchUrl,
} from '@/features/links/lib/facebook';

// Facebook videos in Lou's updates (2026-12-15): the player page the WebView loads, and the size
// a video takes in a card.
const ID = '1524370369546414';

describe('facebookPlayerUrl', () => {
  it('is Facebook’s embedded player for the video’s watch address, at the given size', () => {
    const url = facebookPlayerUrl(ID, 280.6, 498.2);
    expect(url.startsWith('https://www.facebook.com/plugins/video.php?')).toBe(true);
    expect(url).toContain(`href=${encodeURIComponent(`https://www.facebook.com/watch/?v=${ID}`)}`);
    expect(url).toContain('width=281');
    expect(url).toContain('height=498');
    expect(url).toContain('show_text=false');
    expect(url).toContain('autoplay=true');
  });

  it('takes only a numeric id: nothing saved can point the player elsewhere', () => {
    for (const bad of ['', '12a', '1/../../evil', 'https://evil.example', '1&href=x']) {
      expect(() => facebookPlayerUrl(bad, 300, 500)).toThrow('INVALID_VIDEO_ID');
    }
  });
});

describe('the player WebView', () => {
  const player = facebookPlayerUrl(ID, 300, 533);

  it('loads the player page; Facebook’s own frames load inside it', () => {
    expect(decideFacebookNavigation(player, true, player)).toBe('allow');
    expect(decideFacebookNavigation('about:blank', true, player)).toBe('allow');
    expect(decideFacebookNavigation('https://www.facebook.com/x/frame', false, player)).toBe(
      'allow',
    );
  });

  it('anything that would take the whole view elsewhere opens outside the app', () => {
    expect(decideFacebookNavigation('https://www.facebook.com/desiringGod', true, player)).toBe(
      'outside',
    );
    expect(decideFacebookNavigation(`${player}&extra=1`, true, player)).toBe('outside');
  });

  it('other schemes are blocked, in any frame', () => {
    expect(decideFacebookNavigation('intent://evil#Intent;end', true, player)).toBe('block');
    expect(decideFacebookNavigation('javascript:alert(1)', false, player)).toBe('block');
    expect(decideFacebookNavigation('http://plain.example/frame', false, player)).toBe('block');
  });

  it('the start script plays the video with sound, and sends nothing back', () => {
    expect(FACEBOOK_START_SCRIPT).toContain("document.querySelector('video')");
    expect(FACEBOOK_START_SCRIPT).toContain('video.muted = false');
    expect(FACEBOOK_START_SCRIPT).toContain('video.play()');
    expect(FACEBOOK_START_SCRIPT).not.toContain('postMessage');
    expect(FACEBOOK_START_SCRIPT).not.toMatch(/cookie|localStorage|fetch\(|XMLHttpRequest/);
    expect(FACEBOOK_START_SCRIPT.trim().endsWith('true;')).toBe(true);
  });

  it('the page gets the player’s own width (it sets no viewport; iPhones would shrink it)', () => {
    expect(FACEBOOK_VIEWPORT_SCRIPT).toContain('width=device-width, initial-scale=1');
    expect(FACEBOOK_VIEWPORT_SCRIPT).not.toContain('postMessage');
  });
});

describe('facebookMediaSize', () => {
  it('a wide video fills the card’s width', () => {
    expect(facebookMediaSize(360, 16 / 9, 500)).toEqual({ width: 360, height: 202.5 });
  });

  it('a vertical reel is as tall as allowed, and as wide as its shape then gives', () => {
    expect(facebookMediaSize(360, 0.5625, 500)).toEqual({ width: 281.25, height: 500 });
  });

  it('a reel in a narrow card that fits keeps the full width', () => {
    expect(facebookMediaSize(200, 0.5625, 500)).toEqual({ width: 200, height: 200 / 0.5625 });
  });

  it('never shorter than 200 (room for the player’s controls)', () => {
    expect(facebookMediaSize(300, 4, 500).height).toBe(200);
  });

  it('an unusable shape is taken as 16:9', () => {
    expect(facebookMediaSize(400, 0, 500)).toEqual({ width: 400, height: 225 });
  });
});

it('facebookWatchUrl opens the video in Facebook', () => {
  expect(facebookWatchUrl(ID)).toBe(`https://www.facebook.com/watch/?v=${ID}`);
});
