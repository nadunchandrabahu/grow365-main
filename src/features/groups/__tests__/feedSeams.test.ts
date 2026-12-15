import { feedSeam } from '@/features/groups/lib/feedSeams';

// The seams between a group's posts (2026-12-15): a day, a new person, or the same person again.
const now = new Date('2026-12-15T09:00:00Z');
const post = (authorId: string, createdAt: string) => ({ authorId, createdAt });

describe('feedSeam', () => {
  it('a new person on the same day: bead and line', () => {
    expect(
      feedSeam(
        post('bob', '2026-12-15T08:00:00Z'),
        post('amy', '2026-12-15T07:00:00Z'),
        now,
        'UTC',
      ),
    ).toEqual({ kind: 'line', label: null });
  });

  it('the same person again that day: just the bead', () => {
    expect(
      feedSeam(
        post('bob', '2026-12-15T08:00:00Z'),
        post('bob', '2026-12-15T01:00:00Z'),
        now,
        'UTC',
      ),
    ).toEqual({ kind: 'bead', label: null });
  });

  it('an older day below: the day, even for the same person', () => {
    expect(
      feedSeam(
        post('bob', '2026-12-15T08:00:00Z'),
        post('bob', '2026-12-14T20:00:00Z'),
        now,
        'UTC',
      ),
    ).toEqual({ kind: 'line', label: 'Yesterday' });
    expect(
      feedSeam(
        post('bob', '2026-12-14T08:00:00Z'),
        post('amy', '2026-12-10T20:00:00Z'),
        now,
        'UTC',
      ),
    ).toEqual({ kind: 'line', label: expect.stringMatching(/10/) });
  });

  it('days are the phone’s: the same two posts are one day in UTC+14, two in UTC', () => {
    const newer = post('bob', '2026-12-15T02:00:00Z');
    const older = post('bob', '2026-12-14T20:00:00Z'); // 15 Dec 10:00 in Kiritimati
    expect(feedSeam(newer, older, now, 'Pacific/Kiritimati')).toEqual({
      kind: 'bead',
      label: null,
    });
    expect(feedSeam(newer, older, now, 'UTC').label).toBe('Yesterday');
    // And in UTC-10 they are 14 Dec 16:00 and 14 Dec 10:00: one day, "today" there.
    expect(feedSeam(newer, older, now, 'Pacific/Honolulu')).toEqual({ kind: 'bead', label: null });
  });
});
