import {
  mergeFeed,
  readTodayLabel,
  toGroupToday,
  toMembers,
  toPosts,
  toPrayed,
  toPracticeStudies,
  toThreads,
  withoutPost,
  withRemoved,
  withPrayed,
  type FeedPage,
  type GroupPost,
} from '@/features/groups/api/discussion';
import { kindsInTab, postKindParam } from '@/features/groups/lib/postKind';
import { postBodyProblem } from '@/features/groups/schemas';
import { postTimeLabel, withinMinutes } from '@/lib/dates';
import {
  groupActionErrorMessage,
  GROUPS_OFFLINE,
  postErrorMessage,
  prayedErrorMessage,
} from '@/lib/errors';

// Task 4.3: the group home's pure pieces (R5 "today in this group", R6 posts and replies).

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const GROUP = ID(100);

function post(n: number, overrides: Partial<GroupPost> = {}): GroupPost {
  return {
    id: ID(n),
    groupId: GROUP,
    authorId: ID(900),
    kind: 'message',
    studyId: null,
    parentId: null,
    body: `Post ${n}`,
    createdAt: `2026-11-30T0${n % 10}:00:00+00:00`,
    editedAt: null,
    removedAt: null,
    hiddenAt: null,
    ...overrides,
  };
}

describe('posts from the server', () => {
  it('maps rows and refuses a shape the app doesn’t understand', () => {
    const row = {
      id: ID(1),
      group_id: GROUP,
      author_id: ID(900),
      kind: 'question',
      study_id: ID(50),
      parent_id: null,
      body: 'What stood out?',
      created_at: '2026-11-30T08:00:00+00:00',
      edited_at: null,
    };
    expect(toPosts([row])).toEqual([
      {
        id: ID(1),
        groupId: GROUP,
        authorId: ID(900),
        kind: 'question',
        studyId: ID(50),
        parentId: null,
        body: 'What stood out?',
        createdAt: '2026-11-30T08:00:00+00:00',
        editedAt: null,
        removedAt: null,
        hiddenAt: null,
      },
    ]);
    expect(() => toPosts([{ ...row, kind: 'poll' }])).toThrow();
  });

  it('keeps the time a moderator removed the author’s own post (6.1ab)', () => {
    const row = {
      id: ID(3),
      group_id: GROUP,
      author_id: ID(900),
      kind: 'message',
      study_id: null,
      parent_id: null,
      body: 'Something unkind.',
      created_at: '2026-11-30T08:00:00+00:00',
      edited_at: null,
      removed_at: null,
      hidden_at: '2026-11-30T10:00:00+00:00',
    };
    expect(toPosts([row])[0]).toEqual(
      expect.objectContaining({
        body: 'Something unkind.',
        removedAt: null,
        hiddenAt: '2026-11-30T10:00:00+00:00',
      }),
    );
  });

  it('keeps a post an admin deleted as a placeholder with no text (6.1b)', () => {
    const row = {
      id: ID(2),
      group_id: GROUP,
      author_id: ID(900),
      kind: 'message',
      study_id: null,
      parent_id: null,
      body: '',
      created_at: '2026-11-30T08:00:00+00:00',
      edited_at: null,
      removed_at: '2026-11-30T09:00:00+00:00',
    };
    expect(toPosts([row])[0]).toEqual(
      expect.objectContaining({ body: '', removedAt: '2026-11-30T09:00:00+00:00' }),
    );
  });

  it('puts replies under their post, oldest first, and leaves out orphans', () => {
    const parent = post(1);
    const later = post(3, { parentId: ID(1), createdAt: '2026-11-30T09:30:00+00:00' });
    const earlier = post(2, { parentId: ID(1), createdAt: '2026-11-30T09:00:00+00:00' });
    const orphan = post(4, { parentId: ID(77) });
    const [thread] = toThreads([parent], [later, orphan, earlier]);
    expect(thread?.replies.map((r) => r.id)).toEqual([ID(2), ID(3)]);
  });

  it('shows each post once when refreshed pages overlap', () => {
    const page = (ids: number[]): FeedPage => ({
      threads: ids.map((n) => ({ ...post(n), replies: [], prayed: null, practice: null })),
      nextBefore: null,
    });
    expect(mergeFeed([page([5, 4, 3]), page([3, 2, 1])]).map((t) => t.id)).toEqual(
      [5, 4, 3, 2, 1].map(ID),
    );
    expect(mergeFeed(undefined)).toEqual([]);
  });

  it('removes a deleted post or reply from every page at once', () => {
    const thread = {
      ...post(1),
      replies: [post(2, { parentId: ID(1) })],
      prayed: null,
      practice: null,
    };
    const data = {
      pages: [
        {
          threads: [thread, { ...post(3), replies: [], prayed: null, practice: null }],
          nextBefore: null,
        },
      ],
      pageParams: [null],
    };
    expect(withoutPost(data, ID(3))?.pages[0]?.threads.map((t) => t.id)).toEqual([ID(1)]);
    expect(withoutPost(data, ID(2))?.pages[0]?.threads[0]?.replies).toEqual([]);
    expect(withoutPost(undefined, ID(1))).toBeUndefined();
  });
});

describe('tabs and prayer requests (2026-12-02)', () => {
  it('reads the three kinds of post, and a tab name from a route or push', () => {
    expect(postKindParam('message')).toBe('message');
    expect(postKindParam('question')).toBe('question');
    expect(postKindParam('prayer')).toBe('prayer');
    for (const bad of [undefined, null, '', 'poll', 'Prayer', ['prayer']]) {
      expect(postKindParam(bad)).toBeNull();
    }
  });

  it('gives each prayer request its count and the caller’s own mark; others get none', () => {
    const prayed = toPrayed([{ post_id: ID(1), prayed_count: 3, prayed_by_me: true }]);
    const threads = toThreads(
      [post(1, { kind: 'prayer' }), post(2, { kind: 'prayer' })],
      [],
      prayed,
    );
    expect(threads.map((t) => t.prayed)).toEqual([{ count: 3, mine: true }, null]);
    expect(toThreads([post(3)], [])[0]?.prayed).toBeNull();
    expect(() => toPrayed([{ post_id: ID(1), prayed_count: -1, prayed_by_me: false }])).toThrow();
    expect(() => toPrayed([{ post_id: 'x', prayed_count: 1, prayed_by_me: false }])).toThrow();
  });

  it('Discussion shows "I did it" shares too; the other tabs show their own kind (6.1f)', () => {
    expect(kindsInTab('message')).toEqual(['message', 'practice']);
    expect(kindsInTab('question')).toEqual(['question']);
    expect(kindsInTab('prayer')).toEqual(['prayer']);
    expect(postKindParam('practice')).toBeNull(); // not a tab
    const share = {
      id: ID(1),
      group_id: GROUP,
      author_id: ID(900),
      kind: 'practice',
      study_id: ID(50),
      parent_id: null,
      body: 'I called my sister.',
      created_at: '2026-11-30T08:00:00+00:00',
      edited_at: null,
    };
    expect(toPosts([share])[0]?.kind).toBe('practice');
  });

  it('gives each "I did it" its study’s day and title; other posts get none', () => {
    const studies = toPracticeStudies([
      { post_id: ID(1), study_id: ID(9), study_date: '2026-12-13', title: 'Words that heal' },
    ]);
    const threads = toThreads([post(1, { kind: 'practice' }), post(2)], [], new Map(), studies);
    expect(threads.map((t) => t.practice)).toEqual([
      { studyId: ID(9), date: '2026-12-13', title: 'Words that heal', specialLabel: null },
      null,
    ]);
    // 6.1g: a special keeps its label, for "put the Christmas special into practice".
    expect(
      toPracticeStudies([
        {
          post_id: ID(1),
          study_id: ID(9),
          study_date: '2026-12-25',
          title: 'The Word became flesh',
          special_label: 'Christmas',
        },
      ]).get(ID(1))?.specialLabel,
    ).toBe('Christmas');
    expect(() =>
      toPracticeStudies([{ post_id: ID(1), study_id: ID(9), study_date: '13/12', title: 'x' }]),
    ).toThrow();
  });

  it('an "I did it" an admin deletes loses its study with its words', () => {
    const data = {
      pages: [
        {
          threads: [
            {
              ...post(1, { kind: 'practice' as const }),
              replies: [],
              prayed: null,
              practice: {
                studyId: ID(9),
                date: '2026-12-13',
                title: 'Words that heal',
                specialLabel: null,
              },
            },
          ],
          nextBefore: null,
        },
      ],
      pageParams: [null],
    };
    const [thread] = withRemoved(data, ID(1))?.pages[0]?.threads ?? [];
    expect(thread).toMatchObject({ body: '', studyId: null, practice: null });
  });

  it('changes one prayer request’s count in every page, leaving the rest', () => {
    const data = {
      pages: [
        {
          threads: [
            {
              ...post(1, { kind: 'prayer' as const }),
              replies: [],
              prayed: { count: 2, mine: false },
              practice: null,
            },
            { ...post(2, { kind: 'prayer' as const }), replies: [], prayed: null, practice: null },
          ],
          nextBefore: null,
        },
      ],
      pageParams: [null],
    };
    const marked = withPrayed(data, ID(1), (p) => ({ count: p.count + 1, mine: true }));
    expect(marked?.pages[0]?.threads.map((t) => t.prayed)).toEqual([
      { count: 3, mine: true },
      null,
    ]);
    // A request the server sent no count for starts from nobody.
    const first = withPrayed(data, ID(2), (p) => ({ count: p.count + 1, mine: true }));
    expect(first?.pages[0]?.threads[1]?.prayed).toEqual({ count: 1, mine: true });
    expect(withPrayed(undefined, ID(1), (p) => p)).toBeUndefined();
  });

  it('explains a failed "I prayed"', () => {
    expect(prayedErrorMessage({ message: 'TypeError: Network request failed' })).toBe(
      GROUPS_OFFLINE,
    );
    expect(prayedErrorMessage({ message: 'NOT_FOUND', code: 'P0001' })).toBe(
      'That prayer request has been removed.',
    );
    expect(prayedErrorMessage({ message: 'boom', code: 'XX000' })).toBe(
      'We couldn’t save that. Try again.',
    );
  });
});

describe('members and today in this group (R5)', () => {
  it('builds avatar links from the stored path', () => {
    const [member] = toMembers(
      [
        {
          user_id: ID(1),
          display_name: 'Bob',
          avatar_path: `${ID(1)}/a.jpg`,
          role: 'owner',
          joined_at: '2026-11-01T00:00:00+00:00',
        },
      ],
      (path) => `https://storage.test/avatars/${path}`,
    );
    expect(member).toMatchObject({ id: ID(1), name: 'Bob', role: 'owner' });
    expect(member?.avatarUrl).toBe(`https://storage.test/avatars/${ID(1)}/a.jpg`);
  });

  it('reads one row, with no study on a day without one', () => {
    expect(
      toGroupToday([
        {
          study_id: null,
          title: null,
          member_count: 3,
          completed_count: 0,
          completed_user_ids: [],
        },
      ]),
    ).toEqual({ study: null, memberCount: 3, completedCount: 0, completedUserIds: [] });
    expect(() => toGroupToday([])).toThrow();
  });

  it('says how many members have read today', () => {
    expect(readTodayLabel({ memberCount: 5, completedCount: 2 })).toBe('2 of 5 members read today');
    expect(readTodayLabel({ memberCount: 1, completedCount: 1 })).toBe('1 of 1 member read today');
    expect(readTodayLabel({ memberCount: 3, completedCount: 0 })).toBe('0 of 3 members read today');
  });
});

describe('post times and the edit window (R6)', () => {
  const at = (iso: string) => new Date(iso);
  const nowUtc = at('2026-11-30T12:00:00Z');

  it('counts minutes within the hour', () => {
    expect(postTimeLabel(at('2026-11-30T11:59:40Z'), nowUtc, 'UTC', 'en-AU')).toBe('Just now');
    expect(postTimeLabel(at('2026-11-30T11:55:00Z'), nowUtc, 'UTC', 'en-AU')).toBe('5 min ago');
    expect(postTimeLabel(at('2026-11-30T11:00:01Z'), nowUtc, 'UTC', 'en-AU')).toBe('59 min ago');
  });

  it('names the day in the phone’s zone: UTC+14 and UTC-10', () => {
    // 08:15 UTC is 22:15 the same day in Kiritimati (UTC+14), whose "now" is 02:00 on 1 Dec.
    expect(postTimeLabel(at('2026-11-30T08:15:00Z'), nowUtc, 'Pacific/Kiritimati', 'en-AU')).toBe(
      'Yesterday, 10:15 pm',
    );
    // In Honolulu (UTC-10) both are on 29/30 Nov: 22:15 on the 29th, now 02:00 on the 30th.
    expect(postTimeLabel(at('2026-11-30T08:15:00Z'), nowUtc, 'Pacific/Honolulu', 'en-AU')).toBe(
      'Yesterday, 10:15 pm',
    );
    expect(postTimeLabel(at('2026-11-30T08:15:00Z'), nowUtc, 'UTC', 'en-AU')).toBe(
      'Today, 8:15 am',
    );
    expect(postTimeLabel(at('2026-11-27T08:15:00Z'), nowUtc, 'UTC', 'en-AU')).toBe(
      'Fri 27 Nov, 8:15 am',
    );
  });

  it('keeps the wall-clock time across a DST change', () => {
    // Sydney moved to daylight time early on Sunday 4 Oct 2026: 09:00 local was 23:00 UTC the day
    // before (UTC+10) and is 22:00 UTC after (UTC+11).
    const now = at('2026-10-04T02:00:00Z'); // 13:00 on 4 Oct in Sydney
    expect(postTimeLabel(at('2026-10-02T23:00:00Z'), now, 'Australia/Sydney', 'en-AU')).toBe(
      'Yesterday, 9:00 am',
    );
    expect(postTimeLabel(at('2026-10-03T22:00:00Z'), now, 'Australia/Sydney', 'en-AU')).toBe(
      'Today, 9:00 am',
    );
  });

  it('falls back to UTC for an unknown zone', () => {
    expect(postTimeLabel(at('2026-11-30T08:15:00Z'), nowUtc, 'Not/AZone', 'en-AU')).toBe(
      'Today, 8:15 am',
    );
  });

  it('allows edits for 15 minutes', () => {
    expect(withinMinutes(at('2026-11-30T11:45:01Z'), nowUtc, 15)).toBe(true);
    expect(withinMinutes(at('2026-11-30T11:45:00Z'), nowUtc, 15)).toBe(false);
  });
});

describe('post rules and messages', () => {
  it('needs some words, and no more than 2,000 characters as Postgres counts them', () => {
    expect(postBodyProblem('  \n ')).toBe('Write something first.');
    expect(postBodyProblem('Amen')).toBeNull();
    expect(postBodyProblem('🙏'.repeat(2000))).toBeNull();
    expect(postBodyProblem('a'.repeat(2001))).toBe('Use 2,000 characters or fewer.');
  });

  const server = (message: string) => ({ message, code: 'P0001', details: '', hint: '' });
  const offline = { message: 'TypeError: Network request failed', code: '', details: '', hint: '' };

  it('explains each posting failure', () => {
    expect(postErrorMessage(server('BLOCKED_CONTENT'))).toMatch(/words this community/);
    expect(postErrorMessage(server('EDIT_WINDOW_CLOSED'))).toMatch(/15 minutes/);
    expect(postErrorMessage(server('STUDY_NOT_ACCESSIBLE'))).toMatch(/can’t be linked/);
    expect(postErrorMessage(server('NOT_MEMBER'))).toBe('You’re no longer in this group.');
    expect(postErrorMessage(server('NOT_FOUND'))).toBe('That post has been removed.');
    expect(postErrorMessage(offline)).toBe(GROUPS_OFFLINE);
    expect(postErrorMessage(server('SOMETHING_ELSE'))).toBe(
      'We couldn’t send your post. Try again.',
    );
  });

  it('explains each group action failure', () => {
    expect(groupActionErrorMessage(server('OWNER_MUST_TRANSFER'))).toMatch(
      /Make another member the owner/,
    );
    expect(groupActionErrorMessage(server('NOT_OWNER'))).toBe(
      'Only the group’s owner can do that.',
    );
    expect(groupActionErrorMessage(server('NOT_GROUP_ADMIN'))).toBe(
      'Only the group’s owner and admins can do that.',
    );
    expect(groupActionErrorMessage(server('NOT_ALLOWED'))).toBe('You can’t do that to this post.');
    expect(groupActionErrorMessage(offline)).toBe(GROUPS_OFFLINE);
  });
});
