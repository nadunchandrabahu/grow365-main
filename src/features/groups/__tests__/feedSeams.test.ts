import { feedSeam } from '@/features/groups/lib/feedSeams';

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
