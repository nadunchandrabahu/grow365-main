import {
  FIRST_CONTENT_SCRIPT,
  READER_SCRIPTS,
  SECTION_CHECK_MS,
  SECTION_SCRIPT,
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

// 6.1f "I did it": the page's section headings, with where each sits on screen (px from the top
// of the viewport), the way getBoundingClientRect reports them whichever element scrolls. With
// `cards`, each heading sits in its own card (Adobe's page mode, 2026-12-13): a box `height` px
// tall from `cardOffset` px above the heading, inside one page box that holds all the headings.
type Heading = { textContent: string; top: number; hidden: boolean };

function fakeSectionPage(
  titles: string[],
  { height = 800, cards = false, cardHeight = 400, cardOffset = 30 } = {},
) {
  const posted: string[] = [];
  const headings: Heading[] = titles.map((textContent, i) => ({
    textContent,
    top: 1000 + i * 600,
    hidden: false,
  }));
  const listeners: { type: string; options: unknown; listener: () => void }[] = [];
  const window: Record<string, unknown> = {
    innerHeight: height,
    ReactNativeWebView: { postMessage: (data: string) => posted.push(data) },
    addEventListener: (type: string, listener: () => void, options: unknown) =>
      listeners.push({ type, listener, options }),
    getComputedStyle: (el: { hidden?: boolean }) => ({
      visibility: el.hidden ? 'hidden' : 'visible',
    }),
  };
  const elements = (): unknown[] => headings.map(element);
  const page = { parentElement: null, querySelectorAll: elements };
  function element(h: Heading) {
    const heading = {
      textContent: h.textContent,
      parentElement: page as unknown,
      getBoundingClientRect: () => ({ top: h.top, bottom: h.top + 40 }),
    };
    if (cards) {
      heading.parentElement = {
        parentElement: page,
        hidden: h.hidden,
        querySelectorAll: () => [heading],
        getBoundingClientRect: () => ({
          top: h.top - cardOffset,
          bottom: h.top - cardOffset + cardHeight,
        }),
      };
    }
    return heading;
  }
  const document = { querySelectorAll: elements, addEventListener: window.addEventListener };
  const named = (title: string) => {
    const heading = headings.find((h) => h.textContent === title);
    if (!heading) throw new Error(`no heading ${title}`);
    return heading;
  };
  return {
    posted,
    listeners,
    run: () => new Function('window', 'document', SECTION_SCRIPT)(window, document),
    /** Scrolls so that the heading's top sits `top` px from the top of the screen. */
    scrollTo: (title: string, top: number) => {
      const shift = named(title).top - top;
      for (const h of headings) h.top -= shift;
      for (const l of listeners) if (l.type === 'scroll') l.listener();
    },
    /** Moves the headings without a scroll event (images loading above them). */
    shift: (by: number) => {
      for (const h of headings) h.top += by;
    },
    /** Moves one heading on its own (page mode's cards aren't in document order). */
    place: (title: string, top: number, hidden = false) => {
      Object.assign(named(title), { top, hidden });
    },
  };
}

const TEMPLATE = ['PRAY', 'Read', 'Process', 'Peek', 'Practice', 'Ponder'];
const ON = '{"type":"section","practice":true}';
const OFF = '{"type":"section","practice":false}';

describe('SECTION_SCRIPT', () => {
  it('says whether the Practice section is on screen, only when that changes', () => {
    const page = fakeSectionPage(TEMPLATE);
    page.run();
    jest.advanceTimersByTime(SECTION_CHECK_MS);
    expect(page.posted).toEqual([OFF]);

    page.scrollTo('Peek', 100);
    jest.advanceTimersByTime(SECTION_CHECK_MS);
    expect(page.posted).toEqual([OFF]);

    // Practice's heading comes up past the bottom fifth of the screen.
    page.scrollTo('Practice', 500);
    jest.advanceTimersByTime(SECTION_CHECK_MS);
    expect(page.posted).toEqual([OFF, ON]);

    // Still reading it, heading scrolled away, Ponder not yet up.
    page.scrollTo('Practice', -300);
    page.scrollTo('Practice', -350);
    jest.advanceTimersByTime(SECTION_CHECK_MS);
    expect(page.posted).toEqual([OFF, ON]);

    // Ponder's heading reaches the top fifth: Practice has gone.
    page.scrollTo('Ponder', 100);
    jest.advanceTimersByTime(SECTION_CHECK_MS);
    expect(page.posted).toEqual([OFF, ON, OFF]);

    // And back up again.
    page.scrollTo('Practice', 300);
    jest.advanceTimersByTime(SECTION_CHECK_MS);
    expect(page.posted).toEqual([OFF, ON, OFF, ON]);
  });

  it('is not fooled by a heading just peeking in at the very bottom', () => {
    const page = fakeSectionPage(TEMPLATE);
    page.run();
    page.scrollTo('Practice', 760);
    jest.advanceTimersByTime(SECTION_CHECK_MS);
    expect(page.posted).toEqual([OFF]);
  });

  it('matches the heading whatever its case and spacing', () => {
    const page = fakeSectionPage(['Peek', '  PRACTICE\n', 'Ponder']);
    page.run();
    page.scrollTo('  PRACTICE\n', 200);
    jest.advanceTimersByTime(SECTION_CHECK_MS);
    expect(page.posted).toEqual([ON]);
  });

  it('keeps Practice on to the end of the page when it is the last section', () => {
    const page = fakeSectionPage(['Peek', 'Practice']);
    page.run();
    page.scrollTo('Practice', -5000);
    jest.advanceTimersByTime(SECTION_CHECK_MS);
    expect(page.posted).toEqual([ON]);
  });

  it('stays off on a study without a Practice heading', () => {
    const page = fakeSectionPage(['PRAY', 'Read', 'Practical steps', 'Ponder']);
    page.run();
    for (const top of [700, 400, 100, -200]) {
      page.scrollTo('Practical steps', top);
      jest.advanceTimersByTime(SECTION_CHECK_MS);
    }
    expect(page.posted).toEqual([OFF]);
  });

  it('notices the page moving without a scroll (images loading above)', () => {
    const page = fakeSectionPage(TEMPLATE);
    page.run();
    page.scrollTo('Practice', 300);
    jest.advanceTimersByTime(SECTION_CHECK_MS);
    expect(page.posted).toEqual([ON]);
    page.shift(2000);
    jest.advanceTimersByTime(1_000);
    expect(page.posted).toEqual([ON, OFF]);
  });

  it('listens passively for scrolls of any element, once however often injected', () => {
    const page = fakeSectionPage(TEMPLATE);
    page.run();
    page.run();
    const scrolls = page.listeners.filter((l) => l.type === 'scroll');
    expect(scrolls).toHaveLength(1);
    expect(scrolls[0].options).toEqual({ capture: true, passive: true });
  });

  describe("in Adobe's page mode, where each section is a card moved on its own", () => {
    it('is on while the Practice card is on screen, whatever order the cards are in', () => {
      const page = fakeSectionPage(TEMPLATE, { cards: true });
      page.run();
      // Read on screen, the rest parked below it, as on the emulator.
      page.place('Read', 200);
      page.place('Practice', 1000);
      page.place('Ponder', 1000);
      jest.advanceTimersByTime(SECTION_CHECK_MS);
      expect(page.posted).toEqual([OFF]);

      // The Practice card's text fills the middle; its heading has scrolled away above.
      page.place('Practice', -200);
      jest.advanceTimersByTime(1_000);
      expect(page.posted).toEqual([OFF, ON]);

      // Only its last line is left at the top (card bottom at 110 of 800): off.
      page.place('Practice', -260);
      jest.advanceTimersByTime(1_000);
      expect(page.posted).toEqual([OFF, ON, OFF]);
    });

    it('waits for the Practice heading itself, not a photo at the top of its card', () => {
      // Static mode (2026-12-13): the card starts about 350 px above its heading.
      const page = fakeSectionPage(TEMPLATE, { cards: true, cardOffset: 350, cardHeight: 700 });
      page.run();
      page.place('Practice', 900);
      jest.advanceTimersByTime(SECTION_CHECK_MS);
      expect(page.posted).toEqual([OFF]);
      page.place('Practice', 600);
      jest.advanceTimersByTime(1_000);
      expect(page.posted).toEqual([OFF, ON]);
    });

    it('ignores a Practice card the page has hidden', () => {
      const page = fakeSectionPage(TEMPLATE, { cards: true });
      page.run();
      page.place('Practice', 300, true);
      jest.advanceTimersByTime(SECTION_CHECK_MS);
      expect(page.posted).toEqual([OFF]);
      page.place('Practice', 300, false);
      jest.advanceTimersByTime(1_000);
      expect(page.posted).toEqual([OFF, ON]);
    });
  });

  it('sends only the section signal, never app data, and is injected with the others', () => {
    expect(SECTION_SCRIPT).not.toMatch(/supabase|token|session|localStorage|cookie/i);
    expect(READER_SCRIPTS).toContain(SECTION_SCRIPT);
  });
});
