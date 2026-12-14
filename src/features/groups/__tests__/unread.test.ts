import {
  tabBarTotal,
  toUnreadByGroup,
  UNREAD_TAB,
  unreadBadgeText,
  unreadLabel,
} from '@/features/groups/api/unread';

// 6.1i: reading the server's counts, and how a count is shown and said.
const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';

describe('toUnreadByGroup', () => {
  it('keys each group’s tabs by post kind and adds them up', () => {
    expect(
      toUnreadByGroup([
        { group_id: A, discussion: 2, questions: 1, prayer: 4, muted: false },
        { group_id: B, discussion: 0, questions: 0, prayer: 0, muted: true },
      ]),
    ).toEqual({
      [A]: { counts: { message: 2, question: 1, prayer: 4 }, total: 7, muted: false },
      [B]: { counts: { message: 0, question: 0, prayer: 0 }, total: 0, muted: true },
    });
  });

  it('reads a strange count as none, and a missing muted as not muted', () => {
    expect(toUnreadByGroup([{ group_id: A, discussion: -1, questions: 'x', prayer: 1.5 }])).toEqual(
      { [A]: { counts: { message: 0, question: 0, prayer: 0 }, total: 0, muted: false } },
    );
  });

  it('refuses rows that aren’t groups', () => {
    expect(() => toUnreadByGroup([{ group_id: 'nope' }])).toThrow();
    expect(() => toUnreadByGroup('nope')).toThrow();
  });
});

describe('showing a count', () => {
  it.each([
    [1, '1', '1 unread'],
    [99, '99', '99 unread'],
    [100, '99+', 'more than 99 unread'],
    [300, '99+', 'more than 99 unread'],
  ])('%i reads “%s” and is said “%s”', (total, text, label) => {
    expect(unreadBadgeText(total)).toBe(text);
    expect(unreadLabel(total)).toBe(label);
  });
});

describe('tabBarTotal', () => {
  it('adds up every group that isn’t muted', () => {
    const unread = toUnreadByGroup([
      { group_id: A, discussion: 2, questions: 1, prayer: 0, muted: false },
      { group_id: B, discussion: 9, questions: 0, prayer: 0, muted: true },
    ]);
    expect(tabBarTotal(unread)).toBe(3);
  });

  it('is zero before the counts arrive', () => {
    expect(tabBarTotal(undefined)).toBe(0);
  });
});

it('names the server’s tabs for the app’s post kinds', () => {
  expect(UNREAD_TAB).toEqual({ message: 'discussion', question: 'questions', prayer: 'prayer' });
});
