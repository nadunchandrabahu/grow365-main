import { FIRST_CONTENT_SCRIPT } from '@/features/reader/lib/pageScripts';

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
