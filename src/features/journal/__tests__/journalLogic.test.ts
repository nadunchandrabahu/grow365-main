import {
  JOURNAL_PAGE_SIZE,
  nextJournalCursor,
  shouldRetryJournal,
  toJournalEntries,
  toJournalItems,
  type JournalEntry,
} from '@/features/journal/api/journal';
import { linkOptions } from '@/features/journal/components/StudyLinkPicker';
import { groupByMonth, sharedLine } from '@/features/journal/components/JournalScreen';
import { practiceTotalLine } from '@/features/journal/components/JournalPracticeScreen';
import { draftSlotFor } from '@/features/journal/components/JournalEditorScreen';
import {
  createDraftStore,
  draftDiffers,
  draftStorageKey,
  type DraftStorage,
} from '@/features/journal/lib/drafts';
import { entryDay } from '@/lib/dates';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function memoryStorage() {
  const map = new Map<string, string>();
  const storage: DraftStorage = {
    getItem: jest.fn(async (key: string) => map.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => void map.set(key, value)),
    removeItem: jest.fn(async (key: string) => void map.delete(key)),
  };
  return { map, storage };
}

describe('journal_feed rows (6.1o)', () => {
  const row = {
    kind: 'practice',
    id: ID(5),
    body: 'I called my sister.',
    study_id: ID(9),
    study_title: 'Thanks',
    study_date: '2026-11-26',
    special_label: 'Thanksgiving',
    created_at: '2026-11-26T10:00:00Z',
    updated_at: '2026-11-26T10:00:00Z',
    shared_groups: [{ id: ID(1), name: 'Psalms Group' }],
  };

  it('maps an "I did it" with its study, special and groups, and a note with none', () => {
    expect(
      toJournalItems([
        row,
        {
          ...row,
          kind: 'note',
          id: ID(6),
          study_id: null,
          study_title: null,
          study_date: null,
          special_label: null,
          shared_groups: null,
        },
      ]),
    ).toEqual([
      {
        kind: 'practice',
        id: ID(5),
        body: 'I called my sister.',
        study: { id: ID(9), title: 'Thanks', date: '2026-11-26', specialLabel: 'Thanksgiving' },
        createdAt: '2026-11-26T10:00:00Z',
        updatedAt: '2026-11-26T10:00:00Z',
        groups: [{ id: ID(1), name: 'Psalms Group' }],
      },
      {
        kind: 'note',
        id: ID(6),
        body: 'I called my sister.',
        study: null,
        createdAt: '2026-11-26T10:00:00Z',
        updatedAt: '2026-11-26T10:00:00Z',
        groups: [],
      },
    ]);
  });

  it('refuses a kind it doesn’t know', () => {
    expect(() => toJournalItems([{ ...row, kind: 'bookmark' }])).toThrow();
  });

  it('says where an "I did it" is showing', () => {
    expect(sharedLine([])).toBe('Just for you');
    expect(sharedLine([{ id: ID(1), name: 'Psalms Group' }])).toBe('Shared with Psalms Group');
    expect(
      sharedLine([
        { id: ID(1), name: 'Psalms Group' },
        { id: ID(2), name: 'Tuesday Men' },
        { id: ID(3), name: 'Youth' },
      ]),
    ).toBe('Shared with Psalms Group and 2 more');
  });

  it('counts the person’s "I did it"s at the foot of its page', () => {
    expect(practiceTotalLine(undefined)).toBeNull();
    expect(practiceTotalLine(0)).toBeNull();
    expect(practiceTotalLine(1)).toBe('This is the first study you’ve put into practice.');
    expect(practiceTotalLine(1200)).toBe('You’ve put 1,200 studies into practice.');
  });
});

describe('list_journal_entries rows', () => {
  it('maps rows, with and without a linked study', () => {
    expect(
      toJournalEntries([
        {
          id: ID(1),
          body: 'On the light',
          study_id: ID(9),
          study_title: 'Walking in the Light',
          study_date: '2026-11-18',
          created_at: '2026-11-18T09:00:00+00:00',
          updated_at: '2026-11-18T10:00:00+00:00',
        },
        {
          id: ID(2),
          body: 'Prayer',
          study_id: null,
          study_title: null,
          study_date: null,
          created_at: '2026-11-17T09:00:00+00:00',
          updated_at: '2026-11-17T09:00:00+00:00',
        },
      ]),
    ).toEqual([
      {
        id: ID(1),
        body: 'On the light',
        study: { id: ID(9), title: 'Walking in the Light', date: '2026-11-18' },
        createdAt: '2026-11-18T09:00:00+00:00',
        updatedAt: '2026-11-18T10:00:00+00:00',
      },
      {
        id: ID(2),
        body: 'Prayer',
        study: null,
        createdAt: '2026-11-17T09:00:00+00:00',
        updatedAt: '2026-11-17T09:00:00+00:00',
      },
    ]);
  });

  it('rejects rows of the wrong shape', () => {
    expect(() => toJournalEntries([{ id: 'nope', body: 1 }])).toThrow();
    expect(() => toJournalEntries(null)).toThrow();
  });

  it('pages: a full page has a next cursor (its last row); a short page is the end', () => {
    const page = (n: number): JournalEntry[] =>
      Array.from({ length: n }, (_, i) => ({
        id: ID(i),
        body: 'x',
        study: null,
        createdAt: `2026-11-${String(28 - (i % 27)).padStart(2, '0')}T00:00:00Z`,
        updatedAt: 'x',
      }));
    const full = page(JOURNAL_PAGE_SIZE);
    expect(nextJournalCursor(full)).toEqual({
      createdAt: full.at(-1)?.createdAt,
      id: full.at(-1)?.id,
    });
    expect(nextJournalCursor(page(JOURNAL_PAGE_SIZE - 1))).toBeUndefined();
    expect(nextJournalCursor([])).toBeUndefined();
  });

  it('retries a server failure once, never an offline one', () => {
    expect(shouldRetryJournal(0, { code: 'XX000', message: 'boom' })).toBe(true);
    expect(shouldRetryJournal(1, { code: 'XX000', message: 'boom' })).toBe(false);
    expect(shouldRetryJournal(0, { code: '', message: 'TypeError: Network request failed' })).toBe(
      false,
    );
  });
});

describe('entry dates', () => {
  it('uses the phone’s zone, so an entry near midnight lands on the right day', () => {
    const instant = new Date('2026-11-18T13:30:00Z');
    expect(entryDay(instant, 'Pacific/Kiritimati')).toMatchObject({
      date: '2026-11-19',
      dayOfMonth: '19',
      weekdayShort: 'Thu',
      monthKey: '2026-11',
      monthLabel: 'November 2026',
      full: 'Thursday 19 November',
    });
    expect(entryDay(new Date('2026-12-01T05:00:00Z'), 'Pacific/Honolulu')).toMatchObject({
      date: '2026-11-30',
      monthLabel: 'November 2026',
    });
    // Across the US DST change (1 Nov 2026, Chicago): still the local calendar day.
    expect(entryDay(new Date('2026-11-01T05:30:00Z'), 'America/Chicago').date).toBe('2026-11-01');
  });

  it('groups entries by month, keeping the newest-first order', () => {
    const entries = [
      { id: ID(1), createdAt: '2026-12-02T10:00:00Z' },
      { id: ID(2), createdAt: '2026-11-30T10:00:00Z' },
      { id: ID(3), createdAt: '2026-11-02T10:00:00Z' },
    ].map((e) => ({
      ...e,
      kind: 'note' as const,
      body: 'x',
      study: null,
      updatedAt: e.createdAt,
      groups: [],
    }));
    const sections = groupByMonth(entries, 'UTC');
    expect(sections.map((s) => [s.title, s.data.map((r) => r.index)])).toEqual([
      ['December 2026', [0]],
      ['November 2026', [1, 2]],
    ]);
  });

  it('marks entries of the same day, so their rule runs on and the day is written once', () => {
    const entries = [
      { id: ID(1), createdAt: '2026-12-02T18:00:00Z' },
      { id: ID(2), createdAt: '2026-12-02T09:00:00Z' },
      { id: ID(3), createdAt: '2026-12-02T07:00:00Z' },
      { id: ID(4), createdAt: '2026-12-01T22:00:00Z' },
      { id: ID(5), createdAt: '2026-11-30T23:00:00Z' },
    ].map((e) => ({
      ...e,
      kind: 'note' as const,
      body: 'x',
      study: null,
      updatedAt: e.createdAt,
      groups: [],
    }));
    const flags = (zone: string) =>
      groupByMonth(entries, zone).flatMap((s) =>
        s.data.map((r) => [r.index, r.sameDayAbove, r.sameDayBelow]),
      );
    expect(flags('UTC')).toEqual([
      [0, false, true],
      [1, true, true],
      [2, true, false],
      [3, false, false],
      [4, false, false],
    ]);
    // In UTC+14 the 1 Dec 22:00 entry is already 2 Dec and joins that day; 30 Nov 23:00 is 1 Dec
    // there, the same month as nothing else, so it stays alone.
    expect(flags('Pacific/Kiritimati')).toEqual([
      [0, false, false],
      [1, false, true],
      [2, true, true],
      [3, true, false],
      [4, false, false],
    ]);
  });
});

describe('link options', () => {
  const pages = [
    { relativeDay: -1 as const, date: '2026-11-28', study: null },
    {
      relativeDay: 0 as const,
      date: '2026-11-29',
      study: {
        id: ID(10),
        title: 'Today’s study',
        scriptureRef: null,
        summary: null,
        coverUrl: null,
      },
    },
    {
      relativeDay: 1 as const,
      date: '2026-11-30',
      study: {
        id: ID(11),
        title: 'Tomorrow’s study',
        scriptureRef: null,
        summary: null,
        coverUrl: null,
      },
    },
  ];

  it('offers the studies that can be opened now, labelled by day', () => {
    expect(linkOptions(pages, null)).toEqual([
      { id: ID(10), title: 'Today’s study', detail: 'Today, Sunday 29 November' },
      { id: ID(11), title: 'Tomorrow’s study', detail: 'Tomorrow, Monday 30 November' },
    ]);
  });

  it('keeps an older current link first, so editing never drops it', () => {
    const options = linkOptions(pages, { id: ID(5), title: 'Old study', date: '2026-11-10' });
    expect(options[0]).toEqual({ id: ID(5), title: 'Old study', detail: 'Tuesday 10 November' });
    expect(options).toHaveLength(3);
    // Already in the window: not listed twice.
    expect(linkOptions(pages, { id: ID(10), title: 'Today’s study', date: null })).toHaveLength(2);
  });

  it('works with nothing loaded yet', () => {
    expect(linkOptions(undefined, null)).toEqual([]);
  });
});

describe('journal drafts (on the phone, encrypted storage)', () => {
  it('keeps one slot per entry, per account', async () => {
    const { storage } = memoryStorage();
    const mine = createDraftStore(storage, 'user-a');
    const theirs = createDraftStore(storage, 'user-b');
    await mine.set('new', { body: 'Hello', studyId: null, savedAt: 't1' });
    await mine.set(ID(1), { body: 'Edit', studyId: ID(9), savedAt: 't2' });
    expect(await mine.get('new')).toEqual({ body: 'Hello', studyId: null, savedAt: 't1' });
    expect(await mine.get(ID(1))).toEqual({ body: 'Edit', studyId: ID(9), savedAt: 't2' });
    expect(await theirs.get('new')).toBeNull();

    await mine.remove('new');
    expect(await mine.get('new')).toBeNull();
    expect(await mine.get(ID(1))).not.toBeNull();
  });

  it('removes the record when the last draft goes, and clear() removes everything', async () => {
    const { map, storage } = memoryStorage();
    const store = createDraftStore(storage, 'user-a');
    await store.set('new', { body: 'x', studyId: null, savedAt: 't' });
    expect(map.has(draftStorageKey('user-a'))).toBe(true);
    await store.remove('new');
    expect(map.size).toBe(0);
    await store.set('new', { body: 'x', studyId: null, savedAt: 't' });
    await store.set('other', { body: 'y', studyId: null, savedAt: 't' });
    await store.clear();
    expect(map.size).toBe(0);
  });

  it('runs writes in order, so quick edits don’t lose each other', async () => {
    const { storage } = memoryStorage();
    const store = createDraftStore(storage, 'user-a');
    await Promise.all([
      store.set('a', { body: '1', studyId: null, savedAt: 't' }),
      store.set('b', { body: '2', studyId: null, savedAt: 't' }),
      store.set('a', { body: '3', studyId: null, savedAt: 't' }),
    ]);
    expect((await store.get('a'))?.body).toBe('3');
    expect((await store.get('b'))?.body).toBe('2');
  });

  it('treats a damaged or unreadable record as no drafts', async () => {
    const { map, storage } = memoryStorage();
    const store = createDraftStore(storage, 'user-a');
    map.set(draftStorageKey('user-a'), '{not json');
    expect(await store.get('new')).toBeNull();
    map.set(draftStorageKey('user-a'), JSON.stringify({ new: { body: 5 } }));
    expect(await store.get('new')).toBeNull();
    jest.mocked(storage.getItem).mockRejectedValueOnce(new Error('keystore'));
    expect(await store.get('new')).toBeNull();
  });

  it('names its record with characters the encrypted storage allows', () => {
    expect(draftStorageKey('00000000-0000-4000-8000-00000000a11c')).toBe(
      'grow365.journal-drafts.00000000-0000-4000-8000-00000000a11c',
    );
    expect(draftStorageKey('a/b c')).toMatch(/^[A-Za-z0-9._-]+$/);
  });

  it('a draft is worth keeping only when it differs from what’s saved', () => {
    expect(draftDiffers({ body: 'a', studyId: null }, { body: 'a', studyId: null })).toBe(false);
    expect(draftDiffers({ body: 'a ', studyId: null }, { body: 'a', studyId: null })).toBe(true);
    expect(draftDiffers({ body: 'a', studyId: ID(1) }, { body: 'a', studyId: null })).toBe(true);
  });

  it('keeps a new entry from the reader apart from a plain new entry', () => {
    expect(draftSlotFor(null, null)).toBe('new');
    expect(draftSlotFor(null, ID(9))).toBe(`new-${ID(9)}`);
    expect(draftSlotFor(ID(1), ID(9))).toBe(ID(1));
  });
});
