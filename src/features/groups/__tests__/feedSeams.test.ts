import { feedSeam, isNewTo, threadIsNew } from '@/features/groups/lib/feedSeams';

// The seams between a group's posts: the line between every two posts (2026-12-16), and the day
// when the post below is from an older one.
const now = new Date('2026-12-15T09:00:00Z');
const post = (createdAt: string) => ({ createdAt });

describe('feedSeam', () => {
  it('two posts on the same day: the line, no words', () => {
    expect(
      feedSeam(post('2026-12-15T08:00:00Z'), post('2026-12-15T07:00:00Z'), now, 'UTC'),
    ).toEqual({ label: null });
  });

  it('the same person again that day: still the line (every post gets one, 2026-12-16)', () => {
    // A feed's posts carry their author too; who wrote them no longer changes the seam.
    const bob = (createdAt: string) => ({ authorId: 'bob', createdAt });
    expect(feedSeam(bob('2026-12-15T08:00:00Z'), bob('2026-12-15T01:00:00Z'), now, 'UTC')).toEqual({
      label: null,
    });
  });

  it('an older day below: the day', () => {
    expect(
      feedSeam(post('2026-12-15T08:00:00Z'), post('2026-12-14T20:00:00Z'), now, 'UTC'),
    ).toEqual({ label: 'Yesterday' });
    expect(
      feedSeam(post('2026-12-14T08:00:00Z'), post('2026-12-10T20:00:00Z'), now, 'UTC'),
    ).toEqual({ label: expect.stringMatching(/10/) });
  });

  it('days are the phone’s: the same two posts are one day in UTC+14, two in UTC', () => {
    const newer = post('2026-12-15T02:00:00Z');
    const older = post('2026-12-14T20:00:00Z'); // 15 Dec 10:00 in Kiritimati
    expect(feedSeam(newer, older, now, 'Pacific/Kiritimati')).toEqual({ label: null });
    expect(feedSeam(newer, older, now, 'UTC').label).toBe('Yesterday');
    // And in UTC-10 they are 14 Dec 16:00 and 14 Dec 10:00: one day, "today" there.
    expect(feedSeam(newer, older, now, 'Pacific/Honolulu')).toEqual({ label: null });
  });
});

// 6.1y (the human, 2026-12-16): the dot before a post is orange only while the post, or a reply
// under it, is new to the person: written by someone else after their read mark on the tab when
// they opened the group.
describe('threadIsNew', () => {
  const ME = 'me';
  const since = '2026-12-15T08:00:00+00:00';
  const item = (authorId: string, createdAt: string, removedAt: string | null = null) => ({
    authorId,
    createdAt,
    removedAt,
  });
  const thread = (
    authorId: string,
    createdAt: string,
    replies: ReturnType<typeof item>[] = [],
  ) => ({ ...item(authorId, createdAt), replies });

  it('someone else’s post after the mark is new', () => {
    expect(threadIsNew(thread('bob', '2026-12-15T08:30:00+00:00'), since, ME)).toBe(true);
  });

  it('a post from before the mark, or at it, isn’t', () => {
    expect(threadIsNew(thread('bob', '2026-12-15T07:59:00+00:00'), since, ME)).toBe(false);
    expect(threadIsNew(thread('bob', '2026-12-15T08:00:00+00:00'), since, ME)).toBe(false);
  });

  it('compares times, not text: another offset or fractions of a second', () => {
    // 09:30+02:00 is 07:30 UTC, before the mark; 08:00:00.5 is after it.
    expect(threadIsNew(thread('bob', '2026-12-15T09:30:00+02:00'), since, ME)).toBe(false);
    expect(threadIsNew(thread('bob', '2026-12-15T08:00:00.500123+00:00'), since, ME)).toBe(true);
  });

  it('the person’s own posts are never new to them', () => {
    expect(threadIsNew(thread(ME, '2026-12-15T09:00:00+00:00'), since, ME)).toBe(false);
  });

  it('a new reply under an older post makes it new; their own reply doesn’t', () => {
    const old = '2026-12-14T20:00:00+00:00';
    expect(
      threadIsNew(thread(ME, old, [item('carol', '2026-12-15T08:05:00+00:00')]), since, ME),
    ).toBe(true);
    expect(
      threadIsNew(thread('bob', old, [item(ME, '2026-12-15T08:05:00+00:00')]), since, ME),
    ).toBe(false);
    expect(
      threadIsNew(thread('bob', old, [item('carol', '2026-12-15T07:00:00+00:00')]), since, ME),
    ).toBe(false);
  });

  it('a removed post or reply isn’t new (the server doesn’t count them either)', () => {
    const removed = { ...item('bob', '2026-12-15T09:00:00+00:00', '2026-12-15T09:10:00+00:00') };
    expect(threadIsNew({ ...removed, replies: [] }, since, ME)).toBe(false);
    expect(threadIsNew(thread('bob', '2026-12-14T20:00:00+00:00', [removed]), since, ME)).toBe(
      false,
    );
  });

  it('no mark (it couldn’t load, or is still loading): nothing is new', () => {
    expect(threadIsNew(thread('bob', '2026-12-15T09:00:00+00:00'), undefined, ME)).toBe(false);
    expect(threadIsNew(thread('bob', '2026-12-15T09:00:00+00:00'), 'not a time', ME)).toBe(false);
  });
});

// 6.1ap (the human, 2026-12-18): a new reply's rail and elbow are orange; isNewTo decides it for
// one post or reply, by the same rule as the thread's dot.
describe('isNewTo', () => {
  const since = '2026-12-15T08:00:00+00:00';
  const item = (authorId: string, createdAt: string, removedAt: string | null = null) => ({
    authorId,
    createdAt,
    removedAt,
  });

  it('someone else’s, after the mark: new', () => {
    expect(isNewTo(item('bob', '2026-12-15T08:00:01+00:00'), since, 'me')).toBe(true);
  });

  it('at or before the mark, the person’s own, removed, or no mark: not new', () => {
    expect(isNewTo(item('bob', '2026-12-15T08:00:00+00:00'), since, 'me')).toBe(false);
    expect(isNewTo(item('me', '2026-12-15T09:00:00+00:00'), since, 'me')).toBe(false);
    expect(
      isNewTo(item('bob', '2026-12-15T09:00:00+00:00', '2026-12-15T09:05:00+00:00'), since, 'me'),
    ).toBe(false);
    expect(isNewTo(item('bob', '2026-12-15T09:00:00+00:00'), undefined, 'me')).toBe(false);
    expect(isNewTo(item('bob', '2026-12-15T09:00:00+00:00'), 'not a time', 'me')).toBe(false);
  });
});
