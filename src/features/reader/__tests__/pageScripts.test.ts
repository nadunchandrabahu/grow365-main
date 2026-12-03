import {
  FIRST_CONTENT_SCRIPT,
  READER_SCRIPTS,
  TAP_SCRIPT,
  TAP_SETTLE_MS,
} from '@/features/reader/lib/pageScripts';

// Task 2.5: the script the reader injects into the study page. It runs here against a fake page
// (window, performance, PerformanceObserver), the way the WebView would run it.
type PaintEntry = { name: string };

function fakePage({ observer = true }: { observer?: boolean } = {}) {
  const posted: string[] = [];
  const paints: PaintEntry[] = [];
  let observe: ((entries: PaintEntry[]) => void) | null = null;
  const window: Record<string, unknown> = {
    ReactNativeWebView: { postMessage: (data: string) => posted.push(data) },
  };
  const performance = { getEntriesByType: (type: string) => (type === 'paint' ? paints : []) };
  const PerformanceObserver = observer
    ? class {
        constructor(callback: (list: { getEntries: () => PaintEntry[] }) => void) {
          observe = (entries) => callback({ getEntries: () => entries });
        }
        observe() {}
      }
    : class {
        constructor() {
          throw new Error('not supported');
        }
      };
  // Runs the page script the way the WebView does.
  const run = () =>
    new Function('window', 'performance', 'PerformanceObserver', FIRST_CONTENT_SCRIPT)(
      window,
      performance,
      PerformanceObserver,
    );
  return {
    posted,
    run,
    paint: () => {
      paints.push({ name: 'first-contentful-paint' });
      observe?.([{ name: 'first-contentful-paint' }]);
    },
  };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('FIRST_CONTENT_SCRIPT', () => {
  it('says "content" once the page paints its first content', () => {
    const page = fakePage();
    page.run();
    expect(page.posted).toEqual([]);
    page.paint();
    jest.advanceTimersByTime(1_000);
    expect(page.posted).toEqual(['{"type":"content"}']);
  });

  it('runs once per page however many times it is injected', () => {
    const page = fakePage();
    page.run();
    page.run();
    page.run();
    page.paint();
    jest.advanceTimersByTime(5_000);
    expect(page.posted).toEqual(['{"type":"content"}']);
  });

  it('still notices the paint where PerformanceObserver is missing', () => {
    const page = fakePage({ observer: false });
    page.run();
    jest.advanceTimersByTime(2_000);
    expect(page.posted).toEqual([]);
    page.paint();
    jest.advanceTimersByTime(300);
    expect(page.posted).toEqual(['{"type":"content"}']);
  });

  it('stops checking after 30 s if nothing ever paints', () => {
    const page = fakePage({ observer: false });
    page.run();
    jest.advanceTimersByTime(31_000);
    page.paint();
    jest.advanceTimersByTime(5_000);
    expect(page.posted).toEqual([]);
  });

  it('sends only the content signal, never app data', () => {
    expect(FIRST_CONTENT_SCRIPT).not.toMatch(/supabase|token|session|localStorage|cookie/i);
  });
});

// 2026-12-04: the tap listener for full-screen reading, run against a fake page that dispatches
// touch events the way a WebView would.
type Listener = (event: Record<string, unknown>) => void;

function tapPage() {
  const posted: string[] = [];
  const listeners: Record<string, Listener[]> = {};
  const added: { type: string; options: unknown }[] = [];
  let selection = '';
  const window: Record<string, unknown> = {
    scrollX: 0,
    scrollY: 0,
    ReactNativeWebView: { postMessage: (data: string) => posted.push(data) },
    getSelection: () => selection,
    addEventListener: (type: string, listener: Listener, options: unknown) => {
      (listeners[type] ??= []).push(listener);
      added.push({ type, options });
    },
  };
  const fire = (type: string, event: Record<string, unknown>) =>
    listeners[type]?.forEach((listener) => listener(event));
  const plain = { closest: () => null };
  const link = { closest: (selector: string) => (selector.includes('a,') ? {} : null) };
  const touch = (x: number, y: number) => ({ clientX: x, clientY: y });
  /** A finger down and up, `holdMs` apart, `moveTo` on the way if given. */
  const tap = ({
    target = plain,
    holdMs = 80,
    moveTo,
  }: { target?: unknown; holdMs?: number; moveTo?: [number, number] } = {}) => {
    fire('touchstart', { touches: [touch(100, 200)], target });
    if (moveTo) fire('touchmove', { touches: [touch(...moveTo)], target });
    jest.advanceTimersByTime(holdMs);
    fire('touchend', { touches: [], target });
  };
  return {
    posted,
    added,
    window,
    tap,
    fire,
    link,
    select: (text: string) => (selection = text),
    run: () => new Function('window', TAP_SCRIPT)(window),
  };
}

describe('TAP_SCRIPT', () => {
  it('says "tap" for a quick touch on the page, once it’s clear it wasn’t a double tap', () => {
    const page = tapPage();
    page.run();
    page.tap();
    expect(page.posted).toEqual([]);
    jest.advanceTimersByTime(TAP_SETTLE_MS);
    expect(page.posted).toEqual(['{"type":"tap"}']);
  });

  it('only listens: passive listeners that never block the page', () => {
    const page = tapPage();
    page.run();
    expect(page.added.map((a) => a.type)).toEqual([
      'touchstart',
      'touchmove',
      'touchcancel',
      'touchend',
    ]);
    for (const { options } of page.added) {
      expect(options).toEqual({ capture: true, passive: true });
    }
  });

  it('ignores a double tap (the page zooms), a drag, a long press and a scroll', () => {
    const page = tapPage();
    page.run();
    page.tap();
    jest.advanceTimersByTime(100);
    page.tap();
    page.tap({ moveTo: [100, 260] });
    page.tap({ holdMs: 600 });
    page.fire('touchstart', { touches: [{ clientX: 1, clientY: 1 }], target: {} });
    page.window.scrollY = 300; // a fling caught by the finger
    page.fire('touchend', { touches: [], target: { closest: () => null } });
    jest.advanceTimersByTime(1_000);
    expect(page.posted).toEqual([]);
  });

  it('leaves the page’s own links and buttons alone, and text being selected', () => {
    const page = tapPage();
    page.run();
    page.tap({ target: page.link });
    page.select('Blessed is the one');
    page.tap();
    jest.advanceTimersByTime(1_000);
    expect(page.posted).toEqual([]);
  });

  it('ignores two-finger touches (pinch to zoom)', () => {
    const page = tapPage();
    page.run();
    page.fire('touchstart', {
      touches: [
        { clientX: 1, clientY: 1 },
        { clientX: 50, clientY: 50 },
      ],
      target: {},
    });
    page.fire('touchend', { touches: [], target: { closest: () => null } });
    jest.advanceTimersByTime(1_000);
    expect(page.posted).toEqual([]);
  });

  it('listens once however many times it is injected', () => {
    const page = tapPage();
    page.run();
    page.run();
    page.tap();
    jest.advanceTimersByTime(TAP_SETTLE_MS);
    expect(page.posted).toEqual(['{"type":"tap"}']);
    expect(page.added).toHaveLength(4);
  });

  it('sends only the tap signal, never app data, and is injected with the content script', () => {
    expect(TAP_SCRIPT).not.toMatch(/supabase|token|session|localStorage|cookie/i);
    expect(READER_SCRIPTS).toContain(FIRST_CONTENT_SCRIPT);
    expect(READER_SCRIPTS).toContain(TAP_SCRIPT);
  });
});
