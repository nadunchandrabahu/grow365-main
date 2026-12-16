import { GROUP_LIMITS } from '@/features/groups/api/groups';
import {
  allowanceHeading,
  allowanceNote,
  fullBody,
  fullTitle,
  groupAllowance,
  ownedGroups,
} from '@/features/groups/lib/groupAllowance';

// 6.1z (R5): how many groups someone can still start.
const owner = { role: 'owner' as const, everyone: false };
const admin = { role: 'admin' as const, everyone: false };
const member = { role: 'member' as const, everyone: false };
const updates = { role: 'member' as const, everyone: true };
const owning = (n: number) => Array.from({ length: n }, () => owner);

describe('groupAllowance', () => {
  it('is 5 groups', () => {
    expect(GROUP_LIMITS.ownedMax).toBe(5);
  });

  it('counts only the groups they own, never Lou’s updates', () => {
    const groups = [
      updates,
      owner,
      admin,
      member,
      owner,
      { role: 'owner' as const, everyone: true },
    ];
    expect(ownedGroups(groups)).toHaveLength(2);
    expect(groupAllowance(groups, 5)).toEqual({ kind: 'room', owned: 2, max: 5, afterThis: 2 });
  });

  it('leaves room until the 5th, which is the last', () => {
    expect(groupAllowance([], 5)).toEqual({ kind: 'room', owned: 0, max: 5, afterThis: 4 });
    expect(groupAllowance(owning(3), 5)).toEqual({ kind: 'room', owned: 3, max: 5, afterThis: 1 });
    expect(groupAllowance(owning(4), 5)).toEqual({ kind: 'room', owned: 4, max: 5, afterThis: 0 });
  });

  it('is full at 5, and above it (someone was made owner of more)', () => {
    expect(groupAllowance(owning(5), 5)).toEqual({ kind: 'full', owned: 5, max: 5 });
    expect(groupAllowance(owning(7), 5)).toEqual({ kind: 'full', owned: 7, max: 5 });
  });

  it('doesn’t know before their groups have loaded', () => {
    expect(groupAllowance(undefined, 5)).toEqual({ kind: 'unknown', max: 5 });
  });
});

describe('the words', () => {
  it('says how many are left after this one', () => {
    expect(allowanceNote(groupAllowance([], 5))).toBe('After this one, you can start 4 more.');
    expect(allowanceNote(groupAllowance(owning(3), 5))).toBe(
      'After this one, you can start 1 more.',
    );
  });

  it('says when this is the last one', () => {
    expect(allowanceNote(groupAllowance(owning(4), 5))).toBe(
      'This will be your last one. You can own up to 5 groups.',
    );
  });

  it('says the limit when it can’t count', () => {
    expect(allowanceNote(groupAllowance(undefined, 5))).toBe('You can own up to 5 groups.');
  });

  it('heads the meter with the count', () => {
    expect(allowanceHeading(2, 5)).toBe('Groups you own: 2 of 5');
  });

  it('explains the limit and how to make room', () => {
    expect(fullTitle(5)).toBe('You own 5 groups');
    expect(fullBody(5, 5)).toBe(
      'That’s the most one person can own. To start a new one, delete a group you own, or make another member its owner in Group info.',
    );
    expect(fullBody(7, 5)).toMatch(/^One person can own up to 5 groups\. To start a new one/);
  });
});
