import { shouldRetryHome, toHomePages } from '@/features/home/api/homeStudies';

// Task 2.4: home_studies rows (SPEC §6) → exactly three pages, Yesterday / Today / Tomorrow.
const coverUrl = (path: string) => `https://cdn.test/study-covers/${path}`;

function row(relativeDay: -1 | 0 | 1, date: string, extra: Record<string, unknown> = {}) {
  return {
    id: `00000000-0000-4000-8000-00000000000${relativeDay + 2}`,
    study_date: date,
    relative_day: relativeDay,
    title: `Study ${date}`,
    cover_path: `${date}.jpg`,
    express_url: 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh',
    scripture_ref: 'Psalm 1',
    summary: 'Roots by the water.',
    ...extra,
  };
}

describe('toHomePages', () => {
  it('makes three pages in order, with public cover URLs', () => {
    const pages = toHomePages(
      [row(1, '2026-11-30'), row(-1, '2026-11-28'), row(0, '2026-11-29')],
      '2026-11-29',
      coverUrl,
    );
    expect(pages.map((p) => [p.relativeDay, p.date, p.study?.title])).toEqual([
      [-1, '2026-11-28', 'Study 2026-11-28'],
      [0, '2026-11-29', 'Study 2026-11-29'],
      [1, '2026-11-30', 'Study 2026-11-30'],
    ]);
    expect(pages[1]?.study).toEqual({
      id: '00000000-0000-4000-8000-000000000002',
      title: 'Study 2026-11-29',
      scriptureRef: 'Psalm 1',
      summary: 'Roots by the water.',
      coverUrl: 'https://cdn.test/study-covers/2026-11-29.jpg',
    });
  });

  it('keeps an empty page for a day without a study, with its date', () => {
    const pages = toHomePages(
      [row(-1, '2026-11-28'), row(0, '2026-11-29')],
      '2026-11-29',
      coverUrl,
    );
    expect(pages[2]).toEqual({ relativeDay: 1, date: '2026-11-30', study: null });
  });

  it('takes "today" from the server when it can (the profile timezone wins over the phone’s)', () => {
    // The phone thinks it's the 30th; the server's rows say today is the 29th.
    const pages = toHomePages([row(0, '2026-11-29')], '2026-11-30', coverUrl);
    expect(pages.map((p) => p.date)).toEqual(['2026-11-28', '2026-11-29', '2026-11-30']);
  });

  it('uses the phone’s date when there are no studies at all', () => {
    const pages = toHomePages([], '2027-01-01', coverUrl);
    expect(pages).toEqual([
      { relativeDay: -1, date: '2026-12-31', study: null },
      { relativeDay: 0, date: '2027-01-01', study: null },
      { relativeDay: 1, date: '2027-01-02', study: null },
    ]);
  });

  it('leaves the cover out when a study has none, and the scripture when blank', () => {
    const pages = toHomePages(
      [row(0, '2026-11-29', { cover_path: null, scripture_ref: null })],
      '2026-11-29',
      coverUrl,
    );
    expect(pages[1]?.study).toMatchObject({ coverUrl: null, scriptureRef: null });
  });

  it('gives no summary when it is blank, null or missing (a backend before the summary column)', () => {
    const pages = toHomePages(
      [
        row(-1, '2026-11-28', { summary: '   ' }),
        row(0, '2026-11-29', { summary: null }),
        row(1, '2026-11-30', { summary: undefined }),
      ],
      '2026-11-29',
      coverUrl,
    );
    expect(pages.map((p) => p.study?.summary)).toEqual([null, null, null]);
  });

  it('rejects a response that isn’t what the server promises', () => {
    expect(() => toHomePages([{ id: 'x' }], '2026-11-29', coverUrl)).toThrow();
    expect(() => toHomePages('nope', '2026-11-29', coverUrl)).toThrow();
    expect(() =>
      toHomePages([row(0, '2026-11-29', { relative_day: 2 })], '2026-11-29', coverUrl),
    ).toThrow();
  });
});

describe('shouldRetryHome', () => {
  const offline = { message: 'TypeError: Network request failed', code: '' };
  const serverError = { message: 'boom', code: 'XX000' };

  it('doesn’t retry while offline', () => {
    expect(shouldRetryHome(0, offline)).toBe(false);
  });

  it('retries any other failure once', () => {
    expect(shouldRetryHome(0, serverError)).toBe(true);
    expect(shouldRetryHome(1, serverError)).toBe(false);
  });
});
