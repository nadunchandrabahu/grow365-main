import { useVideoStore } from '@/features/links/lib/videoStore';

// Videos in Lou's updates start on their own as they scroll into view, with sound (2026-12-15): the
// topmost one in view plays; one that scrolls away stops; one someone stopped waits for a tap.
const A = 'post-a:https://youtu.be/a';
const B = 'post-b:https://www.instagram.com/share/b';
const C = 'post-c:https://www.clapperapp.com/video/c';

const store = () => useVideoStore.getState();

beforeEach(() => {
  useVideoStore.setState({
    playing: null,
    feedCards: {},
    visible: [],
    autoplay: false,
    held: null,
  });
  store().join(A, 'post-a');
  store().join(B, 'post-b');
  store().join(C, 'post-c');
});

describe('videos that start as they scroll into view', () => {
  it('the topmost video in view starts', () => {
    store().setVisible(['post-x', 'post-b', 'post-c'], true);
    expect(store().playing).toBe(B);
  });

  it('scrolling on stops the one that left the view and starts the next', () => {
    store().setVisible(['post-a', 'post-b'], true);
    expect(store().playing).toBe(A);
    store().setVisible(['post-b', 'post-c'], true);
    expect(store().playing).toBe(B);
    // Back up again.
    store().setVisible(['post-a'], true);
    expect(store().playing).toBe(A);
  });

  it('a video still in view carries on while another comes into view', () => {
    store().setVisible(['post-a'], true);
    store().setVisible(['post-a', 'post-b'], true);
    expect(store().playing).toBe(A);
  });

  it('no video in view: nothing plays', () => {
    store().setVisible(['post-a'], true);
    store().setVisible(['post-x'], true);
    expect(store().playing).toBeNull();
  });

  it('a tapped video carries on while it stays in view', () => {
    store().setVisible(['post-a', 'post-b'], true);
    store().play(B);
    expect(store().playing).toBe(B);
    store().setVisible(['post-a', 'post-b', 'post-c'], true);
    expect(store().playing).toBe(B);
    // Scrolled away: it stops, and the video now in view starts.
    store().setVisible(['post-c'], true);
    expect(store().playing).toBe(C);
  });

  it('a video someone stopped waits for a tap until it has left the view', () => {
    store().setVisible(['post-a'], true);
    store().stop(A);
    expect(store().playing).toBeNull();
    store().setVisible(['post-a'], true);
    expect(store().playing).toBeNull();
    // With another in view, that one starts instead.
    store().setVisible(['post-a', 'post-b'], true);
    expect(store().playing).toBe(B);
    // Once A has left the view, it may start again when it comes back.
    store().setVisible(['post-c'], true);
    store().setVisible(['post-a'], true);
    expect(store().playing).toBe(A);
  });

  it('with Reduce Motion nothing starts on its own, and a tap still plays it', () => {
    store().setVisible(['post-a', 'post-b'], false);
    expect(store().playing).toBeNull();
    store().play(B);
    expect(store().playing).toBe(B);
    store().setVisible(['post-c'], false);
    expect(store().playing).toBeNull();
  });

  it('a card that comes into view after the feed reported it still starts', () => {
    store().leave(A);
    store().setVisible(['post-a'], true);
    expect(store().playing).toBeNull();
    store().join(A, 'post-a');
    expect(store().playing).toBe(A);
    // Its card going away stops it, and the next in view starts.
    store().setVisible(['post-a', 'post-b'], true);
    store().leave(A);
    expect(store().playing).toBe(B);
  });

  it('a video outside the feed (the composer, full screen) is left alone', () => {
    store().play('compose:https://youtu.be/a');
    store().setVisible(['post-a'], true);
    expect(store().playing).toBe('compose:https://youtu.be/a');
  });

  it('a tap on another video still stops the one playing (one at a time)', () => {
    store().setVisible(['post-a', 'post-b'], true);
    store().play(B);
    expect(store().playing).toBe(B);
  });
});
