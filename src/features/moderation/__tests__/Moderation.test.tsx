import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { openReportsLabel, toOpenReports } from '@/features/moderation/api/moderation';
import * as dates from '@/lib/dates';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { moderationErrorMessage } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// Task 4.4: the moderation queue (R6); 6.1ab: one card per reported thing, with context, every
// reason, and a decision panel whose message the reporters see (a reason is required to keep it up). Env and the Supabase client are the boundaries; the
// screen, the query hooks and the server's answers (SPEC §6) run as written.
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
const serverError = (message: string) => ({ message, code: 'P0001', details: '', hint: '' });

type Row = {
  id: string;
  reporter_id: string;
  target_type: 'post' | 'user' | 'group';
  target_id: string;
  target_text: string | null;
  reason: string;
  created_at: string;
  report_count: number;
  reasons: string[];
  group_id: string | null;
  group_name: string | null;
  author_name: string | null;
};
const POST_REPORT: Row = {
  id: ID(1),
  reporter_id: ID(10),
  target_type: 'post',
  target_id: ID(20),
  target_text: 'Something unkind.',
  reason: 'Unkind words',
  created_at: '2026-11-30T09:00:00+00:00',
  report_count: 2,
  reasons: ['Unkind words', 'Mean to my friend'],
  group_id: ID(30),
  group_name: 'Thursday Night Study',
  author_name: 'Sid',
};
const USER_REPORT: Row = {
  id: ID(2),
  reporter_id: ID(11),
  target_type: 'user',
  target_id: ID(21),
  target_text: 'Sid',
  reason: 'Rude in every group',
  created_at: '2026-11-30T11:30:00+00:00',
  report_count: 1,
  reasons: ['Rude in every group'],
  group_id: null,
  group_name: null,
  author_name: null,
};

let fake: ReturnType<typeof createFakeSupabase>;
let moderator: boolean;
let open: Row[];

beforeEach(() => {
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  jest.spyOn(dates, 'deviceTimeZone').mockReturnValue('UTC');
  jest.spyOn(dates, 'now').mockReturnValue(new Date('2026-11-30T12:00:00Z'));
  fake = createFakeSupabase(fakeSession('mod@test.local'));
  moderator = true;
  open = [POST_REPORT, USER_REPORT];
  // Read lazily: tests flip `moderator` after this runs.
  fake.selectResults.profiles = () => ({
    data: [{ ...fake.profileRow, is_moderator: moderator }],
    error: null,
  });
  fake.rpc.mockImplementation(async (name: string, args?: Record<string, unknown>) => {
    if (name === 'list_open_reports') {
      return moderator
        ? { data: open, error: null }
        : { data: null, error: serverError('NOT_ALLOWED') };
    }
    if (name === 'resolve_report') {
      const found = open.find((r) => r.id === args?.p_report_id);
      if (!found) return { data: null, error: serverError('NOT_FOUND') };
      if (args?.p_action === 'dismiss' && String(args.p_note ?? '').trim() === '')
        return { data: null, error: serverError('REASON_REQUIRED') };
      open = open.filter((r) => r.id !== args?.p_report_id);
      return { data: found.report_count, error: null };
    }
    return (
      fake.rpcResults[name] ?? {
        data: null,
        error: { message: `no fake for rpc ${name}`, code: 'X' },
      }
    );
  });
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

afterEach(() => {
  jest.restoreAllMocks();
});

const resolveCalls = () =>
  fake.rpc.mock.calls.filter(([n]) => n === 'resolve_report').map(([, args]) => args);

async function openQueue() {
  await renderRouter(APP_ROUTES, { initialUrl: '/moderation' });
  return screen.findByTestId('moderation-list');
}

describe('the way in from Profile', () => {
  it('shows moderators a Moderation row with the open count, and opens the queue', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    const row = await screen.findByRole('link', { name: 'Moderation: 2 open reports' });
    const read = fake.selects.mock.calls.map(([c]) => c).find((c) => c.table === 'profiles');
    expect(read?.filters).toContainEqual(['eq', 'id', fakeSession().user.id]);
    await fireEvent.press(row);
    expect(await screen.findByTestId('moderation-list')).toBeOnTheScreen();
    expect(screen).toHavePathname('/moderation');
  });

  it('shows no Moderation row to anyone else, and never asks for reports', async () => {
    moderator = false;
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    await screen.findByTestId('profile-change-password');
    await waitFor(() =>
      expect(fake.selects.mock.calls.some(([c]) => c.table === 'profiles')).toBe(true),
    );
    expect(screen.queryByTestId('profile-moderation')).toBeNull();
    expect(fake.rpc.mock.calls.some(([n]) => n === 'list_open_reports')).toBe(false);
  });
});

describe('the moderation queue', () => {
  it('lists each reported thing oldest first: what, by whom, where, when, and every reason', async () => {
    await openQueue();
    expect(screen.getByTestId('moderation-count')).toHaveTextContent(
      '2 open reports, oldest first. Aim to answer each within 24 hours.',
    );
    const first = within(screen.getByTestId('moderation-report-0'));
    expect(first.getByText('Post')).toBeOnTheScreen();
    expect(first.getByText('Reported today, 9:00 am')).toBeOnTheScreen();
    expect(first.getByTestId('moderation-report-0-target')).toHaveTextContent('Something unkind.');
    expect(first.getByTestId('moderation-report-0-context')).toHaveTextContent(
      'By Sid in Thursday Night Study',
    );
    expect(first.getByTestId('moderation-report-0-count')).toHaveTextContent(
      'Reported by 2 people. Their reasons:',
    );
    expect(first.getByTestId('moderation-report-0-reason')).toHaveTextContent('“Unkind words”');
    expect(first.getByTestId('moderation-report-0-reason-1')).toHaveTextContent(
      '“Mean to my friend”',
    );
    expect(first.getByRole('button', { name: 'Remove post' })).toBeOnTheScreen();
    expect(
      first.getByRole('button', { name: 'Keep post: it stays up, and you give a reason' }),
    ).toBeOnTheScreen();
    const second = within(screen.getByTestId('moderation-report-1'));
    expect(second.getByText('Person')).toBeOnTheScreen();
    expect(second.getByText('Reported 30 min ago')).toBeOnTheScreen();
    expect(second.getByTestId('moderation-report-1-reason')).toHaveTextContent(
      'Rude in every group',
    );
    expect(second.queryByTestId('moderation-report-1-context')).toBeNull();
    // Only posts can be removed; a person gets No action instead of Keep post.
    expect(second.queryByRole('button', { name: 'Remove post' })).toBeNull();
    expect(
      second.getByRole('button', { name: 'No action: nothing changes, and you give a reason' }),
    ).toBeOnTheScreen();
  });

  it('removes a reported post from its panel, with an optional message, and the card leaves', async () => {
    await openQueue();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove post' }));
    const panel = within(await screen.findByTestId('moderation-report-0-decision'));
    expect(panel.getByText('Remove this post')).toBeOnTheScreen();
    expect(
      panel.getByText(/The 2 people who reported it will see it was removed\.$/),
    ).toBeOnTheScreen();
    // Cancel goes back to the buttons and decides nothing.
    await fireEvent.press(panel.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('moderation-report-0-decision')).toBeNull();
    expect(resolveCalls()).toEqual([]);

    await fireEvent.press(screen.getByRole('button', { name: 'Remove post' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Remove post' }));
    await waitFor(() =>
      expect(resolveCalls()).toEqual([{ p_report_id: ID(1), p_action: 'hide_post', p_note: '' }]),
    );
    await waitFor(() => expect(screen.queryByText('Something unkind.')).toBeNull());
    expect(screen.getByTestId('moderation-count')).toHaveTextContent(/^1 open report,/);
  });

  it('needs a reason to take no action, offers quick reasons, and sends the trimmed text', async () => {
    await openQueue();
    const card = within(screen.getByTestId('moderation-report-1'));
    await fireEvent.press(
      card.getByRole('button', { name: 'No action: nothing changes, and you give a reason' }),
    );
    const panel = within(await screen.findByTestId('moderation-report-1-decision'));
    expect(panel.getByRole('header', { name: 'Take no action' })).toBeOnTheScreen();
    // Confirming empty says what's missing and sends nothing.
    await fireEvent.press(panel.getByRole('button', { name: 'Take no action' }));
    expect(await panel.findByText('Write a reason, or tap one above.')).toBeOnTheScreen();
    expect(resolveCalls()).toEqual([]);
    // A quick reason fills the box; it can still be edited.
    await fireEvent.press(
      panel.getByRole('button', {
        name: 'Use the reason: It’s a difference of opinion, not abuse.',
      }),
    );
    const box = panel.getByLabelText('Reason for the people who reported it');
    expect(box.props.value).toBe('It’s a difference of opinion, not abuse.');
    await fireEvent.changeText(box, '  We looked and it’s a difference of opinion.  ');
    await fireEvent.press(panel.getByRole('button', { name: 'Take no action' }));
    await waitFor(() =>
      expect(resolveCalls()).toEqual([
        {
          p_report_id: ID(2),
          p_action: 'dismiss',
          p_note: 'We looked and it’s a difference of opinion.',
        },
      ]),
    );
    await waitFor(() => expect(screen.queryByTestId('moderation-report-1')).toBeNull());
  });

  it('marks a report dealt with, with a message', async () => {
    await openQueue();
    await fireEvent.press(
      within(screen.getByTestId('moderation-report-1')).getByRole('button', {
        name: 'Dealt with: you handled it another way',
      }),
    );
    const panel = within(await screen.findByTestId('moderation-report-1-decision'));
    await fireEvent.changeText(
      panel.getByLabelText('Message for the people who reported it (optional)'),
      'We spoke to them.',
    );
    await fireEvent.press(panel.getByRole('button', { name: 'Mark dealt with' }));
    await waitFor(() =>
      expect(resolveCalls()).toEqual([
        { p_report_id: ID(2), p_action: 'actioned', p_note: 'We spoke to them.' },
      ]),
    );
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Keep post: it stays up, and you give a reason' }),
    );
    await fireEvent.press(
      screen.getByRole('button', {
        name: 'Use the reason: It doesn’t break the community guidelines.',
      }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Keep post' }));
    await waitFor(() =>
      expect(resolveCalls()[1]).toEqual({
        p_report_id: ID(1),
        p_action: 'dismiss',
        p_note: 'It doesn’t break the community guidelines.',
      }),
    );
    expect(await screen.findByTestId('moderation-empty')).toHaveTextContent(
      'You’re all caught up. New reports are emailed to you.',
    );
  });

  it('says when another moderator got there first', async () => {
    await openQueue();
    open = [];
    await fireEvent.press(
      within(screen.getByTestId('moderation-report-1')).getByRole('button', {
        name: 'Dealt with: you handled it another way',
      }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Mark dealt with' }));
    expect(
      await screen.findByText('Someone already handled this report. Pull down to refresh.'),
    ).toBeOnTheScreen();
  });

  it('shows the removed-content note when the target has gone', async () => {
    open = [{ ...POST_REPORT, target_text: null }];
    await openQueue();
    expect(screen.getByTestId('moderation-report-0-target')).toHaveTextContent(
      'This has already been removed.',
    );
  });

  it('tells anyone else it is for moderators, without asking for reports', async () => {
    moderator = false;
    await renderRouter(APP_ROUTES, { initialUrl: '/moderation' });
    expect(await screen.findByText('Only moderators can see reports.')).toBeOnTheScreen();
    expect(fake.rpc.mock.calls.some(([n]) => n === 'list_open_reports')).toBe(false);
  });

  it('says when the reports can’t load offline, and tries again', async () => {
    const answer = fake.rpc.getMockImplementation();
    fake.rpc.mockImplementation(async (name: string, args?: Record<string, unknown>) =>
      name === 'list_open_reports'
        ? { data: null, error: OFFLINE }
        : (answer?.(name, args) ?? { data: null, error: null }),
    );
    await renderRouter(APP_ROUTES, { initialUrl: '/moderation' });
    expect(
      await screen.findByText('You’re offline. Connect to the internet to see reports.'),
    ).toBeOnTheScreen();
    if (answer) fake.rpc.mockImplementation(answer);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('moderation-list')).toBeOnTheScreen();
  });
});

describe('reported group pictures (6.1c)', () => {
  const GROUP_ID = ID(30);
  const PATH = `${GROUP_ID}/00000000-0000-4000-8000-0000000000aa.jpg`;
  const GROUP_REPORT: Row = {
    id: ID(3),
    reporter_id: ID(12),
    target_type: 'group',
    target_id: GROUP_ID,
    target_text: 'Morning Psalms',
    reason: 'Unsuitable picture',
    created_at: '2026-11-30T11:45:00+00:00',
    report_count: 1,
    reasons: ['Unsuitable picture'],
    group_id: ID(30),
    group_name: 'Morning Psalms',
    author_name: null,
  };
  let imagePath: string | null;

  beforeEach(() => {
    open = [GROUP_REPORT];
    imagePath = PATH;
    fake.selectResults.groups = () => ({
      data: [
        {
          id: GROUP_ID,
          name: 'Morning Psalms',
          description: '',
          has_password: false,
          member_count: 3,
          image_path: imagePath,
        },
      ],
      error: null,
    });
  });

  it('shows the group’s picture with the report, and removes it after confirming', async () => {
    await openQueue();
    const card = within(screen.getByTestId('moderation-report-0'));
    const picture = await screen.findByTestId('moderation-report-0-picture-image', {
      includeHiddenElements: true,
    });
    expect(picture.props.source).toEqual([
      { uri: `https://storage.test/object/public/group-images/${PATH}` },
    ]);

    await fireEvent.press(
      card.getByRole('button', { name: 'Remove the picture of Morning Psalms' }),
    );
    const panel = within(await screen.findByTestId('moderation-report-0-decision'));
    expect(panel.getByText('Remove the group’s picture')).toBeOnTheScreen();
    await fireEvent.press(panel.getByRole('button', { name: 'Cancel' }));
    expect(resolveCalls()).toEqual([]);
    await fireEvent.press(
      card.getByRole('button', { name: 'Remove the picture of Morning Psalms' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Remove picture' }));

    await waitFor(() =>
      expect(resolveCalls()).toEqual([
        { p_report_id: ID(3), p_action: 'remove_group_image', p_note: '' },
      ]),
    );
    await waitFor(() => expect(fake.removes).toHaveBeenCalledWith('group-images', [PATH]));
    expect(await screen.findByTestId('moderation-empty')).toBeOnTheScreen();
  });

  it('offers no Remove picture for a group without one, or for other reports', async () => {
    imagePath = null;
    open = [GROUP_REPORT, USER_REPORT];
    await openQueue();
    await screen.findByTestId('moderation-report-1');
    await act(async () => undefined);
    expect(
      screen.queryByRole('button', { name: 'Remove the picture of Morning Psalms' }),
    ).toBeNull();
    expect(
      screen.queryByTestId('moderation-report-0-picture-image', { includeHiddenElements: true }),
    ).toBeNull();
    // A person's report never asks for a group.
    const groupReads = fake.selects.mock.calls.filter(([c]) => c.table === 'groups');
    expect(groupReads.every(([c]) => c.filters.some((f) => f[2] === GROUP_ID))).toBe(true);
  });
});

describe('moderation pieces', () => {
  it('reads list_open_reports rows and refuses unknown kinds', () => {
    expect(toOpenReports([POST_REPORT])).toEqual([
      {
        id: ID(1),
        kind: 'post',
        targetId: ID(20),
        targetText: 'Something unkind.',
        reason: 'Unkind words',
        createdAt: '2026-11-30T09:00:00+00:00',
        reportCount: 2,
        reasons: ['Unkind words', 'Mean to my friend'],
        groupName: 'Thursday Night Study',
        authorName: 'Sid',
      },
    ]);
    expect(() => toOpenReports([{ ...POST_REPORT, target_type: 'comment' }])).toThrow();
  });

  it('counts and explains', () => {
    expect(openReportsLabel(1)).toBe('1 open report');
    expect(openReportsLabel(3)).toBe('3 open reports');
    expect(moderationErrorMessage(serverError('NOT_ALLOWED'))).toBe('Only moderators can do this.');
    expect(moderationErrorMessage(serverError('REASON_REQUIRED'))).toBe(
      'Write a reason for the people who reported it.',
    );
    expect(moderationErrorMessage(OFFLINE)).toMatch(/offline/);
  });
});
