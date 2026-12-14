import {
  keptWithoutBookmark,
  shouldRetryLibrary,
  toLibraryStudies,
  withBookmark,
  type LibraryStudy,
} from '@/features/library/api/library';
import { keptBecause } from '@/features/library/components/MyStudiesList';
import { bookmarkErrorMessage } from '@/lib/errors';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const cover = (path: string) => `https://storage.test/${path}`;

const ROW = {
  study_id: ID(1),
  study_date: '2026-11-19',
  title: 'Blessed is the man',
  cover_path: '2026-11-19.jpg',
  bookmarked: true,
  journal_count: 2,
  post_count: 0,
  accessible: true,
};

const study = (n: number, date: string, extra: Partial<LibraryStudy> = {}): LibraryStudy => ({
  id: ID(n),
  date,
  title: `Study ${n}`,
  coverUrl: null,
  bookmarked: true,
  journalCount: 0,
  postCount: 0,
  accessible: true,
  specialLabel: null,
  ...extra,
});

describe('toLibraryStudies', () => {
  it('maps my_library rows, building the cover URL from its path', () => {
    expect(toLibraryStudies([ROW, { ...ROW, study_id: ID(2), cover_path: null }], cover)).toEqual([
      {
        id: ID(1),
        date: '2026-11-19',
        title: 'Blessed is the man',
        coverUrl: 'https://storage.test/2026-11-19.jpg',
        bookmarked: true,
        journalCount: 2,
        postCount: 0,
        accessible: true,
        specialLabel: null,
      },
      expect.objectContaining({ id: ID(2), coverUrl: null }),
    ]);
  });

  it('carries a special’s label (6.1g)', () => {
    expect(toLibraryStudies([{ ...ROW, special_label: 'Easter' }], cover)[0]?.specialLabel).toBe(
      'Easter',
    );
  });

  it.each([
    ['a missing accessible flag', { ...ROW, accessible: undefined }],
    ['a bad date', { ...ROW, study_date: '19/11/2026' }],
    ['a negative count', { ...ROW, journal_count: -1 }],
    ['a non-uuid id', { ...ROW, study_id: 'x' }],
  ])('rejects %s', (_name, row) => {
    expect(() => toLibraryStudies([row], cover)).toThrow();
  });
});

describe('withBookmark', () => {
  const library = [study(3, '2026-11-29'), study(1, '2026-11-10')];

  it('adds a newly bookmarked study in date order, newest first', () => {
    // The reader passes its whole study; only the library's fields are kept.
    const readerStudy = {
      id: ID(2),
      date: '2026-11-20',
      title: 'New',
      coverUrl: null,
      pageUrl: 'https://x',
      specialLabel: null,
    };
    const next = withBookmark(library, readerStudy, true);
    expect(next.map((s) => s.id)).toEqual([ID(3), ID(2), ID(1)]);
    expect(next[1]).toEqual({
      id: ID(2),
      date: '2026-11-20',
      title: 'New',
      coverUrl: null,
      bookmarked: true,
      journalCount: 0,
      postCount: 0,
      accessible: true,
      specialLabel: null,
    });
  });

  it('lists a newly bookmarked special after the daily study of its date, like the server (6.1g)', () => {
    const daily = study(5, '2026-12-25');
    const special = {
      id: ID(6),
      date: '2026-12-25',
      title: 'The Word became flesh',
      coverUrl: null,
      specialLabel: 'Christmas',
    };
    expect(withBookmark([daily], special, true).map((s) => s.id)).toEqual([ID(5), ID(6)]);
    expect(withBookmark([daily], special, true)[1]?.specialLabel).toBe('Christmas');
  });

  it('marks a study already listed for its journal entries as bookmarked', () => {
    const journaled = [study(2, '2026-11-20', { bookmarked: false, journalCount: 1 })];
    expect(withBookmark(journaled, journaled[0]!, true)).toEqual([
      { ...journaled[0], bookmarked: true },
    ]);
  });

  it('drops a study whose only reason to be listed was the bookmark', () => {
    expect(withBookmark(library, library[1]!, false).map((s) => s.id)).toEqual([ID(3)]);
  });

  it('keeps a study with journal entries or group posts, unbookmarked', () => {
    const kept = [
      study(2, '2026-11-20', { journalCount: 1 }),
      study(4, '2026-11-11', { postCount: 1 }),
    ];
    expect(withBookmark(kept, kept[0]!, false)[0]).toMatchObject({ id: ID(2), bookmarked: false });
    expect(withBookmark(kept, kept[1]!, false)[1]).toMatchObject({ id: ID(4), bookmarked: false });
  });

  it('changes nothing when removing a study that isn’t listed', () => {
    expect(
      withBookmark(
        library,
        { id: ID(9), date: '2026-11-01', title: 'x', coverUrl: null, specialLabel: null },
        false,
      ),
    ).toBe(library);
  });
});

describe('keptWithoutBookmark and keptBecause', () => {
  it('knows what else keeps a study in My Studies', () => {
    expect(keptWithoutBookmark(study(1, '2026-11-10'))).toBe(false);
    expect(keptWithoutBookmark(study(1, '2026-11-10', { journalCount: 1 }))).toBe(true);
    expect(keptWithoutBookmark(study(1, '2026-11-10', { postCount: 1 }))).toBe(true);
  });

  it('says why, in plain words', () => {
    expect(keptBecause(study(1, '2026-11-10'))).toEqual(['Bookmarked']);
    expect(keptBecause(study(1, '2026-11-10', { bookmarked: false, journalCount: 1 }))).toEqual([
      '1 journal entry',
    ]);
    expect(keptBecause(study(1, '2026-11-10', { journalCount: 3, postCount: 1 }))).toEqual([
      'Bookmarked',
      '3 journal entries',
      '1 group post',
    ]);
    expect(keptBecause(study(1, '2026-11-10', { bookmarked: false, postCount: 2 }))).toEqual([
      '2 group posts',
    ]);
  });
});

describe('shouldRetryLibrary and bookmarkErrorMessage', () => {
  const offline = { message: 'TypeError: Network request failed', code: '' };
  it('retries a server failure once, never an offline one', () => {
    expect(shouldRetryLibrary(0, { message: 'boom', code: 'XX000' })).toBe(true);
    expect(shouldRetryLibrary(1, { message: 'boom', code: 'XX000' })).toBe(false);
    expect(shouldRetryLibrary(0, offline)).toBe(false);
  });

  it('maps bookmark failures to friendly text', () => {
    expect(bookmarkErrorMessage(offline)).toBe(
      'You’re offline. Connect to the internet to change the bookmark.',
    );
    expect(bookmarkErrorMessage({ message: 'STUDY_NOT_ACCESSIBLE', code: 'P0001' })).toBe(
      'This study can’t be bookmarked now.',
    );
    expect(bookmarkErrorMessage(new Error('anything'))).toBe(
      'We couldn’t change the bookmark. Try again.',
    );
  });
});
