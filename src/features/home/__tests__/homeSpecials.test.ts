import { toHomeSpecials, type HomeSpecials } from '@/features/home/api/homeSpecials';
import type { HomePage } from '@/features/home/api/homeStudies';
import { carouselCards } from '@/features/home/components/StudyCarousel';

// 6.1g (SPEC R14): home_specials() rows → the special cards.
const cover = (path: string) => `https://storage.test/study-covers/${path}`;

function special(overrides: Record<string, unknown> = {}) {
  return {
    id: '00000000-0000-4000-8000-000000000025',
    study_date: '2026-12-25',
    special_label: 'Christmas',
    title: 'The Word became flesh',
    cover_path: '2026-12-25-christmas.jpg',
    scripture_ref: 'John 1:14',
    summary: '  God with us.  ',
    opens_on: '2026-12-11',
    closes_on: '2027-01-08',
    is_open: true,
    ...overrides,
  };
}

describe('toHomeSpecials', () => {
  it('maps open specials in the server’s order, with cover URLs and trimmed summaries', () => {
    const newYear = special({
      id: '00000000-0000-4000-8000-000000000101',
      study_date: '2027-01-01',
      special_label: 'New Year',
      title: 'A new year',
      cover_path: null,
      summary: '   ',
      closes_on: '2027-01-15',
    });
    expect(toHomeSpecials([special(), newYear], cover)).toEqual({
      open: [
        {
          id: '00000000-0000-4000-8000-000000000025',
          label: 'Christmas',
          studyDate: '2026-12-25',
          closesOn: '2027-01-08',
          title: 'The Word became flesh',
          scriptureRef: 'John 1:14',
          summary: 'God with us.',
          coverUrl: 'https://storage.test/study-covers/2026-12-25-christmas.jpg',
        },
        {
          id: '00000000-0000-4000-8000-000000000101',
          label: 'New Year',
          studyDate: '2027-01-01',
          closesOn: '2027-01-15',
          title: 'A new year',
          scriptureRef: 'John 1:14',
          summary: null,
          coverUrl: null,
        },
      ],
      next: null,
    });
  });

  it('keeps the next special apart from the open ones', () => {
    const easter = special({
      id: '00000000-0000-4000-8000-000000000328',
      study_date: '2027-03-28',
      special_label: 'Easter',
      opens_on: '2027-03-14',
      closes_on: '2027-04-11',
      is_open: false,
    });
    expect(toHomeSpecials([easter], cover)).toEqual({
      open: [],
      next: { label: 'Easter', opensOn: '2027-03-14' },
    });
  });

  it('reads no rows (or null) as nothing open and nothing next', () => {
    expect(toHomeSpecials([], cover)).toEqual({ open: [], next: null });
    expect(toHomeSpecials(null, cover)).toEqual({ open: [], next: null });
  });

  it('rejects a row of the wrong shape', () => {
    expect(() => toHomeSpecials([special({ is_open: 'yes' })], cover)).toThrow();
    expect(() => toHomeSpecials([special({ closes_on: '8 Jan' })], cover)).toThrow();
  });
});

describe('carouselCards', () => {
  const pages: HomePage[] = [-1, 0, 1].map((relativeDay) => ({
    relativeDay: relativeDay as -1 | 0 | 1,
    date: `2026-12-2${4 + relativeDay}`,
    study: null,
  }));
  const open = toHomeSpecials([special()], cover).open;

  it('is the three days while the specials are unknown', () => {
    expect(carouselCards(pages, undefined).map((card) => card.kind)).toEqual(['day', 'day', 'day']);
  });

  it('adds one quiet card when no special is open, carrying the next one', () => {
    const specials: HomeSpecials = { open: [], next: { label: 'Easter', opensOn: '2027-03-14' } };
    const cards = carouselCards(pages, specials);
    expect(cards.map((card) => card.kind)).toEqual(['day', 'day', 'day', 'special-empty']);
    expect(cards[3]).toMatchObject({ next: { label: 'Easter' } });
  });

  it('adds a card for each open special, after Tomorrow', () => {
    const second = { ...open[0]!, id: 'second', label: 'New Year' };
    const cards = carouselCards(pages, { open: [open[0]!, second], next: null });
    expect(cards.map((card) => card.kind)).toEqual(['day', 'day', 'day', 'special', 'special']);
    expect(cards.slice(3)).toMatchObject([
      { index: 0 },
      { index: 1, special: { label: 'New Year' } },
    ]);
    expect(new Set(cards.map((card) => card.key)).size).toBe(5);
  });
});
