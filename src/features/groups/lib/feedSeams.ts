import { daySeamLabel, localDate } from '@/lib/dates';

/** What a feed post needs for its seam: when it was written. */
type Posted = { createdAt: string };

export type FeedSeam = { label: string | null };

/**
 * The seam between two successive posts in a group's feed (newest first; 2026-12-15): the bead and
 * fading line between every two posts, and the day ("Yesterday", "Monday 14 December") when the
 * post below is from an older day. Days are the phone's calendar days.
 *
 * Every post gets the line, the same person's included (the human, 2026-12-16: "make sure the
 * fading line is in between every single post"); 6.1r had drawn only the bead between one
 * person's posts on the same day, which left Lou's updates with no visible break.
 */
export function feedSeam(
  newer: Posted,
  older: Posted,
  current: Date,
  timeZone: string | undefined,
): FeedSeam {
  const olderAt = new Date(older.createdAt);
  if (localDate(new Date(newer.createdAt), timeZone) !== localDate(olderAt, timeZone)) {
    return { label: daySeamLabel(olderAt, current, timeZone) };
  }
  return { label: null };
}
