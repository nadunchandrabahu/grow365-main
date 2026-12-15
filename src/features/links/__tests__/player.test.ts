import {
  decidePlayerNavigation,
  parsePlayerMessage,
  playerBaseUrl,
  playerHtml,
  watchUrl,
} from '@/features/links/lib/player';

const BASE = 'https://net.grow365.app.dev/';

describe('the YouTube player page', () => {
  it('identifies the app to YouTube: https://<app id>, lower case', () => {
    expect(playerBaseUrl()).toMatch(/^https:\/\/[a-z0-9.]+\/$/);
  });

  it('plays the video from where it was, in the privacy-enhanced player', () => {
    const html = playerHtml('jNQXAC9IVRw', 42, '#0B1E33');
    expect(html).toContain('videoId:"jNQXAC9IVRw"');
    expect(html).toContain('start:42');
    expect(html).toContain("host:'https://www.youtube-nocookie.com'");
    expect(html).toContain('playsinline:1');
    expect(html).toContain('background:#0B1E33');
    expect(html).toContain('strict-origin-when-cross-origin');
  });

  it('refuses anything that isn’t a video id, and odd starts or colours', () => {
    expect(() => playerHtml('"><script>', 0, '#000')).toThrow('INVALID_VIDEO_ID');
    expect(playerHtml('jNQXAC9IVRw', -5, 'red;}</style>')).toContain('start:0');
    expect(playerHtml('jNQXAC9IVRw', 1.5, 'x')).toContain('background:black');
  });

  it('reads only the messages it sends', () => {
    expect(parsePlayerMessage('{"type":"time","seconds":12}')).toEqual({
      type: 'time',
      seconds: 12,
    });
    expect(parsePlayerMessage('{"type":"error","code":150}')).toEqual({ type: 'error', code: 150 });
    for (const data of [
      'nope',
      '{}',
      '{"type":"time","seconds":-1}',
      '{"type":"time","seconds":"12"}',
      '{"type":"open","url":"https://evil.example"}',
    ]) {
      expect(parsePlayerMessage(data)).toBeNull();
    }
  });
});

describe('decidePlayerNavigation', () => {
  it('loads our page and whatever happens inside the player frame', () => {
    expect(decidePlayerNavigation(BASE, true, BASE)).toBe('allow');
    expect(decidePlayerNavigation('about:blank', true, BASE)).toBe('allow');
    expect(
      decidePlayerNavigation('https://www.youtube-nocookie.com/embed/jNQXAC9IVRw', false, BASE),
    ).toBe('allow');
  });

  it('sends a tap that leaves the player (YouTube’s logo or title) outside the app', () => {
    expect(decidePlayerNavigation('https://www.youtube.com/watch?v=jNQXAC9IVRw', true, BASE)).toBe(
      'outside',
    );
    expect(decidePlayerNavigation('https://example.org/', undefined, BASE)).toBe('outside');
  });

  it('blocks anything else', () => {
    expect(decidePlayerNavigation('intent://scan/#Intent;end', true, BASE)).toBe('block');
    expect(decidePlayerNavigation('javascript:alert(1)', false, BASE)).toBe('block');
    expect(decidePlayerNavigation('file:///etc/hosts', true, BASE)).toBe('block');
  });

  it('YouTube’s watch page, from a time', () => {
    expect(watchUrl('jNQXAC9IVRw')).toBe('https://www.youtube.com/watch?v=jNQXAC9IVRw');
    expect(watchUrl('jNQXAC9IVRw', 42)).toBe('https://www.youtube.com/watch?v=jNQXAC9IVRw&t=42s');
  });
});

describe('the full-screen route’s params', () => {
  // Imported here so the route's checks run without rendering it.
  const { videoParams } = jest.requireActual<
    typeof import('@/features/links/components/VideoScreen')
  >('@/features/links/components/VideoScreen');

  it('takes a video id, a start in whole seconds and a title', () => {
    expect(videoParams({ id: 'jNQXAC9IVRw', t: '37', title: ' He is risen ' })).toEqual({
      id: 'jNQXAC9IVRw',
      start: 37,
      title: 'He is risen',
    });
  });

  it('drops anything else', () => {
    expect(videoParams({ id: '../../etc', t: '-3', title: '' })).toEqual({
      id: null,
      start: 0,
      title: null,
    });
    expect(videoParams({ id: ['jNQXAC9IVRw'], t: '1e9' })).toEqual({
      id: null,
      start: 0,
      title: null,
    });
  });
});

describe('a video that starts on its own as it scrolls into view (2026-12-15)', () => {
  it('YouTube’s player starts with sound, the same page as after a tap', () => {
    const html = playerHtml('dQw4w9WgXcQ', 0, '#000000');
    expect(html).toContain('autoplay:1');
    expect(html).toContain('onReady:function(e){e.target.playVideo();}');
    expect(html).not.toMatch(/mute/i);
  });
});
