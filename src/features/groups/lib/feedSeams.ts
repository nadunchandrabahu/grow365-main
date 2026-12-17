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

/** What a post needs to tell whether it's new to someone. */
type Seen = { authorId: string; createdAt: string; removedAt: string | null };

function isNew(post: Seen, since: number, me: string): boolean {
  return post.authorId !== me && post.removedAt === null && Date.parse(post.createdAt) > since;
}

function markOf(since: string | undefined): number {
  return since === undefined ? Number.NaN : Date.parse(since);
}

/**
 * Whether one post or reply is new to the person, by the thread's rule below (6.1ap, the human,
 * 2026-12-18): a new reply's rail and elbow are orange, as the dot is for a new thread.
 */
export function isNewTo(post: Seen, since: string | undefined, me: string): boolean {
  const mark = markOf(since);
  return !Number.isNaN(mark) && isNew(post, mark, me);
}

/**
 * Whether a thread is new to the person (6.1y, the human, 2026-12-16): the post, or a reply under
 * it, was written by someone else after `since`, their read mark on the tab when they opened the
 * group. The seam's dot before it is then orange, and its fading line (6.1ap). Removed posts don't
 * count, as on the server (6.1i); with no mark (still loading, or it couldn't load) nothing is new.
 */
export function threadIsNew(
  thread: Seen & { replies: readonly Seen[] },
  since: string | undefined,
  me: string,
): boolean {
  const mark = markOf(since);
  if (Number.isNaN(mark)) return false;
  return isNew(thread, mark, me) || thread.replies.some((reply) => isNew(reply, mark, me));
}
