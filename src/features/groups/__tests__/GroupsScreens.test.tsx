import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { Dimensions, StyleSheet } from 'react-native';

import { useTabBarUnreadStore } from '@/features/groups/lib/tabBarUnread';
import { palette } from '@/theme/tokens';

import * as dates from '@/lib/dates';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession, type SelectCall } from '@/test/fakeSupabase';

// Task 4.2: the Groups tab, a group's screen, the password sheet, New group and Report. Env and
// the Supabase client are the boundaries; the screens, query hooks, form rules and the server's
// answers (SPEC §6) run as written.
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
/**
 * A group password field the phone's password manager leaves alone: a plain field with no
 * suggestions, since Android autofills masked password inputs whatever they ask for.
 */
const NOT_AUTOFILLED = {
  secureTextEntry: false,
  autoComplete: 'off',
  importantForAutofill: 'no',
  textContentType: 'none',
  autoCorrect: false,
};
const OPEN = {
  id: ID(1),
  name: 'Morning Psalms',
  description: 'We read the day’s study before work.',
  has_password: false,
  member_count: 2,
};
const LOCKED = {
  id: ID(2),
  name: 'Romans Reading Circle',
  description: 'Ask Bob for the password.',
  has_password: true,
  member_count: 1,
};
const MINE = {
  id: ID(3),
  name: 'Family Study',
  description: '',
  has_password: false,
  member_count: 1,
};
const OFFLINE = { message: 'TypeError: Network request failed', code: '', details: '', hint: '' };
const serverError = (message: string) => ({ message, code: 'P0001', details: '', hint: '' });

let fake: ReturnType<typeof createFakeSupabase>;
/** The caller's memberships, as group_members rows with the group embedded. */
type GroupRowFixture = typeof OPEN & { image_path?: string | null; everyone?: boolean };
let memberships: { role: 'owner' | 'member'; joined_at: string; group: GroupRowFixture }[];
let groups: GroupRowFixture[];

const singleGroup = (call: SelectCall) => {
  const id = call.filters.find(([method, column]) => method === 'eq' && column === 'id')?.[2];
  return { data: groups.filter((g) => g.id === id), error: null };
};
/** Like PostgREST with the caller's membership embedded: `me=is.null` keeps the groups they aren't in. */
const listGroups = (call: SelectCall) => {
  const notMine = call.filters.some(([m, c, v]) => m === 'is' && c === 'me' && v === null);
  const mine = new Set(memberships.map((m) => m.group.id));
  return { data: notMine ? groups.filter((g) => !mine.has(g.id)) : groups, error: null };
};
const groupSelects = () =>
  fake.selects.mock.calls.map(([call]) => call).filter((call) => call.table === 'groups');

beforeEach(() => {
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  jest.spyOn(dates, 'deviceTimeZone').mockReturnValue('UTC');
  jest.spyOn(dates, 'now').mockReturnValue(new Date('2026-11-30T12:00:00Z'));
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  memberships = [{ role: 'owner', joined_at: '2026-11-20T08:00:00+00:00', group: MINE }];
  groups = [OPEN, LOCKED, MINE];
  fake.selectResults.group_members = () => ({ data: memberships, error: null });
  fake.selectResults.groups = (call) => (call.single ? singleGroup(call) : listGroups(call));
  // A member's group home (task 4.3); its own tests are in GroupDiscussion.test.tsx.
  fake.selectResults.group_posts = { data: [], error: null };
  fake.rpcResults.group_members = { data: [], error: null };
  fake.rpcResults.group_today = {
    data: [
      { study_id: null, title: null, member_count: 1, completed_count: 0, completed_user_ids: [] },
    ],
    error: null,
  };
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function openGroups() {
  await renderRouter(APP_ROUTES, { initialUrl: '/groups' });
  return screen.findByTestId('groups-screen');
}

async function openDiscover() {
  const tab = await openGroups();
  await fireEvent.press(within(tab).getByRole('tab', { name: 'Discover' }));
  await within(tab).findByTestId('groups-discover-list');
  return tab;
}

describe('the Groups tab', () => {
  it('opens on My groups, listing the person’s groups from their own memberships', async () => {
    const tab = within(await openGroups());
    expect(tab.getByRole('tab', { name: 'My groups' })).toBeSelected();
    expect(tab.getByRole('tab', { name: 'Discover' })).not.toBeSelected();
    expect(await tab.findByTestId('groups-mine-0')).toHaveAccessibleName(
      'Family Study. 1 member. You started this group',
    );
    const call = fake.selects.mock.calls.map(([c]) => c).find((c) => c.table === 'group_members');
    expect(call?.filters).toContainEqual(['eq', 'user_id', fakeSession().user.id]);
    expect(call?.columns).toContain('group:groups!inner(');
  });

  it('puts the header’s buttons under the title at large text sizes (6.3)', async () => {
    // Jest's window has Android's largest text size (font scale 2).
    expect(Dimensions.get('window').fontScale).toBeGreaterThanOrEqual(1.3);
    await openGroups();
    expect(StyleSheet.flatten(screen.getByTestId('groups-header').props.style)).toMatchObject({
      flexDirection: 'column',
    });
    expect(StyleSheet.flatten(screen.getByTestId('groups-actions').props.style)).toMatchObject({
      flexDirection: 'row',
    });
  });

  it('says what groups are for under the title (the human, 2026-12-18)', async () => {
    await openGroups();
    expect(screen.getByText('Read the daily Bible study together.')).toBeOnTheScreen();
  });

  it('keeps the title and buttons side by side at normal text size (6.3)', async () => {
    const initial = Dimensions.get('window');
    const normal = { ...initial, fontScale: 1 };
    Dimensions.set({ window: normal, screen: normal });
    try {
      await openGroups();
      expect(StyleSheet.flatten(screen.getByTestId('groups-header').props.style)).toMatchObject({
        flexDirection: 'row',
      });
      expect(StyleSheet.flatten(screen.getByTestId('groups-title').props.style)).toMatchObject({
        flex: 1,
      });
    } finally {
      Dimensions.set({ window: initial, screen: initial });
    }
  });

  // Redesign (2026-12-03): picture-led tiles in a grid, two across on a phone, three when wide.
  it('lays the groups out as tiles side by side, sized to the screen', async () => {
    memberships = [
      { role: 'member', joined_at: '2026-11-21T08:00:00+00:00', group: OPEN },
      { role: 'owner', joined_at: '2026-11-20T08:00:00+00:00', group: MINE },
    ];
    const tab = within(await openGroups());
    const first = await tab.findByTestId('groups-mine-0');
    const second = tab.getByTestId('groups-mine-1');
    // Both tiles share one row of the grid.
    const row = first.parent?.parent;
    expect(row).toBe(second.parent?.parent);
    expect(StyleSheet.flatten(row?.props.style)).toMatchObject({ gap: 12 });
    const { width } = Dimensions.get('window');
    const columns = width >= 720 ? 3 : 2;
    expect(StyleSheet.flatten(first.parent?.props.style).width).toBe(
      Math.floor((width - 24 * 2 - 12 * (columns - 1)) / columns),
    );
  });

  it('doesn’t say “Joined” in My groups, where every group is joined', async () => {
    memberships = [{ role: 'member', joined_at: '2026-11-20T08:00:00+00:00', group: OPEN }];
    const tab = within(await openGroups());
    expect(await tab.findByTestId('groups-mine-0')).toHaveAccessibleName(
      'Morning Psalms. 2 members',
    );
    expect(tab.queryByTestId('groups-mine-0-joined')).toBeNull();
  });

  // The human's request (2026-12-04): Discover is for groups to join, not ones the person is in.
  it('Discover leaves out the groups the person is in, asking the server for the others', async () => {
    memberships = [
      { role: 'member', joined_at: '2026-11-21T08:00:00+00:00', group: OPEN },
      { role: 'owner', joined_at: '2026-11-20T08:00:00+00:00', group: MINE },
    ];
    const tab = within(await openDiscover());
    expect(await tab.findByTestId('groups-discover-0')).toHaveAccessibleName(
      'Romans Reading Circle. Asks for a password. 1 member',
    );
    expect(tab.queryByTestId('groups-discover-1')).toBeNull();
    expect(tab.queryByText('Morning Psalms')).toBeNull();
    expect(tab.queryByText('Family Study')).toBeNull();
    const [list] = groupSelects();
    expect(list.columns).toContain('me:group_members!left(user_id)');
    expect(list.filters).toContainEqual(['eq', 'me.user_id', fakeSession().user.id]);
    expect(list.filters).toContainEqual(['is', 'me', null]);
  });

  it('drops a group joined since Discover loaded, before the server answers again', async () => {
    // The server's answer predates the join; My groups already has it.
    fake.selectResults.groups = (call) =>
      call.single ? singleGroup(call) : { data: groups, error: null };
    const tab = within(await openDiscover());
    await tab.findByTestId('groups-discover-0');
    expect(tab.queryByText('Family Study')).toBeNull();
    expect(tab.getByText('Morning Psalms')).toBeOnTheScreen();
    expect(tab.getByText('Romans Reading Circle')).toBeOnTheScreen();
  });

  it('says there’s nothing new to join when the person is in every group', async () => {
    groups = [MINE];
    const tab = within(await openDiscover());
    const empty = await tab.findByTestId('groups-discover-empty');
    expect(within(empty).getByText('No new groups to join')).toBeOnTheScreen();
    expect(
      within(empty).getByText(
        'You’re in every group so far. Start a new one and invite people to read with you.',
      ),
    ).toBeOnTheScreen();
  });

  it('invites someone with no groups to find one or start one', async () => {
    memberships = [];
    const tab = within(await openGroups());
    expect(await tab.findByTestId('groups-mine-empty')).toBeOnTheScreen();
    expect(tab.getByRole('button', { name: 'Start a group' })).toBeOnTheScreen();
    await fireEvent.press(tab.getByRole('button', { name: 'Find a group' }));
    expect(tab.getByRole('tab', { name: 'Discover' })).toBeSelected();
    expect(await tab.findByTestId('groups-discover-list')).toBeOnTheScreen();
  });

  it('says when it can’t load the groups offline, and tries again', async () => {
    fake.selectResults.group_members = { data: null, error: OFFLINE };
    const tab = within(await openGroups());
    expect(
      await tab.findByText('You’re offline. Connect to the internet to see your groups.'),
    ).toBeOnTheScreen();
    fake.selectResults.group_members = () => ({ data: memberships, error: null });
    await fireEvent.press(tab.getByRole('button', { name: 'Try again' }));
    expect(await tab.findByTestId('groups-mine-0')).toBeOnTheScreen();
  });

  it('Discover lists the other groups, largest first, with a lock on those that ask', async () => {
    const tab = within(await openDiscover());
    expect(await tab.findByTestId('groups-discover-0')).toHaveAccessibleName(
      'Morning Psalms. 2 members',
    );
    expect(tab.getByTestId('groups-discover-1')).toHaveAccessibleName(
      'Romans Reading Circle. Asks for a password. 1 member',
    );
    expect(
      tab.getByTestId('groups-discover-1-locked', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(
      tab.queryByTestId('groups-discover-0-locked', { includeHiddenElements: true }),
    ).toBeNull();
    // Family Study is the person's own, so it's in My groups, not here.
    expect(tab.queryByTestId('groups-discover-2')).toBeNull();
    const [list] = groupSelects();
    expect(list.filters).toEqual([
      ['eq', 'me.user_id', fakeSession().user.id],
      ['is', 'me', null],
      ['order', 'member_count', { ascending: false }],
      ['order', 'name'],
      ['order', 'id'],
      ['range', 0, 29],
    ]);
  });

  it('searches name and description on the server once typing pauses', async () => {
    const tab = within(await openDiscover());
    await tab.findByTestId('groups-discover-0');
    fake.selectResults.groups = (call) => ({
      data: call.filters.some(([m]) => m === 'or') ? [OPEN] : groups,
      error: null,
    });
    await fireEvent.changeText(tab.getByLabelText('Search groups'), '  Morning ');
    await waitFor(() =>
      expect(groupSelects().some((c) => c.filters.some(([m]) => m === 'or'))).toBe(true),
    );
    const search = groupSelects().find((c) => c.filters.some(([m]) => m === 'or'));
    expect(search?.filters[2]).toEqual([
      'or',
      'name.ilike."*Morning*",description.ilike."*Morning*"',
    ]);
    await waitFor(() => expect(tab.queryByTestId('groups-discover-1')).toBeNull());
    expect(await tab.findByTestId('groups-discover-0')).toHaveAccessibleName(
      'Morning Psalms. 2 members',
    );
  });

  it('says plainly when nothing matches, and offers to start a group', async () => {
    const tab = within(await openDiscover());
    await tab.findByTestId('groups-discover-0');
    fake.selectResults.groups = { data: [], error: null };
    await fireEvent.changeText(tab.getByLabelText('Search groups'), 'Ephesians');
    expect(await tab.findByText('No groups match “Ephesians”')).toBeOnTheScreen();
    await fireEvent.press(tab.getByRole('button', { name: 'Start a group' }));
    expect(await screen.findByTestId('create-group-screen')).toBeOnTheScreen();
  });

  it('clears the search with one tap, showing every group again', async () => {
    const tab = within(await openDiscover());
    await tab.findByTestId('groups-discover-0');
    // Nothing to clear until something is typed.
    expect(tab.queryByRole('button', { name: 'Clear search' })).toBeNull();
    const all = fake.selectResults.groups;
    fake.selectResults.groups = { data: [], error: null };
    await fireEvent.changeText(tab.getByLabelText('Search groups'), 'Ephesians');
    expect(await tab.findByText('No groups match “Ephesians”')).toBeOnTheScreen();
    fake.selectResults.groups = all;
    await fireEvent.press(tab.getByRole('button', { name: 'Clear search' }));
    expect(tab.getByLabelText('Search groups')).toHaveDisplayValue('');
    expect(await tab.findByTestId('groups-discover-0')).toBeOnTheScreen();
  });

  it('Discover invites the first group when there are none', async () => {
    groups = [];
    memberships = [];
    const tab = within(await openDiscover());
    const empty = await tab.findByTestId('groups-discover-empty');
    expect(within(empty).getByText('No groups yet')).toBeOnTheScreen();
  });

  it('points to My groups when a search finds nothing new', async () => {
    const tab = within(await openDiscover());
    await tab.findByTestId('groups-discover-0');
    await fireEvent.changeText(tab.getByLabelText('Search groups'), 'Family');
    fake.selectResults.groups = { data: [], error: null };
    expect(await tab.findByText('No groups match “Family”')).toBeOnTheScreen();
    expect(
      tab.getByText(
        'Groups you’re in are under My groups. Or check the spelling, try a shorter word, or start a group with that name.',
      ),
    ).toBeOnTheScreen();
  });
});

describe('a group’s screen', () => {
  it('shows a group the person isn’t in, with Join and Report', async () => {
    const tab = within(await openDiscover());
    await fireEvent.press(await tab.findByTestId('groups-discover-0'));
    expect(await screen.findByTestId('group-screen')).toBeOnTheScreen();
    expect(screen).toHavePathname(`/groups/${ID(1)}`);
    expect(await screen.findByRole('header', { name: 'Morning Psalms' })).toBeOnTheScreen();
    expect(screen.getByText('2 members')).toBeOnTheScreen();
    expect(screen.getByText('Open to everyone')).toBeOnTheScreen();
    expect(screen.getByText('We read the day’s study before work.')).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: 'Join group' })).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: 'Report Morning Psalms' })).toBeOnTheScreen();
    expect(screen.queryByTestId('group-member')).toBeNull();
  });

  it('says what being in a group means before someone joins (UI refresh)', async () => {
    memberships = [];
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${ID(1)}` });
    await screen.findByRole('button', { name: 'Join group' });
    expect(screen.getByRole('header', { name: 'In a group you can' })).toBeOnTheScreen();
    expect(
      screen.getByText('Read each day’s study together and see how many have read it.'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('Talk it through: messages, questions and prayer requests.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Leave any time from Group info.')).toBeOnTheScreen();
  });

  it('joins an open group in one tap and then shows the person as a member', async () => {
    fake.rpcResults.join_group = { data: 'JOINED', error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${ID(1)}` });
    const join = await screen.findByRole('button', { name: 'Join group' });
    memberships = [
      ...memberships,
      { role: 'member', joined_at: '2026-11-30T12:00:00+00:00', group: OPEN },
    ];
    await fireEvent.press(join);
    expect(fake.rpc).toHaveBeenCalledWith('join_group', {
      p_group_id: ID(1),
      p_password: undefined,
    });
    expect(await screen.findByTestId('group-member')).toHaveTextContent(/You’re in this group/);
    expect(screen.queryByRole('button', { name: 'Join group' })).toBeNull();
    // A member sees the group home (task 4.3); Report group is in Group info there.
    expect(screen.getByTestId('group-home')).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: /^Group info for Morning Psalms/ })).toBeOnTheScreen();
  });

  it('treats “already a member” as joined', async () => {
    fake.rpcResults.join_group = { data: null, error: serverError('ALREADY_MEMBER') };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${ID(1)}` });
    const join = await screen.findByRole('button', { name: 'Join group' });
    memberships = [
      ...memberships,
      { role: 'member', joined_at: '2026-11-30T12:00:00+00:00', group: OPEN },
    ];
    await fireEvent.press(join);
    expect(await screen.findByTestId('group-member')).toBeOnTheScreen();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says when a group filled up before the person joined', async () => {
    fake.rpcResults.join_group = { data: null, error: serverError('GROUP_FULL') };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${ID(1)}` });
    await fireEvent.press(await screen.findByRole('button', { name: 'Join group' }));
    expect(
      await screen.findByText('This group is full. Groups hold up to 200 members.'),
    ).toBeOnTheScreen();
  });

  it('offers no Join on a full group', async () => {
    groups = [{ ...OPEN, member_count: 200 }];
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${ID(1)}` });
    expect(await screen.findByTestId('group-full')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Join group' })).toBeNull();
  });

  it('shows the owner their group without Join or Report', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${ID(3)}` });
    expect(await screen.findByTestId('group-member')).toHaveTextContent(/You started this group/);
    expect(screen.queryByRole('link', { name: /Report/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Join/ })).toBeNull();
  });

  it('says when a group no longer exists', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${ID(9)}` });
    expect(await screen.findByRole('header', { name: 'Group not found' })).toBeOnTheScreen();
  });

  it('says a link that isn’t a group id isn’t a group, without asking the server', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/groups/not-a-group' });
    expect(await screen.findByRole('header', { name: 'Group not found' })).toBeOnTheScreen();
    expect(groupSelects().filter((c) => c.single)).toEqual([]);
  });

  it('says when the group can’t load offline', async () => {
    fake.selectResults.groups = { data: null, error: OFFLINE };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${ID(1)}` });
    expect(
      await screen.findByText('You’re offline. Connect to the internet to see this group.'),
    ).toBeOnTheScreen();
  });
});

describe('the password sheet (locked groups)', () => {
  async function openSheet() {
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${ID(2)}` });
    expect(await screen.findByText('Asks for a password to join')).toBeOnTheScreen();
    expect(screen.getByTestId('group-locked', { includeHiddenElements: true })).toBeOnTheScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Join with password' }));
    expect(await screen.findByTestId('join-sheet')).toBeOnTheScreen();
    expect(screen).toHavePathname(`/groups/join/${ID(2)}`);
    expect(
      await screen.findByRole('header', { name: 'Join Romans Reading Circle' }),
    ).toBeOnTheScreen();
  }

  it('asks for the password before sending anything', async () => {
    await openSheet();
    await fireEvent.press(screen.getByRole('button', { name: 'Join group' }));
    expect(await screen.findByText('Enter the group’s password.')).toBeOnTheScreen();
    expect(fake.rpc).not.toHaveBeenCalledWith('join_group', expect.anything());
  });

  it('keeps the phone’s password manager out of the password field', async () => {
    await openSheet();
    expect(screen.getByLabelText('Group password').props).toMatchObject(NOT_AUTOFILLED);
  });

  it('says a wrong password plainly, then joins with the right one and closes', async () => {
    await openSheet();
    fake.rpc.mockResolvedValueOnce({ data: 'WRONG_PASSWORD', error: null });
    await fireEvent.changeText(screen.getByLabelText('Group password'), 'guess1');
    await fireEvent.press(screen.getByRole('button', { name: 'Join group' }));
    expect(
      await screen.findByText(
        'That password isn’t right. Check it with the person who started the group.',
      ),
    ).toBeOnTheScreen();
    expect(fake.rpc).toHaveBeenLastCalledWith('join_group', {
      p_group_id: ID(2),
      p_password: 'guess1',
    });

    fake.rpcResults.join_group = { data: 'JOINED', error: null };
    memberships = [
      ...memberships,
      { role: 'member', joined_at: '2026-11-30T12:00:00+00:00', group: LOCKED },
    ];
    await fireEvent.changeText(screen.getByLabelText('Group password'), 'grow365-test');
    await fireEvent.press(screen.getByRole('button', { name: 'Join group' }));
    expect(await screen.findByTestId('group-member')).toBeOnTheScreen();
    expect(screen.queryByTestId('join-sheet')).toBeNull();
    expect(screen).toHavePathname(`/groups/${ID(2)}`);
  });

  it('says when too many wrong passwords have blocked joining for 15 minutes', async () => {
    await openSheet();
    fake.rpcResults.join_group = { data: 'RATE_LIMITED', error: null };
    await fireEvent.changeText(screen.getByLabelText('Group password'), 'grow365-test');
    await fireEvent.press(screen.getByRole('button', { name: 'Join group' }));
    expect(
      await screen.findByText('Too many wrong passwords. Wait 15 minutes, then try again.'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('join-sheet')).toBeOnTheScreen();
  });

  it('Cancel closes the sheet without joining', async () => {
    await openSheet();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByTestId('join-sheet')).toBeNull());
    expect(screen).toHavePathname(`/groups/${ID(2)}`);
    expect(fake.rpc).not.toHaveBeenCalledWith('join_group', expect.anything());
  });
});

describe('New group', () => {
  async function openForm() {
    const tab = within(await openGroups());
    await fireEvent.press(tab.getByRole('button', { name: 'New group' }));
    expect(await screen.findByTestId('create-group-screen')).toBeOnTheScreen();
    expect(screen).toHavePathname('/groups/new');
  }

  it('checks the name before sending, and shows no password fields until asked', async () => {
    await openForm();
    expect(screen.queryByLabelText('Group password')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Group name'), 'ab');
    await fireEvent.press(screen.getByRole('button', { name: 'Create group' }));
    expect(await screen.findByText('Use at least 3 characters.')).toBeOnTheScreen();
    expect(fake.rpc).not.toHaveBeenCalledWith('create_group', expect.anything());
  });

  it('previews the group on the hero as it’s named, and whether it asks for a password', async () => {
    await openForm();
    const preview = within(
      screen.getByTestId('create-group-preview', { includeHiddenElements: true }),
    );
    const hidden = { includeHiddenElements: true };
    expect(preview.getByText('Your group’s name', hidden)).toBeOnTheScreen();
    expect(preview.getByText('G', hidden)).toBeOnTheScreen();
    expect(preview.getByText('Open to everyone', hidden)).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText('Group name'), '  evening readers ');
    expect(preview.getByText('evening readers', hidden)).toBeOnTheScreen();
    expect(preview.getByText('E', hidden)).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Ask for a password to join' }));
    expect(preview.getByText('Asks for a password to join', hidden)).toBeOnTheScreen();
    // A duplicate of the fields, so screen readers skip it.
    expect(screen.queryByText('Asks for a password to join')).toBeNull();
  });

  it('counts the description against its 500 characters', async () => {
    await openForm();
    await fireEvent.changeText(screen.getByLabelText('Description (optional)'), 'x'.repeat(501));
    expect(screen.getByLabelText('501 of 500 characters')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Group name'), 'Morning Psalms');
    await fireEvent.press(screen.getByRole('button', { name: 'Create group' }));
    expect(await screen.findByText('Use 500 characters or fewer.')).toBeOnTheScreen();
    expect(fake.rpc).not.toHaveBeenCalledWith('create_group', expect.anything());
  });

  it('names words and links that aren’t allowed, under their box, and keeps Create off (6.1ac)', async () => {
    fake.rpcResults.content_rules = { data: [{ term: 'fuck', match: 'anywhere' }], error: null };
    fake.rpcResults.check_links = {
      data: [{ host: 'stake.com', reason: 'gambling' }],
      error: null,
    };
    await openForm();
    await fireEvent.changeText(screen.getByLabelText('Group name'), 'F.U.C.K Club');
    expect(await screen.findByTestId('create-group-name-warning')).toHaveTextContent(
      'Please change “f***”. Words like this aren’t allowed in Grow365.',
    );
    await fireEvent.changeText(screen.getByLabelText('Group name'), 'Romans Circle');
    await fireEvent.changeText(
      screen.getByLabelText('Description (optional)'),
      'Odds at stake.com',
    );
    expect(
      await screen.findByTestId('create-group-description-warning', {}, { timeout: 3000 }),
    ).toHaveTextContent('Links to stake.com aren’t allowed in Grow365. Please remove it.');
    expect(screen.queryByTestId('create-group-name-warning')).toBeNull();
    expect(screen.getByRole('button', { name: 'Create group' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Create group' }));
    expect(fake.rpc).not.toHaveBeenCalledWith('create_group', expect.anything());
  });

  it('explains a group the server refuses for its words (6.1ac)', async () => {
    fake.rpcResults.create_group = {
      data: null,
      error: { message: 'BLOCKED_CONTENT', code: 'P0001' },
    };
    await openForm();
    await fireEvent.changeText(screen.getByLabelText('Group name'), 'Romans Circle');
    await fireEvent.press(screen.getByRole('button', { name: 'Create group' }));
    expect(
      await screen.findByText(
        'The name or description includes words this community doesn’t allow. Change them and try again.',
      ),
    ).toBeOnTheScreen();
  });

  it('needs the password typed twice the same', async () => {
    await openForm();
    await fireEvent.changeText(screen.getByLabelText('Group name'), 'Romans Circle');
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Ask for a password to join' }));
    await fireEvent.changeText(screen.getByLabelText('Group password'), 'grow365-test');
    await fireEvent.changeText(screen.getByLabelText('Confirm group password'), 'grow365-tset');
    await fireEvent.press(screen.getByRole('button', { name: 'Create group' }));
    expect(await screen.findByText('The passwords don’t match.')).toBeOnTheScreen();
    expect(fake.rpc).not.toHaveBeenCalledWith('create_group', expect.anything());
  });

  it('creates an open group with trimmed text and opens it', async () => {
    const NEW = { ...MINE, id: ID(4), name: 'Morning Psalms 2' };
    fake.rpcResults.create_group = { data: ID(4), error: null };
    await openForm();
    groups = [...groups, NEW];
    memberships = [
      ...memberships,
      { role: 'owner', joined_at: '2026-11-30T12:00:00+00:00', group: NEW },
    ];
    await fireEvent.changeText(screen.getByLabelText('Group name'), '  Morning Psalms 2 ');
    await fireEvent.changeText(screen.getByLabelText('Description (optional)'), ' Before work. ');
    await fireEvent.press(screen.getByRole('button', { name: 'Create group' }));
    await waitFor(() => expect(screen).toHavePathname(`/groups/${ID(4)}`));
    expect(fake.rpc).toHaveBeenCalledWith('create_group', {
      p_name: 'Morning Psalms 2',
      p_description: 'Before work.',
      p_password: undefined,
    });
    expect(await screen.findByTestId('group-member')).toHaveTextContent(/You started this group/);
  });

  it('keeps the phone’s password manager out of the group password fields', async () => {
    await openForm();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Ask for a password to join' }));
    // A shared group password isn't an account password: no saved-password offers (Android
    // autofill, seen on the Pixel 2026-12-01) and no strong-password suggestion (iOS). No Show
    // button either: there is nothing to hide.
    expect(screen.queryByRole('button', { name: 'Show password' })).toBeNull();
    for (const label of ['Group password', 'Confirm group password']) {
      expect(screen.getByLabelText(label).props).toMatchObject(NOT_AUTOFILLED);
    }
  });

  it('sends the password when one is asked for, and forgets it if unticked', async () => {
    fake.rpcResults.create_group = { data: ID(4), error: null };
    groups = [...groups, { ...LOCKED, id: ID(4) }];
    await openForm();
    await fireEvent.changeText(screen.getByLabelText('Group name'), 'Romans Circle');
    const ask = screen.getByRole('checkbox', { name: 'Ask for a password to join' });
    await fireEvent.press(ask);
    await fireEvent.changeText(screen.getByLabelText('Group password'), 'grow365-test');
    await fireEvent.press(ask);
    expect(screen.queryByLabelText('Group password')).toBeNull();
    await fireEvent.press(ask);
    expect(screen.getByLabelText('Group password')).toHaveDisplayValue('');
    await fireEvent.changeText(screen.getByLabelText('Group password'), 'grow365-test');
    await fireEvent.changeText(screen.getByLabelText('Confirm group password'), 'grow365-test');
    await fireEvent.press(screen.getByRole('button', { name: 'Create group' }));
    await waitFor(() =>
      expect(fake.rpc).toHaveBeenCalledWith('create_group', {
        p_name: 'Romans Circle',
        p_description: '',
        p_password: 'grow365-test',
      }),
    );
  });

  it('says the limit when the server refuses a new group', async () => {
    fake.rpcResults.create_group = { data: null, error: serverError('GROUP_LIMIT') };
    await openForm();
    await fireEvent.changeText(screen.getByLabelText('Group name'), 'One more');
    await fireEvent.press(screen.getByRole('button', { name: 'Create group' }));
    expect(
      await screen.findByText(
        'You already own 5 groups, the most one person can own. To start another, delete one or make another member its owner.',
      ),
    ).toBeOnTheScreen();
    expect(screen).toHavePathname('/groups/new');
  });

  it('asks for their groups again on that refusal, so New group turns to the limit', async () => {
    fake.rpcResults.create_group = { data: null, error: serverError('GROUP_LIMIT') };
    await openForm();
    const asked = fake.selects.mock.calls.filter(([c]) => c.table === 'group_members').length;
    // Started on another phone since the list loaded: the server knows, the app finds out now.
    memberships = [
      ...memberships,
      ...[10, 11, 12, 13].map((n) => ({
        role: 'owner' as const,
        joined_at: '2026-11-21T08:00:00+00:00',
        group: { ...MINE, id: ID(n), name: `Group ${n}` },
      })),
    ];
    await fireEvent.changeText(screen.getByLabelText('Group name'), 'One more');
    await fireEvent.press(screen.getByRole('button', { name: 'Create group' }));
    expect(await screen.findByTestId('create-group-full')).toBeOnTheScreen();
    expect(screen.getByText('You own 5 groups')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Group name')).toBeNull();
    expect(
      fake.selects.mock.calls.filter(([c]) => c.table === 'group_members').length,
    ).toBeGreaterThan(asked);
  });

  describe('how many groups they can start (6.1z)', () => {
    const owned = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        role: 'owner' as const,
        joined_at: '2026-11-20T08:00:00+00:00',
        group: i === 0 ? MINE : { ...MINE, id: ID(20 + i), name: `Study ${i + 1}` },
      }));

    it('shows how many they own of 5 and how many they can start after this one', async () => {
      await openForm();
      const meter = screen.getByTestId('create-group-allowance');
      expect(meter).toHaveAccessibleName(
        'Groups you own: 1 of 5. After this one, you can start 3 more.',
      );
      expect(within(meter).getByText('After this one, you can start 3 more.')).toBeOnTheScreen();
    });

    it('doesn’t count Lou’s updates or groups they’re only in', async () => {
      memberships = [
        ...memberships,
        {
          role: 'member',
          joined_at: '2026-11-01T08:00:00+00:00',
          group: { ...OPEN, everyone: true },
        },
        { role: 'member', joined_at: '2026-11-02T08:00:00+00:00', group: LOCKED },
      ];
      await openForm();
      expect(screen.getByTestId('create-group-allowance')).toHaveAccessibleName(
        /^Groups you own: 1 of 5\./,
      );
    });

    it('says when this one is the last', async () => {
      memberships = owned(4);
      await openForm();
      expect(screen.getByTestId('create-group-allowance')).toHaveAccessibleName(
        'Groups you own: 4 of 5. This will be your last one. You can own up to 5 groups.',
      );
      expect(screen.getByLabelText('Group name')).toBeOnTheScreen();
    });

    it('at 5, explains the limit instead of the form and lists their groups to open', async () => {
      memberships = owned(5);
      await openForm();
      const full = within(screen.getByTestId('create-group-full'));
      expect(screen.getByText('You own 5 groups')).toBeOnTheScreen();
      expect(
        full.getByText(
          'That’s the most one person can own. To start a new one, delete a group you own, or make another member its owner in Group info.',
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByLabelText('Group name')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Create group' })).toBeNull();
      for (const name of ['Family Study', 'Study 2', 'Study 5']) {
        expect(full.getByRole('button', { name: `Open ${name}` })).toBeOnTheScreen();
      }
      await fireEvent.press(full.getByRole('button', { name: 'Open Family Study' }));
      await waitFor(() => expect(screen).toHavePathname(`/groups/${MINE.id}`));
    });

    it('above 5 (made owner of more), still no new group', async () => {
      memberships = owned(7);
      await openForm();
      expect(screen.getByText('You own 7 groups')).toBeOnTheScreen();
      expect(screen.getByText(/^One person can own up to 5 groups\./)).toBeOnTheScreen();
      expect(screen.queryByLabelText('Group name')).toBeNull();
    });

    it('goes back to the Groups tab from the limit', async () => {
      memberships = owned(5);
      await openForm();
      await fireEvent.press(screen.getByRole('button', { name: 'Back to Groups' }));
      expect(await screen.findByTestId('groups-screen')).toBeOnTheScreen();
    });

    it('shows the form with the limit when their groups can’t load', async () => {
      fake.selectResults.group_members = { data: null, error: OFFLINE };
      await renderRouter(APP_ROUTES, { initialUrl: '/groups/new' });
      expect(await screen.findByTestId('create-group-screen')).toBeOnTheScreen();
      expect(screen.getByLabelText('Group name')).toBeOnTheScreen();
      expect(screen.getByTestId('create-group-allowance')).toHaveAccessibleName(
        'You can own up to 5 groups.',
      );
    });
  });
});

describe('Report group', () => {
  async function openReport() {
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${ID(1)}` });
    await fireEvent.press(await screen.findByRole('link', { name: 'Report Morning Psalms' }));
    expect(await screen.findByTestId('report-sheet')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Report Morning Psalms' })).toBeOnTheScreen();
  }

  it('asks what’s wrong before sending', async () => {
    await openReport();
    await fireEvent.changeText(screen.getByLabelText('What’s wrong?'), '   ');
    await fireEvent.press(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText('Say briefly what’s wrong.')).toBeOnTheScreen();
    expect(fake.rpc).not.toHaveBeenCalledWith('report_content', expect.anything());
  });

  it('sends the report to the moderators and says so', async () => {
    fake.rpcResults.report_content = { data: ID(7), error: null };
    await openReport();
    await fireEvent.changeText(screen.getByLabelText('What’s wrong?'), '  Spam links  ');
    await fireEvent.press(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByRole('header', { name: 'Report sent' })).toBeOnTheScreen();
    expect(fake.rpc).toHaveBeenCalledWith('report_content', {
      p_target_type: 'group',
      p_target_id: ID(1),
      p_reason: 'Spam links',
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen).toHavePathname(`/groups/${ID(1)}`));
  });

  it('says when the group was already removed', async () => {
    fake.rpcResults.report_content = { data: null, error: serverError('NOT_FOUND') };
    await openReport();
    await fireEvent.changeText(screen.getByLabelText('What’s wrong?'), 'Spam');
    await fireEvent.press(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText('This has already been removed.')).toBeOnTheScreen();
  });

  it('refuses a report link without a valid target', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/report?type=thing&id=x' });
    expect(await screen.findByText('This can’t be reported from here.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Send report' })).toBeDisabled();
  });
});

describe('group pictures (task 6.1c)', () => {
  const PATH = `${ID(1)}/00000000-0000-4000-8000-0000000000aa.jpg`;
  const URL = `https://storage.test/object/public/group-images/${PATH}`;
  const sourceOf = (testID: string) =>
    screen.getByTestId(testID, { includeHiddenElements: true }).props.source;

  it('reads each group’s picture with the group', async () => {
    await openGroups();
    await screen.findByTestId('groups-mine-0');
    const call = fake.selects.mock.calls.map(([c]) => c).find((c) => c.table === 'group_members');
    expect(call?.columns).toContain('image_path');
  });

  it('shows a group’s picture as its thumbnail in My groups, and the first letter otherwise', async () => {
    memberships = [
      {
        role: 'member',
        joined_at: '2026-11-21T08:00:00+00:00',
        group: { ...OPEN, image_path: PATH },
      },
      { role: 'owner', joined_at: '2026-11-20T08:00:00+00:00', group: MINE },
    ];
    await openGroups();
    await screen.findByTestId('groups-mine-0');
    expect(sourceOf('groups-mine-0-picture-image')).toEqual([{ uri: URL }]);
    expect(
      screen.queryByTestId('groups-mine-1-picture-image', { includeHiddenElements: true }),
    ).toBeNull();
    expect(
      screen.getByTestId('groups-mine-1-picture', { includeHiddenElements: true }),
    ).toHaveTextContent('F');
  });

  it('shows the thumbnail in Discover too', async () => {
    groups = [{ ...OPEN, image_path: PATH }, LOCKED];
    const tab = within(await openDiscover());
    await tab.findByTestId('groups-discover-0');
    expect(sourceOf('groups-discover-0-picture-image')).toEqual([{ uri: URL }]);
    expect(groupSelects()[0]?.columns).toContain('image_path');
  });

  it('shows the cover on a group’s screen before joining', async () => {
    memberships = [];
    groups = [{ ...OPEN, image_path: PATH }, LOCKED];
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${ID(1)}` });
    await screen.findByRole('button', { name: 'Join group' });
    expect(sourceOf('group-cover-image')).toEqual([{ uri: URL }]);
    expect(screen.queryByTestId('group-hero', { includeHiddenElements: true })).toBeNull();
  });

  it('shows no cover on a group’s screen without a picture', async () => {
    memberships = [];
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${ID(1)}` });
    await screen.findByRole('button', { name: 'Join group' });
    expect(screen.queryByTestId('group-cover', { includeHiddenElements: true })).toBeNull();
    // Its first letter on the brand hero instead, as on its Discover tile (UI refresh).
    const hero = screen.getByTestId('group-hero', { includeHiddenElements: true });
    expect(within(hero).getByText('M', { includeHiddenElements: true })).toBeOnTheScreen();
  });
});

// 6.1i (the human's request, 2026-12-14): a red count of new posts on each group's tile, grey for
// a muted group, and the total of the groups that aren't muted on the Groups tab.
/** The badge text the native tab bar gets for the Groups tab (undefined: no badge at all). */
function groupsTabBadge(): string | undefined {
  let badge: string | undefined;
  const walk = (node: unknown): void => {
    if (node === null || typeof node !== 'object') return;
    const { props, children } = node as { props?: Record<string, unknown>; children?: unknown[] };
    if (props?.title === 'Groups' && 'badgeValue' in props) {
      badge = props.badgeValue as string | undefined;
    }
    (children ?? []).forEach(walk);
  };
  walk(screen.root);
  return badge;
}

describe('Lou’s updates (6.1l)', () => {
  const LOU = {
    id: '00000000-0000-4000-8000-00000000a000',
    name: "Lou's updates",
    description: 'Updates by Lucien Fortier',
    has_password: false,
    member_count: 1240,
    everyone: true,
  };

  it('lists it first, outlined in brand blue, saying everyone’s in it', async () => {
    // The server lists newest joined first; Lou's updates was joined at sign-up.
    memberships = [
      { role: 'owner', joined_at: '2026-11-20T08:00:00+00:00', group: MINE },
      { role: 'member', joined_at: '2026-11-01T08:00:00+00:00', group: LOU },
    ];
    const tab = within(await openGroups());
    expect(await tab.findByTestId('groups-mine-0')).toHaveAccessibleName(
      "Lou's updates. Everyone’s in this group",
    );
    expect(tab.getByTestId('groups-mine-1')).toHaveAccessibleName(
      'Family Study. 1 member. You started this group',
    );
    expect(StyleSheet.flatten(tab.getByTestId('groups-mine-0-card').props.style)).toMatchObject({
      borderWidth: 2,
      borderColor: palette.brandBlue,
    });
    expect(StyleSheet.flatten(tab.getByTestId('groups-mine-1-card').props.style)).toMatchObject({
      borderWidth: StyleSheet.hairlineWidth,
    });
    // The fact wraps inside the half-width tile instead of running past its edge.
    const fact = within(tab.getByTestId('groups-mine-0')).getByText('Everyone’s in this group', {
      includeHiddenElements: true,
    });
    expect(StyleSheet.flatten(fact.props.style)).toMatchObject({ flexShrink: 1 });
    expect(tab.getByText('Everyone’s in this group')).toBeOnTheScreen();
    expect(tab.queryByText('1,240 members')).toBeNull();
    // In another group too, so no invite to find one.
    expect(tab.queryByTestId('groups-mine-empty')).toBeNull();
  });

  it('keeps the invite to find or start a group under it while it’s the only one', async () => {
    memberships = [{ role: 'member', joined_at: '2026-11-01T08:00:00+00:00', group: LOU }];
    const tab = within(await openGroups());
    expect(await tab.findByTestId('groups-mine-0')).toBeOnTheScreen();
    expect(tab.getByTestId('groups-mine-empty')).toBeOnTheScreen();
    expect(tab.getByRole('button', { name: 'Find a group' })).toBeOnTheScreen();
  });
});

describe('unread counts (6.1i)', () => {
  const counts = (
    id: string,
    discussion: number,
    questions: number,
    prayer: number,
    muted = false,
  ) => ({
    group_id: id,
    discussion,
    questions,
    prayer,
    muted,
  });
  const unreadCalls = () => fake.rpc.mock.calls.filter(([name]) => name === 'group_unread_counts');

  beforeEach(() => {
    memberships = [
      { role: 'member', joined_at: '2026-11-21T08:00:00+00:00', group: OPEN },
      { role: 'owner', joined_at: '2026-11-20T08:00:00+00:00', group: MINE },
    ];
  });

  it('puts the three tabs’ new posts, added up, in red on the tile’s corner, and says so', async () => {
    fake.rpcResults.group_unread_counts = {
      data: [counts(OPEN.id, 2, 1, 0), counts(MINE.id, 0, 0, 0)],
      error: null,
    };
    const tab = within(await openGroups());
    const badge = await tab.findByTestId('groups-mine-0-unread', { includeHiddenElements: true });
    expect(within(badge).getByText('3', { includeHiddenElements: true })).toBeTruthy();
    expect(StyleSheet.flatten(badge.props.style)).toMatchObject({
      backgroundColor: palette.badgeRed,
      position: 'absolute',
      top: -6,
      right: -6,
    });
    expect(tab.getByTestId('groups-mine-0')).toHaveAccessibleName(
      'Morning Psalms. 3 unread. 2 members',
    );
    // Nothing new: no badge, and nothing said.
    expect(tab.queryByTestId('groups-mine-1-unread', { includeHiddenElements: true })).toBeNull();
    expect(tab.getByTestId('groups-mine-1')).toHaveAccessibleName(
      'Family Study. 1 member. You started this group',
    );
  });

  it('shows a muted group’s count in grey', async () => {
    fake.rpcResults.group_unread_counts = {
      data: [counts(OPEN.id, 1, 0, 0, true)],
      error: null,
    };
    const tab = within(await openGroups());
    const badge = await tab.findByTestId('groups-mine-0-unread', { includeHiddenElements: true });
    expect(StyleSheet.flatten(badge.props.style).backgroundColor).toBe(palette.badgeGray);
  });

  it('stops at “99+”', async () => {
    fake.rpcResults.group_unread_counts = {
      data: [counts(OPEN.id, 100, 100, 0)],
      error: null,
    };
    const tab = within(await openGroups());
    const badge = await tab.findByTestId('groups-mine-0-unread', { includeHiddenElements: true });
    expect(within(badge).getByText('99+', { includeHiddenElements: true })).toBeTruthy();
    expect(tab.getByTestId('groups-mine-0')).toHaveAccessibleName(
      'Morning Psalms. more than 99 unread. 2 members',
    );
  });

  it('moves the lock to the picture’s top left, out of the count’s way', async () => {
    memberships = [{ role: 'member', joined_at: '2026-11-21T08:00:00+00:00', group: LOCKED }];
    const tab = within(await openGroups());
    const lock = await tab.findByTestId('groups-mine-0-locked', { includeHiddenElements: true });
    const style = StyleSheet.flatten(lock.props.style);
    expect(style.left).toBe(8);
    expect(style.right).toBeUndefined();
  });

  it('asks again when a new post arrives while the list is open', async () => {
    fake.rpcResults.group_unread_counts = { data: [counts(OPEN.id, 0, 0, 0)], error: null };
    const tab = within(await openGroups());
    await tab.findByTestId('groups-mine-0');
    await waitFor(() => expect(unreadCalls().length).toBeGreaterThan(0));
    fake.rpcResults.group_unread_counts = { data: [counts(OPEN.id, 1, 0, 0)], error: null };
    await act(async () => fake.realtime.emit('group_posts', { id: ID(90), group_id: OPEN.id }));
    expect(
      await tab.findByTestId('groups-mine-0-unread', { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it('asks again on pull to refresh', async () => {
    fake.rpcResults.group_unread_counts = { data: [counts(OPEN.id, 0, 0, 0)], error: null };
    const tab = within(await openGroups());
    await tab.findByTestId('groups-mine-0');
    // Nothing new: no badge on the tile at all, and no "0 unread" for screen readers.
    await waitFor(() => expect(unreadCalls().length).toBeGreaterThan(0));
    expect(tab.queryByTestId('groups-mine-0-unread', { includeHiddenElements: true })).toBeNull();
    expect(tab.getByTestId('groups-mine-0').props.accessibilityLabel).not.toMatch(/unread/);
    fake.rpcResults.group_unread_counts = { data: [counts(OPEN.id, 0, 4, 0)], error: null };
    const list = tab.getByTestId('groups-mine-list');
    await act(async () => list.props.refreshControl.props.onRefresh());
    const badge = await tab.findByTestId('groups-mine-0-unread', { includeHiddenElements: true });
    expect(within(badge).getByText('4', { includeHiddenElements: true })).toBeTruthy();
  });

  it('gives the Groups tab the total of the groups that aren’t muted', async () => {
    fake.rpcResults.group_unread_counts = {
      data: [counts(OPEN.id, 2, 1, 0), counts(MINE.id, 5, 0, 0, true)],
      error: null,
    };
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await screen.findByTestId('home-screen');
    await waitFor(() => expect(useTabBarUnreadStore.getState().total).toBe(3));
    await waitFor(() => expect(groupsTabBadge()).toBe('3'));
  });

  it('shows no count on the Groups tab when nothing is new', async () => {
    fake.rpcResults.group_unread_counts = {
      data: [counts(OPEN.id, 0, 0, 0), counts(MINE.id, 4, 0, 0, true)],
      error: null,
    };
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await screen.findByTestId('home-screen');
    await waitFor(() => expect(unreadCalls().length).toBeGreaterThan(0));
    expect(useTabBarUnreadStore.getState().total).toBe(0);
    expect(groupsTabBadge()).toBeUndefined();
  });

  it('gives nothing to anyone in no group, and keeps the tiles quiet when counts fail', async () => {
    fake.rpcResults.group_unread_counts = { data: null, error: OFFLINE };
    const tab = within(await openGroups());
    await tab.findByTestId('groups-mine-0');
    await waitFor(() => expect(unreadCalls().length).toBeGreaterThan(0));
    expect(tab.queryByTestId('groups-mine-0-unread', { includeHiddenElements: true })).toBeNull();
    expect(useTabBarUnreadStore.getState().total).toBe(0);
  });
});
