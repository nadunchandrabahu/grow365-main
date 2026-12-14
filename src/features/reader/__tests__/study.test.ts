import { recordStudyView, shouldRetryStudy, toReaderStudy } from '@/features/reader/api/study';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// Task 2.5: get_study rows (SPEC §6) → what the reader needs. Validated, because the reader
// loads the URL it is given.
const coverUrl = (path: string) => `https://cdn.test/study-covers/${path}`;

const ROW = {
  id: '00000000-0000-4000-8000-000000000002',
  study_date: '2026-11-29',
  title: 'Walking in the light',
  cover_path: '2026-11-29.jpg',
  express_url: 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh',
  scripture_ref: '1 John 1:5-10',
  reader_mode: 'page',
};

describe('toReaderStudy', () => {
  it('maps the one row, building the cover URL and the page URL', () => {
    expect(toReaderStudy([ROW], coverUrl)).toEqual({
      id: ROW.id,
      title: 'Walking in the light',
      date: '2026-11-29',
      scriptureRef: '1 John 1:5-10',
      coverUrl: 'https://cdn.test/study-covers/2026-11-29.jpg',
      studyUrl: 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh',
      pageUrl: 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh',
      specialLabel: null,
    });
  });

  it('carries a special’s label (6.1g), and reads a backend without it as a daily study', () => {
    expect(toReaderStudy([{ ...ROW, special_label: 'Christmas' }], coverUrl).specialLabel).toBe(
      'Christmas',
    );
    expect(toReaderStudy([{ ...ROW, special_label: null }], coverUrl).specialLabel).toBeNull();
    expect(() => toReaderStudy([{ ...ROW, special_label: 7 }], coverUrl)).toThrow();
  });

  it('opens static mode when the server says so', () => {
    expect(toReaderStudy([{ ...ROW, reader_mode: 'static' }], coverUrl).pageUrl).toBe(
      'https://new.express.adobe.com/webpage/elcHmRtsp0EJh?page-mode=static',
    );
  });

  it('copes with a study without a cover or scripture', () => {
    expect(
      toReaderStudy([{ ...ROW, cover_path: null, scripture_ref: null }], coverUrl),
    ).toMatchObject({ coverUrl: null, scriptureRef: null });
  });

  it.each([
    ['no row', []],
    ['two rows', [ROW, ROW]],
    [
      'a page that isn’t https',
      [{ ...ROW, express_url: 'http://new.express.adobe.com/webpage/x' }],
    ],
    ['a javascript: page', [{ ...ROW, express_url: 'javascript:alert(1)' }]],
    ['a missing title', [{ ...ROW, title: undefined }]],
    ['not a list', 'nope'],
  ])('rejects %s', (_label, rows) => {
    expect(() => toReaderStudy(rows, coverUrl)).toThrow();
  });
});

describe('shouldRetryStudy', () => {
  it('doesn’t retry while offline or for a study the person can’t open', () => {
    expect(shouldRetryStudy(0, { message: 'TypeError: Network request failed', code: '' })).toBe(
      false,
    );
    expect(shouldRetryStudy(0, { message: 'STUDY_NOT_ACCESSIBLE', code: 'P0001' })).toBe(false);
  });

  it('retries any other failure once', () => {
    expect(shouldRetryStudy(0, { message: 'boom', code: 'XX000' })).toBe(true);
    expect(shouldRetryStudy(1, { message: 'boom', code: 'XX000' })).toBe(false);
  });
});

describe('recordStudyView', () => {
  it('sends the seconds and returns completion and the current streak (task 2.6)', async () => {
    const fake = createFakeSupabase(fakeSession('alice@test.local'));
    fake.rpcResults.record_study_view = {
      data: [{ completed: true, current_streak: 4 }],
      error: null,
    };
    await expect(recordStudyView(fake.client, ROW.id, 15)).resolves.toEqual({
      completed: true,
      currentStreak: 4,
    });
    expect(fake.rpc).toHaveBeenCalledWith('record_study_view', {
      p_study_id: ROW.id,
      p_seconds: 15,
    });
  });

  it('passes server errors on and rejects a malformed answer', async () => {
    const fake = createFakeSupabase(fakeSession('alice@test.local'));
    const error = { message: 'STUDY_NOT_ACCESSIBLE', code: 'P0001' };
    fake.rpcResults.record_study_view = { data: null, error };
    await expect(recordStudyView(fake.client, ROW.id, 15)).rejects.toBe(error);
    fake.rpcResults.record_study_view = { data: [{ completed: true }], error: null };
    await expect(recordStudyView(fake.client, ROW.id, 15)).rejects.toThrow();
  });
});
