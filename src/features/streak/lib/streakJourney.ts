/**
 * The streak page's words and milestones (6.1ai). Pure, so the page stays a layout and the
 * wording is tested on its own. A streak counts days with a study (R4); the page shows how far
 * it has come, the next milestone, and what keeps it going today.
 */

/** Steps worth marking: the first few close together, then further apart, then whole years. */
export const MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 250, 300, 365] as const;
const YEAR = 365;

/** The next milestone above `current`: from the list, then each further whole year. */
export function nextMilestone(current: number): number {
  const next = MILESTONES.find((step) => step > current);
  return next ?? (Math.floor(current / YEAR) + 1) * YEAR;
}

/** The milestone already passed (0 before the first): where the progress bar starts. */
export function previousMilestone(current: number): number {
  if (current >= YEAR) return Math.floor(current / YEAR) * YEAR;
  return [...MILESTONES].reverse().find((step) => step <= current) ?? 0;
}

/** Whether `current` is exactly a milestone (the page says so). */
export function isMilestone(current: number): boolean {
  return current > 0 && previousMilestone(current) === current;
}

/** "7 days", "1 year", "2 years". */
export function milestoneLabel(days: number): string {
  if (days % YEAR === 0) {
    const years = days / YEAR;
    return years === 1 ? '1 year' : `${years} years`;
  }
  return days === 1 ? '1 day' : `${days} days`;
}

/** How far from the last milestone to the next, 0 to 1. */
export function milestoneProgress(current: number): number {
  const from = previousMilestone(current);
  const to = nextMilestone(current);
  return Math.min(1, Math.max(0, (current - from) / (to - from)));
}

/** "2 more days to 7 days." / "1 more day to 1 year." */
export function milestoneLine(current: number): string {
  const to = nextMilestone(current);
  const left = to - current;
  return `${left === 1 ? '1 more day' : `${left} more days`} to ${milestoneLabel(to)}.`;
}

export type StreakState = { current: number; longest: number; todayCompleted: boolean };

/** The big line under the number: "day streak" / "days in a row". */
export function streakUnit(current: number): string {
  return current === 1 ? 'day in a row' : 'days in a row';
}

/**
 * What to do today, in one or two sentences. With no streak, yesterday wasn't read either (a
 * read yesterday would make the streak 1), and reading it today still counts for yesterday (R4).
 */
export function streakEncouragement({ current, longest, todayCompleted }: StreakState): string {
  if (current === 0) {
    return longest > 0
      ? `Your best so far is ${milestoneLabel(longest)}. Read today’s study to begin again.`
      : 'Read today’s study to start your streak. One study a day is all it takes.';
  }
  const tomorrow = milestoneLabel(current + 1);
  if (todayCompleted) {
    return `Today’s study is read. Come back tomorrow to make it ${tomorrow}.`;
  }
  return `Read today’s study to make it ${tomorrow}. Your streak is waiting for you.`;
}

/** A short line about the record, or null when there's nothing worth saying. */
export function recordLine({ current, longest }: StreakState): string | null {
  if (longest === 0) return null;
  if (current > 1 && current >= longest) return 'This is your longest streak yet.';
  if (current >= longest) return null;
  return `Your longest: ${milestoneLabel(longest)}.`;
}

/** "Today", "Yesterday", or null for any other day (the caller writes the date). */
export function relativeDayName(date: string, today: string, yesterday: string): string | null {
  if (date === today) return 'Today';
  if (date === yesterday) return 'Yesterday';
  return null;
}

/**
 * The longest streak is the one still going (6.1aj). On a tie the server lists the later run, so
 * a current streak as long as the record is the record.
 */
export function isRecordLive({ current, longest }: StreakState): boolean {
  return current > 0 && current >= longest;
}

/** "1 more day" / "3 more days". */
function moreDays(count: number): string {
  return count === 1 ? '1 more day' : `${count} more days`;
}

/**
 * The longest-streak page's challenge (6.1aj): what the record means for today. While the record
 * is the current streak, every day read adds to it; otherwise how far the current streak is from
 * matching and from beating it.
 */
export function recordChallenge({ current, longest, todayCompleted }: StreakState): string {
  if (longest === 0) {
    return 'You haven’t started a streak yet. Read today’s study to begin one.';
  }
  if (isRecordLive({ current, longest, todayCompleted })) {
    return todayCompleted
      ? 'You’re setting your record right now. Come back tomorrow to make it longer.'
      : `You’re setting your record right now. Read today’s study to make it ${milestoneLabel(current + 1)}.`;
  }
  const left = longest - current;
  if (current === 0) {
    return `Read today’s study to start a new streak. ${milestoneLabel(longest)} in a row is the mark to beat.`;
  }
  return `Your current streak is ${milestoneLabel(current)}. ${moreDays(left)} to match your record, ${moreDays(left + 1)} to beat it.`;
}
