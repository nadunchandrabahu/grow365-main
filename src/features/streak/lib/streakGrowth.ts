/**
 * When the Home chip celebrates (task 2.6). The streak can change while Home is hidden behind the
 * reader (the reader completes a view and the query refetches in the background), so the
 * celebration waits until Home is on screen again, then plays once.
 *
 * `seen` is the last streak the person has seen; null until the first value arrives. The first
 * value never celebrates (opening the app isn't growth), and a streak that falls (a missed day)
 * just becomes the new `seen`.
 */
export type GrowthState = { seen: number | null };

export function nextGrowth(
  state: GrowthState,
  current: number | null,
  visible: boolean,
): { state: GrowthState; grew: boolean } {
  if (current === null) return { state, grew: false };
  if (state.seen === null) return { state: { seen: current }, grew: false };
  if (current > state.seen) {
    return visible ? { state: { seen: current }, grew: true } : { state, grew: false };
  }
  return { state: current === state.seen ? state : { seen: current }, grew: false };
}

/** What the chip says to screen readers (its visible text is just the number). */
export function streakAccessibilityLabel(current: number, todayCompleted: boolean): string {
  if (current === 0) return 'No streak yet. Read today’s study to start one.';
  const days = `${current}-day streak.`;
  return todayCompleted
    ? `${days} You’ve read today’s study.`
    : `${days} Read today’s study to keep it going.`;
}

/** Announced once when the streak grows. */
export function streakGrewAnnouncement(current: number): string {
  return current === 1 ? 'Streak started: 1 day.' : `Streak grew to ${current} days.`;
}
