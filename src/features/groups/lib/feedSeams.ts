import type { SeamKind } from '@/components/Seam';
import { daySeamLabel, localDate } from '@/lib/dates';

/** What a feed post needs for its seam: who wrote it and when. */
type Posted = { authorId: string; createdAt: string };

export type FeedSeam = { kind: SeamKind; label: string | null };

/**
 * The seam between two successive posts in a group's feed (newest first; 2026-12-15):
 * - an older day below: bead, the day ("Yesterday", "Monday 14 December") and the line;
 * - another person, same day: bead and line;
 * - the same person again, same day: just the bead, so a run of their posts reads as one.
 * Days are the phone's calendar days.
 */
export function feedSeam(
  newer: Posted,
  older: Posted,
  current: Date,
  timeZone: string | undefined,
): FeedSeam {
  const olderAt = new Date(older.createdAt);
  if (localDate(new Date(newer.createdAt), timeZone) !== localDate(olderAt, timeZone)) {
    return { kind: 'line', label: daySeamLabel(olderAt, current, timeZone) };
  }
  return { kind: newer.authorId === older.authorId ? 'bead' : 'line', label: null };
}
