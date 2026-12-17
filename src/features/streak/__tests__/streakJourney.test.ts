import {
  isMilestone,
  isRecordLive,
  milestoneLabel,
  milestoneLine,
  milestoneProgress,
  nextMilestone,
  previousMilestone,
  recordChallenge,
  recordLine,
  relativeDayName,
  streakEncouragement,
  streakUnit,
} from '@/features/streak/lib/streakJourney';

describe('milestones', () => {
  it('steps through the list, then whole years', () => {
    expect(nextMilestone(0)).toBe(3);
    expect(nextMilestone(3)).toBe(7);
    expect(nextMilestone(6)).toBe(7);
    expect(nextMilestone(30)).toBe(50);
    expect(nextMilestone(364)).toBe(365);
    expect(nextMilestone(365)).toBe(730);
    expect(nextMilestone(800)).toBe(1095);
  });

  it('knows the last one passed', () => {
    expect(previousMilestone(0)).toBe(0);
    expect(previousMilestone(2)).toBe(0);
    expect(previousMilestone(3)).toBe(3);
    expect(previousMilestone(13)).toBe(7);
    expect(previousMilestone(365)).toBe(365);
    expect(previousMilestone(729)).toBe(365);
    expect(previousMilestone(730)).toBe(730);
  });

  it('says when a day is a milestone', () => {
    expect(isMilestone(0)).toBe(false);
    expect(isMilestone(7)).toBe(true);
    expect(isMilestone(8)).toBe(false);
    expect(isMilestone(730)).toBe(true);
  });

  it('measures progress between two milestones', () => {
    expect(milestoneProgress(0)).toBe(0);
    expect(milestoneProgress(5)).toBeCloseTo(0.5);
    expect(milestoneProgress(7)).toBe(0);
    expect(milestoneProgress(400)).toBeCloseTo(35 / 365);
  });

  it('names them in days or years', () => {
    expect(milestoneLabel(1)).toBe('1 day');
    expect(milestoneLabel(14)).toBe('14 days');
    expect(milestoneLabel(365)).toBe('1 year');
    expect(milestoneLabel(1095)).toBe('3 years');
    expect(milestoneLine(5)).toBe('2 more days to 7 days.');
    expect(milestoneLine(364)).toBe('1 more day to 1 year.');
  });
});

describe('the words', () => {
  it('counts days in a row', () => {
    expect(streakUnit(1)).toBe('day in a row');
    expect(streakUnit(12)).toBe('days in a row');
  });

  it('invites a first streak, or a new one after the best', () => {
    expect(streakEncouragement({ current: 0, longest: 0, todayCompleted: false })).toBe(
      'Read today’s study to start your streak. One study a day is all it takes.',
    );
    expect(streakEncouragement({ current: 0, longest: 9, todayCompleted: false })).toBe(
      'Your best so far is 9 days. Read today’s study to begin again.',
    );
  });

  it('says what keeps it going today, and what tomorrow brings', () => {
    expect(streakEncouragement({ current: 4, longest: 4, todayCompleted: false })).toBe(
      'Read today’s study to make it 5 days. Your streak is waiting for you.',
    );
    expect(streakEncouragement({ current: 4, longest: 4, todayCompleted: true })).toBe(
      'Today’s study is read. Come back tomorrow to make it 5 days.',
    );
    expect(streakEncouragement({ current: 364, longest: 364, todayCompleted: true })).toBe(
      'Today’s study is read. Come back tomorrow to make it 1 year.',
    );
  });

  it('mentions the record only when it says something', () => {
    expect(recordLine({ current: 0, longest: 0, todayCompleted: false })).toBeNull();
    expect(recordLine({ current: 1, longest: 1, todayCompleted: true })).toBeNull();
    expect(recordLine({ current: 6, longest: 6, todayCompleted: true })).toBe(
      'This is your longest streak yet.',
    );
    expect(recordLine({ current: 3, longest: 21, todayCompleted: true })).toBe(
      'Your longest: 21 days.',
    );
  });

  it('names today and yesterday', () => {
    expect(relativeDayName('2026-12-17', '2026-12-17', '2026-12-16')).toBe('Today');
    expect(relativeDayName('2026-12-16', '2026-12-17', '2026-12-16')).toBe('Yesterday');
    expect(relativeDayName('2026-12-10', '2026-12-17', '2026-12-16')).toBeNull();
  });

  it('knows when the record is the streak still going (6.1aj)', () => {
    expect(isRecordLive({ current: 0, longest: 0, todayCompleted: false })).toBe(false);
    expect(isRecordLive({ current: 5, longest: 5, todayCompleted: false })).toBe(true);
    expect(isRecordLive({ current: 4, longest: 9, todayCompleted: true })).toBe(false);
  });

  it('turns the record into a challenge (6.1aj)', () => {
    expect(recordChallenge({ current: 0, longest: 0, todayCompleted: false })).toBe(
      'You haven’t started a streak yet. Read today’s study to begin one.',
    );
    expect(recordChallenge({ current: 6, longest: 6, todayCompleted: true })).toBe(
      'You’re setting your record right now. Come back tomorrow to make it longer.',
    );
    expect(recordChallenge({ current: 6, longest: 6, todayCompleted: false })).toBe(
      'You’re setting your record right now. Read today’s study to make it 7 days.',
    );
    expect(recordChallenge({ current: 0, longest: 12, todayCompleted: false })).toBe(
      'Read today’s study to start a new streak. 12 days in a row is the mark to beat.',
    );
    expect(recordChallenge({ current: 4, longest: 9, todayCompleted: true })).toBe(
      'Your current streak is 4 days. 5 more days to match your record, 6 more days to beat it.',
    );
    expect(recordChallenge({ current: 8, longest: 9, todayCompleted: true })).toBe(
      'Your current streak is 8 days. 1 more day to match your record, 2 more days to beat it.',
    );
  });
});
