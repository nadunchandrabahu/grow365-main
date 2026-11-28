import { shouldRetryStreak, toStreak } from '@/features/streak/api/streak';
import {
  nextGrowth,
  streakAccessibilityLabel,
  streakGrewAnnouncement,
} from '@/features/streak/lib/streakGrowth';

// Task 2.6: get_my_streak rows (SPEC §6) and when the chip celebrates.
describe('toStreak', () => {
  it('maps the one row', () => {
    expect(toStreak([{ current: 3, longest: 10, today_completed: true }])).toEqual({
      current: 3,
      longest: 10,
      todayCompleted: true,
    });
  });

  it('rejects anything but exactly one well-formed row', () => {
    expect(() => toStreak([])).toThrow();
    expect(() => toStreak(null)).toThrow();
    const row = { current: 1, longest: 1, today_completed: false };
    expect(() => toStreak([row, row])).toThrow();
    expect(() => toStreak([{ ...row, current: -1 }])).toThrow();
    expect(() => toStreak([{ ...row, current: 1.5 }])).toThrow();
    expect(() => toStreak([{ ...row, today_completed: 'yes' }])).toThrow();
  });
});

describe('shouldRetryStreak', () => {
  it('retries a failure once, but never while offline', () => {
    expect(shouldRetryStreak(0, new Error('boom'))).toBe(true);
    expect(shouldRetryStreak(1, new Error('boom'))).toBe(false);
    expect(shouldRetryStreak(0, new TypeError('Network request failed'))).toBe(false);
  });
});

describe('nextGrowth', () => {
  it('never celebrates the first value (opening the app is not growth)', () => {
    expect(nextGrowth({ seen: null }, 4, true)).toEqual({ state: { seen: 4 }, grew: false });
  });

  it('waits for data', () => {
    expect(nextGrowth({ seen: null }, null, true)).toEqual({ state: { seen: null }, grew: false });
    expect(nextGrowth({ seen: 2 }, null, true)).toEqual({ state: { seen: 2 }, grew: false });
  });

  it('celebrates growth once, while the chip is on screen', () => {
    const first = nextGrowth({ seen: 2 }, 3, true);
    expect(first).toEqual({ state: { seen: 3 }, grew: true });
    expect(nextGrowth(first.state, 3, true)).toEqual({ state: { seen: 3 }, grew: false });
  });

  it('holds growth that happens off screen until Home shows again', () => {
    const hidden = nextGrowth({ seen: 2 }, 3, false);
    expect(hidden).toEqual({ state: { seen: 2 }, grew: false });
    expect(nextGrowth(hidden.state, 3, true)).toEqual({ state: { seen: 3 }, grew: true });
  });

  it('starting from zero counts as growth', () => {
    expect(nextGrowth({ seen: 0 }, 1, true)).toEqual({ state: { seen: 1 }, grew: true });
  });

  it('a streak that falls just becomes the new baseline', () => {
    const fell = nextGrowth({ seen: 5 }, 0, true);
    expect(fell).toEqual({ state: { seen: 0 }, grew: false });
    expect(nextGrowth({ seen: 5 }, 0, false)).toEqual({ state: { seen: 0 }, grew: false });
    expect(nextGrowth(fell.state, 1, true).grew).toBe(true);
  });
});

describe('streak words', () => {
  it('labels each chip state for screen readers', () => {
    expect(streakAccessibilityLabel(0, false)).toBe(
      'No streak yet. Read today’s study to start one.',
    );
    expect(streakAccessibilityLabel(3, false)).toBe(
      '3-day streak. Read today’s study to keep it going.',
    );
    expect(streakAccessibilityLabel(1, true)).toBe('1-day streak. You’ve read today’s study.');
  });

  it('announces growth', () => {
    expect(streakGrewAnnouncement(1)).toBe('Streak started: 1 day.');
    expect(streakGrewAnnouncement(4)).toBe('Streak grew to 4 days.');
  });
});
