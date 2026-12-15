import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  addReadTime,
  isPracticeRead,
  loadPracticeReads,
  MAX_REMEMBERED,
  parsePracticeReads,
  practiceProgress,
  PRACTICE_READ_MS,
  practiceKey,
  savePracticeReads,
} from '@/features/practice/lib/practiceReads';

// 6.1h (R13): the 20 seconds a study's Practice section needs before "I did it" wakes, added up
// across scrolls and visits and kept on this phone (the human's decisions, 2026-12-14).

const STUDY_A = '00000000-0000-4000-8000-00000000000a';
const STUDY_B = '00000000-0000-4000-8000-00000000000b';
// The time is kept for a study on the day it's for this time (2026-12-16).
const A = practiceKey(STUDY_A, '2026-12-16');
const B = practiceKey(STUDY_B, '2026-12-17');

describe('the 20 seconds in Practice', () => {
  it('adds up time across visits and is read at 20 seconds', () => {
    let reads = addReadTime({}, A, 12_000);
    expect(isPracticeRead(reads, A)).toBe(false);
    expect(practiceProgress(reads, A)).toBeCloseTo(0.6);
    reads = addReadTime(reads, A, 7_999);
    expect(isPracticeRead(reads, A)).toBe(false);
    reads = addReadTime(reads, A, 1);
    expect(isPracticeRead(reads, A)).toBe(true);
    expect(practiceProgress(reads, A)).toBe(1);
  });

  it('keeps each study apart, and an unknown study has none', () => {
    const reads = addReadTime({}, A, PRACTICE_READ_MS);
    expect(isPracticeRead(reads, B)).toBe(false);
    expect(practiceProgress(reads, B)).toBe(0);
  });

  it('starts again when the study comes round next year (R1a; the human, 2026-12-16)', () => {
    expect(A).toBe(`${STUDY_A}@2026-12-16`);
    const reads = addReadTime({}, A, PRACTICE_READ_MS);
    const nextYear = practiceKey(STUDY_A, '2027-12-16');
    expect(isPracticeRead(reads, nextYear)).toBe(false);
    expect(practiceProgress(reads, nextYear)).toBe(0);
    // A part-read one too.
    expect(practiceProgress(addReadTime({}, A, 5_000), nextYear)).toBe(0);
  });

  it('stops counting at 20 seconds and ignores nothing or less', () => {
    const read = addReadTime({}, A, 25_000);
    expect(read[A]).toBe(PRACTICE_READ_MS);
    expect(addReadTime(read, A, 1_000)).toBe(read);
    const none = {};
    expect(addReadTime(none, A, 0)).toBe(none);
    expect(addReadTime(none, A, -5)).toBe(none);
  });

  it(`remembers the ${MAX_REMEMBERED} studies touched most recently`, () => {
    let reads = {};
    for (let n = 0; n <= MAX_REMEMBERED; n += 1) {
      reads = addReadTime(reads, `study-${n}`, 1_000);
    }
    expect(Object.keys(reads)).toHaveLength(MAX_REMEMBERED);
    expect(practiceProgress(reads, 'study-0')).toBe(0);
    // Touching an old one keeps it.
    reads = addReadTime(reads, 'study-1', 1_000);
    reads = addReadTime(reads, 'study-new', 1_000);
    expect(practiceProgress(reads, 'study-1')).toBeGreaterThan(0);
    expect(practiceProgress(reads, 'study-2')).toBe(0);
  });

  it('reads back only well-formed saved data', () => {
    expect(parsePracticeReads(JSON.stringify({ [A]: 5_000 }))).toEqual({ [A]: 5_000 });
    expect(parsePracticeReads(null)).toEqual({});
    expect(parsePracticeReads('not json')).toEqual({});
    expect(parsePracticeReads(JSON.stringify({ [A]: 'five' }))).toEqual({});
    expect(parsePracticeReads(JSON.stringify([1, 2]))).toEqual({});
    expect(parsePracticeReads(JSON.stringify({ [A]: 99_000 }))).toEqual({ [A]: PRACTICE_READ_MS });
    // Time saved before 2026-12-16 under the study id alone is dropped: it can't say which year.
    expect(parsePracticeReads(JSON.stringify({ [STUDY_A]: 20_000, [A]: 5_000 }))).toEqual({
      [A]: 5_000,
    });
  });

  it('is kept per account on this phone', async () => {
    await AsyncStorage.clear();
    await savePracticeReads('user-1', { [A]: PRACTICE_READ_MS });
    expect(await loadPracticeReads('user-1')).toEqual({ [A]: PRACTICE_READ_MS });
    expect(await loadPracticeReads('user-2')).toEqual({});
  });
});
