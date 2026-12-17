import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import {
  newDecisionCount,
  reportsRowValue,
  toBlockedPeople,
  toMyReports,
  type MyReport,
} from '@/features/safety/api/safety';
import {
  outcomeLabel,
  outcomeSentence,
  reportHeading,
  targetLine,
} from '@/features/safety/components/YourReportsScreen';
import { notificationTarget } from '@/features/notifications/lib/notificationTarget';
import * as dates from '@/lib/dates';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { safetyErrorMessage } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { answerDialog, expectDialog, noDialog } from '@/test/confirmDialog';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// 6.1ab: Profile → Safety (Your reports, Blocked people). Env and the Supabase client are the
// boundaries; the screens, the query hooks and the server's answers (SPEC §6) run as written.
jest.mock('@/lib/env', () => ({
  ...jest.requireActual('@/lib/env'),
  getEnv: jest.fn(),
  requireEnv: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({
  ...jest.requireActual('@/lib/supabase'),
  getSupabase: jest.fn(),
}));

const VALID_ENV: EnvResult = {
  ok: true,
  env: {
    supabaseUrl: 'http://10.0.2.2:54321',
    supabasePublishableKey: 'sb_publishable_test',
    appEnv: 'local',
    googleWebClientId: null,
    googleIosClientId: null,
    sentryDsn: null,
  },
};
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const OFFLINE = { message: 'TypeError: Network request failed', code: '', details: '', hint: '' };

type ReportRow = {
  id: string;
  target_type: 'post' | 'user' | 'group';
  target_id: string;
  target_state: 'shown' | 'hidden' | 'deleted' | 'removed' | 'gone';
  target_text: string | null;
  group_name: string | null;
  reason: string;
  status: 'open' | 'actioned' | 'dismissed';
  outcome: 'removed' | 'picture_removed' | 'action_taken' | 'kept' | null;
  outcome_note: string | null;
  created_at: string;
  resolved_at: string | null;
  is_new: boolean;
};
const OPEN: ReportRow = {
  id: ID(1),
  target_type: 'post',
  target_id: ID(21),
  target_state: 'shown',
  target_text: 'Still up for now.',
  group_name: 'Thursday Night Study',
  reason: 'Odd',
  status: 'open',
  outcome: null,
  outcome_note: null,
  created_at: '2026-11-30T09:00:00+00:00',
  resolved_at: null,
  is_new: false,
};
const REMOVED: ReportRow = {
  ...OPEN,
  id: ID(2),
  target_id: ID(22),
  target_state: 'hidden',
  target_text: 'Something unkind.',
  reason: 'Rude',
  status: 'actioned',
  outcome: 'removed',
  outcome_note: 'Thank you for telling us.',
  resolved_at: '2026-11-30T11:00:00+00:00',
  is_new: true,
};
const KEPT: ReportRow = {
  ...OPEN,
  id: ID(3),
  target_type: 'user',
  target_id: ID(23),
  target_text: 'Sid',
  group_name: null,
  reason: 'Pesters me',
  status: 'dismissed',
  outcome: 'kept',
  outcome_note: 'It’s a difference of opinion, not abuse.',
  resolved_at: '2026-11-29T10:00:00+00:00',
  is_new: false,
};

let fake: ReturnType<typeof createFakeSupabase>;
let reports: ReportRow[];
let blocked: {
  person_id: string;
  display_name: string;
  avatar_path: string | null;
  closed: boolean;
  blocked_at: string;
}[];

beforeEach(() => {
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  jest.spyOn(dates, 'deviceTimeZone').mockReturnValue('UTC');
  jest.spyOn(dates, 'now').mockReturnValue(new Date('2026-11-30T12:00:00Z'));
  fake = createFakeSupabase(fakeSession('rae@test.local'));
  reports = [OPEN, REMOVED, KEPT];
  blocked = [
    {
      person_id: ID(31),
      display_name: 'Sid',
      avatar_path: `${ID(31)}/a.jpg`,
      closed: false,
      blocked_at: '2026-11-28T10:00:00+00:00',
    },
    {
      person_id: ID(32),
      display_name: 'Max',
      avatar_path: null,
      closed: true,
      blocked_at: '2026-11-20T10:00:00+00:00',
    },
  ];
  const answer = fake.rpc.getMockImplementation();
  fake.rpc.mockImplementation(async (name: string, args?: Record<string, unknown>) => {
    if (name === 'my_reports') return { data: reports, error: null };
    if (name === 'mark_reports_seen') {
      const changed = reports.filter((r) => r.is_new).length;
      reports = reports.map((r) => ({ ...r, is_new: false }));
      return { data: changed, error: null };
    }
    if (name === 'my_blocked_people') return { data: blocked, error: null };
    return answer ? answer(name, args) : { data: null, error: null };
  });
  fake.deletes.mockImplementation(async (table: string, _column: string, value: unknown) => {
    if (table === 'user_blocks') blocked = blocked.filter((b) => b.person_id !== value);
    return { error: null };
  });
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

afterEach(() => {
  jest.restoreAllMocks();
});

const rpcCalls = (name: string) => fake.rpc.mock.calls.filter(([n]) => n === name);

describe('Profile → Safety', () => {
  it('shows Your reports with the unseen decisions and Blocked people with the count', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    const reportsRow = await screen.findByRole('link', { name: 'Your reports: 1 update' });
    expect(
      screen.getByTestId('profile-reports-badge-text', { includeHiddenElements: true }),
    ).toHaveTextContent('1');
    expect(await screen.findByRole('link', { name: 'Blocked people: 2' })).toBeOnTheScreen();
    await fireEvent.press(reportsRow);
    expect(await screen.findByTestId('your-reports-screen')).toBeOnTheScreen();
    expect(screen).toHavePathname('/profile/reports');
  });

  it('says how many are under review once every decision is seen, and opens Blocked people', async () => {
    reports = [OPEN, { ...REMOVED, is_new: false }];
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    expect(
      await screen.findByRole('link', { name: 'Your reports: 1 under review' }),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('profile-reports-badge')).toBeNull();
    await fireEvent.press(screen.getByRole('link', { name: 'Blocked people: 2' }));
    expect(await screen.findByTestId('blocked-people-screen')).toBeOnTheScreen();
    expect(screen).toHavePathname('/profile/blocked');
  });

  it('shows plain rows when nothing is reported or blocked', async () => {
    reports = [];
    blocked = [];
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    expect(await screen.findByRole('link', { name: 'Your reports' })).toBeOnTheScreen();
    expect(await screen.findByRole('link', { name: 'Blocked people' })).toBeOnTheScreen();
  });
});

describe('Your reports', () => {
  it('lists Under review, then Decided, with what, why, the outcome and the moderator’s message', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/reports' });
    await screen.findByTestId('your-reports-list');
    expect(screen.getByRole('header', { name: 'Under review' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Decided' })).toBeOnTheScreen();

    const open = within(screen.getByTestId(`your-report-${ID(1)}`));
    expect(open.getByText('Post in Thursday Night Study')).toBeOnTheScreen();
    expect(open.getByText('Reported 30 November 2026')).toBeOnTheScreen();
    expect(open.getByTestId(`your-report-${ID(1)}-status`)).toHaveTextContent('Under review');
    expect(open.getByTestId(`your-report-${ID(1)}-target`)).toHaveTextContent('Still up for now.');
    expect(open.getByTestId(`your-report-${ID(1)}-reason`)).toHaveTextContent('Odd');
    expect(open.getByText('A moderator will look at it, usually within a day.')).toBeOnTheScreen();

    const removed = within(screen.getByTestId(`your-report-${ID(2)}`));
    expect(removed.getByTestId(`your-report-${ID(2)}-status`)).toHaveTextContent('Removed');
    expect(removed.getByTestId(`your-report-${ID(2)}-new`)).toBeOnTheScreen();
    expect(
      removed.getByText('A moderator removed this post. Thank you for reporting it.'),
    ).toBeOnTheScreen();
    expect(removed.getByText('Message from the moderator')).toBeOnTheScreen();
    expect(removed.getByTestId(`your-report-${ID(2)}-note`)).toHaveTextContent(
      'Thank you for telling us.',
    );

    const kept = within(screen.getByTestId(`your-report-${ID(3)}`));
    expect(kept.getByText('Person')).toBeOnTheScreen();
    expect(kept.getByTestId(`your-report-${ID(3)}-status`)).toHaveTextContent('No action');
    expect(kept.getByText('A moderator reviewed this and took no action.')).toBeOnTheScreen();
    expect(kept.getByText('Why')).toBeOnTheScreen();
    expect(kept.getByTestId(`your-report-${ID(3)}-note`)).toHaveTextContent(
      'It’s a difference of opinion, not abuse.',
    );
    expect(kept.queryByTestId(`your-report-${ID(3)}-new`)).toBeNull();
  });

  it('marks the new decisions seen once, and keeps their New tag while open', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/reports' });
    await screen.findByTestId('your-reports-list');
    await waitFor(() => expect(rpcCalls('mark_reports_seen')).toHaveLength(1));
    expect(screen.getByTestId(`your-report-${ID(2)}-new`)).toBeOnTheScreen();
  });

  it('asks nothing to be marked when there’s nothing new', async () => {
    reports = [OPEN, KEPT];
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/reports' });
    await screen.findByTestId('your-reports-list');
    expect(rpcCalls('mark_reports_seen')).toHaveLength(0);
  });

  it('invites a first report when there are none', async () => {
    reports = [];
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/reports' });
    expect(await screen.findByTestId('your-reports-empty')).toHaveTextContent(
      /Nothing reported.*open its menu and choose Report/,
    );
  });

  it('says when it can’t load offline, and tries again', async () => {
    const answer = fake.rpc.getMockImplementation();
    fake.rpc.mockImplementation(async (name: string, args?: Record<string, unknown>) =>
      name === 'my_reports'
        ? { data: null, error: OFFLINE }
        : (answer?.(name, args) ?? { data: null, error: null }),
    );
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/reports' });
    expect(await screen.findByTestId('your-reports-error')).toHaveTextContent(
      'You’re offline. Connect to the internet to see your reports.',
    );
    if (answer) fake.rpc.mockImplementation(answer);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('your-reports-list')).toBeOnTheScreen();
  });
});

describe('Blocked people', () => {
  it('lists them newest first with when, and marks a closed account', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/blocked' });
    await screen.findByTestId('blocked-people-list');
    const sid = within(screen.getByTestId(`blocked-person-${ID(31)}`));
    expect(sid.getByText('Sid')).toBeOnTheScreen();
    expect(sid.getByText('Blocked 28 November 2026')).toBeOnTheScreen();
    const max = within(screen.getByTestId(`blocked-person-${ID(32)}`));
    expect(max.getByText('Blocked 20 November 2026. Their account is closed.')).toBeOnTheScreen();
  });

  it('unblocks after confirming, and the person leaves the list', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/blocked' });
    await screen.findByTestId('blocked-people-list');
    await fireEvent.press(screen.getByRole('button', { name: 'Unblock Sid' }));
    await expectDialog('Unblock Sid?', /posts and replies again/);
    await answerDialog('Cancel');
    expect(noDialog()).toBe(true);
    expect(fake.deletes).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Unblock Sid' }));
    await answerDialog('Unblock');
    await waitFor(() =>
      expect(fake.deletes).toHaveBeenCalledWith('user_blocks', 'blocked_id', ID(31)),
    );
    await waitFor(() => expect(screen.queryByTestId(`blocked-person-${ID(31)}`)).toBeNull());
    expect(screen.getByTestId(`blocked-person-${ID(32)}`)).toBeOnTheScreen();
  });

  it('puts the person back and says so when unblocking fails', async () => {
    fake.deletes.mockResolvedValueOnce({ error: OFFLINE });
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/blocked' });
    await screen.findByTestId('blocked-people-list');
    await fireEvent.press(screen.getByRole('button', { name: 'Unblock Sid' }));
    await answerDialog('Unblock');
    expect(await screen.findByTestId('blocked-people-unblock-error')).toHaveTextContent(
      'Sid: You’re offline. Connect to the internet, then unblock them.',
    );
    expect(await screen.findByTestId(`blocked-person-${ID(31)}`)).toBeOnTheScreen();
  });

  it('explains blocking when nobody is blocked', async () => {
    blocked = [];
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/blocked' });
    expect(await screen.findByTestId('blocked-people-empty')).toHaveTextContent(
      /You haven’t blocked anyone.*choose\s+Block/,
    );
  });

  it('says when it can’t load', async () => {
    const answer = fake.rpc.getMockImplementation();
    fake.rpc.mockImplementation(async (name: string, args?: Record<string, unknown>) =>
      name === 'my_blocked_people'
        ? { data: null, error: { message: 'boom', code: 'X' } }
        : (answer?.(name, args) ?? { data: null, error: null }),
    );
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/blocked' });
    // One retry first (not offline), as for every list.
    expect(
      await screen.findByTestId('blocked-people-error', undefined, { timeout: 5000 }),
    ).toHaveTextContent('We couldn’t load the people you’ve blocked.');
  });
});

describe('safety pieces', () => {
  const mine = (row: Partial<ReportRow>): MyReport => toMyReports([{ ...OPEN, ...row }])[0];

  it('reads my_reports rows and refuses shapes it doesn’t know', () => {
    expect(toMyReports([REMOVED])).toEqual([
      {
        id: ID(2),
        kind: 'post',
        targetId: ID(22),
        targetState: 'hidden',
        targetText: 'Something unkind.',
        groupName: 'Thursday Night Study',
        reason: 'Rude',
        outcome: 'removed',
        outcomeNote: 'Thank you for telling us.',
        createdAt: '2026-11-30T09:00:00+00:00',
        resolvedAt: '2026-11-30T11:00:00+00:00',
        isNew: true,
      },
    ]);
    expect(() => toMyReports([{ ...OPEN, outcome: 'banned' }])).toThrow();
    expect(() => toMyReports([{ ...OPEN, target_state: 'lost' }])).toThrow();
  });

  it('counts unseen decisions and words the Profile row', () => {
    const list = toMyReports([OPEN, REMOVED, { ...REMOVED, id: ID(5) }, KEPT]);
    expect(newDecisionCount(list)).toBe(2);
    expect(reportsRowValue(list)).toBe('2 updates');
    expect(reportsRowValue(toMyReports([REMOVED]))).toBe('1 update');
    expect(reportsRowValue(toMyReports([OPEN, KEPT]))).toBe('1 under review');
    expect(reportsRowValue(toMyReports([KEPT]))).toBeUndefined();
    expect(reportsRowValue(undefined)).toBeUndefined();
  });

  it('labels each outcome, never naming the moderator', () => {
    expect(outcomeLabel(mine({}))).toBe('Under review');
    expect(
      outcomeLabel(mine({ status: 'actioned', outcome: 'picture_removed', target_type: 'group' })),
    ).toBe('Picture removed');
    expect(outcomeLabel(mine({ status: 'actioned', outcome: 'action_taken' }))).toBe(
      'Action taken',
    );
    expect(outcomeLabel(mine({ status: 'dismissed', outcome: 'kept' }))).toBe('Kept up');
    expect(outcomeSentence(mine({ status: 'dismissed', outcome: 'kept' }))).toBe(
      'A moderator reviewed this post and kept it up.',
    );
    expect(
      outcomeSentence(mine({ status: 'dismissed', outcome: 'kept', target_type: 'group' })),
    ).toBe('A moderator reviewed this group and took no action.');
    expect(reportHeading(mine({ target_type: 'group', group_name: null }))).toBe('Group');
  });

  it('says why a reported post shows no words', () => {
    expect(targetLine(mine({ target_state: 'deleted', target_text: null }))).toEqual({
      text: 'Its author deleted this post.',
      placeholder: true,
    });
    expect(targetLine(mine({ target_state: 'removed', target_text: null }))).toEqual({
      text: 'A group admin deleted this post.',
      placeholder: true,
    });
    expect(
      targetLine(mine({ target_type: 'user', target_state: 'gone', target_text: null })).text,
    ).toBe('This account no longer exists.');
  });

  it('reads blocked people with their photo address', () => {
    expect(toBlockedPeople([blocked[0]], (path) => `https://cdn.test/${path}`)).toEqual([
      {
        id: ID(31),
        name: 'Sid',
        avatarUrl: `https://cdn.test/${ID(31)}/a.jpg`,
        closed: false,
        blockedAt: '2026-11-28T10:00:00+00:00',
      },
    ]);
    expect(() => toBlockedPeople([{ person_id: 'x' }], String)).toThrow();
  });

  it('opens Your reports from a “report reviewed” push', () => {
    expect(notificationTarget({ kind: 'report-decided' })).toEqual({ kind: 'report-decided' });
  });

  it('words failures', () => {
    expect(safetyErrorMessage(OFFLINE, 'blocks')).toBe(
      'You’re offline. Connect to the internet to see who you’ve blocked.',
    );
    expect(safetyErrorMessage({ message: 'x' }, 'unblock')).toBe(
      'They’re still blocked. Try again.',
    );
    expect(safetyErrorMessage({ message: 'x' }, 'reports')).toBe('We couldn’t load your reports.');
  });
});
