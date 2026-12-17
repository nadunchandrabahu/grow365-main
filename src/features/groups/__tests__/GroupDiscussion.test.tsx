import AsyncStorage from '@react-native-async-storage/async-storage';
import { ImageManipulator } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { Linking, StyleSheet } from 'react-native';

import { useVideoStore } from '@/features/links/lib/videoStore';
import * as dates from '@/lib/dates';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { GROUPS_OFFLINE } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { answerDialog, expectDialog, noDialog } from '@/test/confirmDialog';
import { createFakeSupabase, fakeSession, type SelectCall } from '@/test/fakeSupabase';
import { themes } from '@/theme';
import { palette } from '@/theme/tokens';

// Task 4.3: a member's group home (today's study, "N of M read today", the live discussion, in
// three tabs since 2026-12-02: Discussion, Questions, Prayer with "I prayed"), the composer, a post's and a member's sheets with Report and Block, Group info with Leave and the
// owner's tools. Env and the Supabase client are the boundaries; the screens, query hooks and
// the server's answers (SPEC §6) run as written.
jest.mock('@/lib/env', () => ({
  ...jest.requireActual('@/lib/env'),
  getEnv: jest.fn(),
  requireEnv: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({
  ...jest.requireActual('@/lib/supabase'),
  getSupabase: jest.fn(),
}));
// Group pictures (6.1c): the photo picker and the native image work are the boundaries.
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: jest.fn() },
}));
// Links in posts open in the in-app browser (2026-12-15).
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({})) }));
jest.mock('expo-crypto', () => ({
  ...jest.requireActual('expo-crypto'),
  randomUUID: jest.fn(() => '11111111-2222-4333-8444-555555555555'),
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
const ME = fakeSession().user.id;
const BOB = ID(20);
const CAROL = ID(21);
const GONE = ID(99);
const STUDY = ID(50);
const GROUP = {
  id: ID(1),
  name: 'Morning Psalms',
  description: 'We read the day’s study before work.',
  has_password: false,
  member_count: 3,
};
const OFFLINE = { message: 'TypeError: Network request failed', code: '', details: '', hint: '' };
const serverError = (message: string) => ({ message, code: 'P0001', details: '', hint: '' });

type PostRow = {
  id: string;
  group_id: string;
  author_id: string;
  kind: 'message' | 'question' | 'prayer' | 'practice';
  study_id: string | null;
  parent_id: string | null;
  body: string;
  created_at: string;
  edited_at: string | null;
  removed_at?: string | null;
  hidden_at?: string | null;
};
const row = (overrides: Partial<PostRow> & Pick<PostRow, 'id' | 'author_id'>): PostRow => ({
  group_id: GROUP.id,
  kind: 'message',
  study_id: null,
  parent_id: null,
  body: 'A post',
  created_at: '2026-11-30T09:00:00+00:00',
  edited_at: null,
  ...overrides,
});

let fake: ReturnType<typeof createFakeSupabase>;
let myRole: 'owner' | 'admin' | 'member';
let posts: PostRow[];
let members: { user_id: string; display_name: string; role: 'owner' | 'admin' | 'member' }[];
let blocked: string[];
/** False once the person leaves or deletes the group, as the server would answer from then on. */
let inGroup: boolean;
/** The person's own group_members.muted for GROUP (task 5.3). */
let muted: boolean;
/** The person's own group_members.notify_practice for GROUP (6.1f). */
let notifyPractice: boolean;
/** "I prayed" per prayer request: everyone who prayed (ME included when the person did). */
let prayers: Record<string, string[]>;
/** The group's picture path (6.1c), or null. */
let groupImage: string | null;
/** What makes GROUP Lou's updates in its own tests (6.1l); nothing otherwise. */
let groupExtra: Record<string, unknown>;
/** Whether the person is on Lou's updates' posters list (6.1l). */
let poster: boolean;

function feedAnswer(call: SelectCall) {
  const eq = (column: string) =>
    call.filters.find(([method, c]) => method === 'eq' && c === column)?.[2];
  const inIds = call.filters.find(([method, c]) => method === 'in' && c === 'parent_id')?.[2];
  const kinds = call.filters.find(([method, c]) => method === 'in' && c === 'kind')?.[2];
  if (call.single) return { data: posts.filter((p) => p.id === eq('id')), error: null };
  if (Array.isArray(inIds)) {
    return { data: posts.filter((p) => p.parent_id && inIds.includes(p.parent_id)), error: null };
  }
  const top = posts
    .filter(
      (p) =>
        p.group_id === eq('group_id') &&
        Array.isArray(kinds) &&
        kinds.includes(p.kind) &&
        p.parent_id === null,
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { data: top, error: null };
}

beforeEach(() => {
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  jest.spyOn(dates, 'deviceTimeZone').mockReturnValue('UTC');
  jest.spyOn(dates, 'now').mockReturnValue(new Date('2026-11-30T12:00:00Z'));
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  myRole = 'member';
  blocked = [];
  inGroup = true;
  muted = false;
  notifyPractice = true;
  prayers = { [ID(36)]: [BOB, CAROL] };
  groupImage = null;
  groupExtra = {};
  poster = false;
  members = [
    { user_id: BOB, display_name: 'Bob', role: 'owner' },
    { user_id: CAROL, display_name: 'Carol', role: 'member' },
    { user_id: ME, display_name: 'Alice', role: 'member' },
  ];
  posts = [
    row({
      id: ID(31),
      author_id: BOB,
      body: 'Verse 4 stayed with me all morning.',
      study_id: STUDY,
      created_at: '2026-11-30T11:50:00+00:00',
    }),
    row({
      id: ID(32),
      author_id: CAROL,
      body: 'How do you pray through a psalm?',
      created_at: '2026-11-30T09:00:00+00:00',
    }),
    row({
      id: ID(33),
      author_id: ME,
      parent_id: ID(32),
      body: 'One line at a time.',
      created_at: '2026-11-30T11:55:00+00:00',
    }),
    row({
      id: ID(34),
      author_id: GONE,
      body: 'Glad to be here.',
      created_at: '2026-11-29T08:00:00+00:00',
    }),
    // The Questions and Prayer tabs (2026-12-02).
    row({
      id: ID(35),
      author_id: BOB,
      kind: 'question',
      body: 'Who wrote Psalm 90?',
      created_at: '2026-11-30T10:00:00+00:00',
    }),
    row({
      id: ID(36),
      author_id: CAROL,
      kind: 'prayer',
      body: 'Please pray for my mum’s surgery on Friday.',
      created_at: '2026-11-30T11:00:00+00:00',
    }),
    row({
      id: ID(37),
      author_id: BOB,
      kind: 'prayer',
      body: 'Wisdom for a job decision.',
      created_at: '2026-11-30T08:00:00+00:00',
    }),
  ];
  fake.selectResults.group_members = (call) => {
    if (!inGroup) return { data: [], error: null };
    // Task 5.3: the person's own mute flag for one group.
    if (call.columns === 'muted') return { data: [{ muted }], error: null };
    if (call.columns === 'notify_practice') {
      return { data: [{ notify_practice: notifyPractice }], error: null };
    }
    return {
      data: [
        {
          role: myRole,
          joined_at: '2026-11-20T08:00:00+00:00',
          group: { ...GROUP, image_path: groupImage, ...groupExtra },
        },
      ],
      error: null,
    };
  };
  fake.updateResults.group_members = (call) => {
    if (!inGroup) return { data: null, error: null };
    if ('notify_practice' in call.patch) {
      notifyPractice = call.patch.notify_practice === true;
      return { data: { notify_practice: notifyPractice }, error: null };
    }
    muted = call.patch.muted === true;
    return { data: { muted }, error: null };
  };
  fake.selectResults.groups = (call) => ({
    data: (inGroup || myRole !== 'owner'
      ? [{ ...GROUP, image_path: groupImage, ...groupExtra }]
      : []
    ).filter((g) => !call.single || call.filters.some((f) => f[2] === g.id)),
    error: null,
  });
  fake.selectResults.group_posts = feedAnswer;
  fake.selectResults.group_posters = () => ({
    data: poster ? [{ group_id: GROUP.id }] : [],
    error: null,
  });
  fake.selectResults.user_blocks = () => ({
    data: blocked.map((id) => ({ blocked_id: id })),
    error: null,
  });
  fake.rpc.mockImplementation(async (name: string, args?: Record<string, unknown>) => {
    const result = fake.rpcResults[name];
    // "I did it" shares' studies (6.1f), as the server answers unless a test sets a result: ID(39)
    // was about the day before.
    if (name === 'practice_post_studies' && !result) {
      const ids = (args?.p_post_ids as string[] | undefined) ?? [];
      return {
        data: ids
          .filter((id) => posts.some((p) => p.id === id && p.kind === 'practice'))
          .map((id) => ({
            post_id: id,
            study_id: STUDY,
            study_date: id === ID(39) ? '2026-11-29' : '2026-11-30',
            title: 'Psalm 90',
          })),
        error: null,
      };
    }
    // "I prayed" (2026-12-02), as the server answers unless a test sets a result.
    if (name === 'prayer_counts' && !result) {
      const ids = (args?.p_post_ids as string[] | undefined) ?? [];
      return {
        data: ids
          .filter((id) => posts.some((p) => p.id === id && p.kind === 'prayer'))
          .map((id) => ({
            post_id: id,
            prayed_count: (prayers[id] ?? []).length,
            prayed_by_me: (prayers[id] ?? []).includes(ME),
          })),
        error: null,
      };
    }
    if (name === 'set_prayed' && !result) {
      const id = String(args?.p_post_id);
      const others = (prayers[id] ?? []).filter((person) => person !== ME);
      prayers[id] = args?.p_prayed === true ? [...others, ME] : others;
      return { data: prayers[id].length, error: null };
    }
    if ((name === 'leave_group' || name === 'delete_group') && result && !result.error) {
      inGroup = false;
    }
    // A test can make the member list fail by setting a result (6.3 offline sheet).
    if (name === 'group_members' && result) return result;
    if (name === 'group_members') {
      return {
        data: members.map((m) => ({
          ...m,
          avatar_path: null,
          joined_at: '2026-11-20T08:00:00+00:00',
        })),
        error: null,
      };
    }
    return (
      fake.rpcResults[name] ?? {
        data: null,
        error: { message: `no fake for rpc ${name}`, code: 'PGRST202' },
      }
    );
  });
  fake.rpcResults.group_today = {
    data: [
      {
        study_id: STUDY,
        title: 'Psalm 23: The Lord is my shepherd',
        member_count: 3,
        completed_count: 2,
        completed_user_ids: [BOB, CAROL],
      },
    ],
    error: null,
  };
  fake.rpcResults.home_studies = {
    data: [
      {
        id: STUDY,
        study_date: '2026-11-30',
        relative_day: 0,
        title: 'Psalm 23: The Lord is my shepherd',
        cover_path: '2026-11-30.jpg',
        express_url: 'https://new.express.adobe.com/webpage/x',
        scripture_ref: 'Psalm 23',
      },
    ],
    error: null,
  };
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function openHome() {
  await renderRouter(APP_ROUTES, { initialUrl: `/groups/${GROUP.id}` });
  const home = await screen.findByTestId('group-home');
  await screen.findByTestId('feed-post-0');
  return home;
}

function rpcCalls(name: string) {
  return fake.rpc.mock.calls.filter(([n]) => n === name).map(([, args]) => args);
}

describe('the one-time offer of group pushes (task 5.4, R9)', () => {
  const offerKey = `grow365-group-push-offer-${ME}`;
  const phone = (
    Notifications as typeof Notifications & {
      __mock: {
        setPermission: (p: string, c?: boolean) => void;
        answerPromptWith: (a: string) => void;
      };
    }
  ).__mock;

  beforeEach(async () => {
    await AsyncStorage.removeItem(offerKey);
  });

  it('shows the first time the person is in a group, while the phone hasn’t been asked', async () => {
    await openHome();
    const offer = await screen.findByTestId('group-push-offer');
    expect(offer).toHaveTextContent(/Hear about new posts\?/);
    expect(await AsyncStorage.getItem(offerKey)).toBe('due');
  });

  it('asks for permission when accepted, then goes away for good', async () => {
    phone.answerPromptWith('granted');
    await openHome();
    await fireEvent.press(await screen.findByRole('button', { name: 'Turn on notifications' }));
    await waitFor(() => expect(screen.queryByTestId('group-push-offer')).toBeNull());
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem(offerKey)).toBe('done');
  });

  it('goes away for good with Not now, without asking', async () => {
    await openHome();
    await fireEvent.press(await screen.findByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(screen.queryByTestId('group-push-offer')).toBeNull());
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(offerKey)).toBe('done');
  });

  it('isn’t shown once answered', async () => {
    await AsyncStorage.setItem(offerKey, 'done');
    await openHome();
    await act(async () => undefined);
    expect(screen.queryByTestId('group-push-offer')).toBeNull();
  });

  it('isn’t shown, and is closed, when notifications are already allowed or refused', async () => {
    for (const [permission, canAskAgain] of [
      ['granted', false],
      ['denied', false],
    ] as const) {
      await AsyncStorage.removeItem(offerKey);
      phone.setPermission(permission, canAskAgain);
      await openHome();
      await waitFor(async () => expect(await AsyncStorage.getItem(offerKey)).toBe('done'));
      expect(screen.queryByTestId('group-push-offer')).toBeNull();
    }
  });
});

describe('the group home', () => {
  it('shows today’s study with how many members have read it, and opens it', async () => {
    await openHome();
    const today = await screen.findByRole('button', {
      name: 'Today’s study: Psalm 23: The Lord is my shepherd. 2 of 3 members read today. Open the study',
    });
    expect(within(today).getByText('2 of 3 members read today')).toBeOnTheScreen();
    await fireEvent.press(today);
    expect(screen).toHavePathname(`/study/${STUDY}`);
  });

  it('says so on a day without a study', async () => {
    fake.rpcResults.group_today = {
      data: [
        {
          study_id: null,
          title: null,
          member_count: 3,
          completed_count: 0,
          completed_user_ids: [],
        },
      ],
      error: null,
    };
    await openHome();
    expect(await screen.findByText('There’s no study today.')).toBeOnTheScreen();
    expect(screen.getByTestId('group-today-count')).toHaveTextContent('0 of 3 members read today');
  });

  it('lists the Discussion tab’s posts newest first, with replies under their post', async () => {
    await openHome();
    const first = within(screen.getByTestId('feed-post-0'));
    expect(first.getByText('Bob')).toBeOnTheScreen();
    expect(first.getByText('Verse 4 stayed with me all morning.')).toBeOnTheScreen();
    expect(first.getByText('10 min ago')).toBeOnTheScreen();
    // The linked study shows its title when the person knows it (their week).
    expect(
      first.getByRole('link', {
        name: 'Open the linked study: Psalm 23: The Lord is my shepherd',
      }),
    ).toBeOnTheScreen();
    const second = within(screen.getByTestId('feed-post-1'));
    expect(second.getByText('How do you pray through a psalm?')).toBeOnTheScreen();
    // Questions and prayer requests are in their own tabs.
    expect(screen.queryByText('Who wrote Psalm 90?')).toBeNull();
    expect(screen.queryByText('Wisdom for a job decision.')).toBeNull();
    expect(
      within(screen.getByTestId('feed-post-1-reply-0')).getByText('One line at a time.'),
    ).toBeOnTheScreen();
    // Someone who left the group keeps their post.
    expect(within(screen.getByTestId('feed-post-2')).getByText('Former member')).toBeOnTheScreen();
    // Only top-level posts are paged; replies are fetched for them.
    const reads = fake.selects.mock.calls.map(([c]) => c).filter((c) => c.table === 'group_posts');
    expect(reads[0]?.filters).toContainEqual(['is', 'parent_id', null]);
    expect(reads[0]?.filters).toContainEqual(['eq', 'group_id', GROUP.id]);
    expect(reads[0]?.filters).toContainEqual(['in', 'kind', ['message', 'practice']]);
    expect(reads[1]?.filters).toContainEqual(['in', 'parent_id', [ID(31), ID(32), ID(34)]]);
  });

  it('offers Edit only on the person’s own posts within 15 minutes', async () => {
    await openHome();
    expect(screen.getByTestId('feed-post-1-reply-0-edit')).toBeOnTheScreen();
    expect(screen.queryByTestId('feed-post-0-edit')).toBeNull();
    // Replies go one level deep: no Reply on a reply.
    expect(screen.queryByTestId('feed-post-1-reply-0-reply')).toBeNull();
    expect(screen.getByTestId('feed-post-1-reply')).toBeOnTheScreen();
  });

  it('closes Edit once 15 minutes have passed', async () => {
    jest.spyOn(dates, 'now').mockReturnValue(new Date('2026-11-30T12:10:00Z'));
    await openHome();
    expect(screen.queryByTestId('feed-post-1-reply-0-edit')).toBeNull();
  });

  it('shows a new post as soon as the server announces it (live)', async () => {
    await openHome();
    expect(fake.channels).toHaveBeenCalledWith(`group-posts:${GROUP.id}`);
    expect(fake.realtime.count()).toBe(1);
    const fresh = row({
      id: ID(40),
      author_id: CAROL,
      body: 'Just read it. Thank you, Bob.',
      created_at: '2026-11-30T11:59:50+00:00',
    });
    posts = [fresh, ...posts];
    await act(async () => fake.realtime.emit('group_posts', fresh));
    expect(await screen.findByText('Just read it. Thank you, Bob.')).toBeOnTheScreen();
    expect(within(screen.getByTestId('feed-post-0')).getByText('Just now')).toBeOnTheScreen();
  });

  it('shows posts that came while the group was closed, even when it’s opened again at once', async () => {
    // The feed is kept for 30 seconds (fe019d2); a post announced to the Groups list in that time
    // must still show when the group opens again (found by the groups-unread Maestro flow).
    await renderRouter(APP_ROUTES, { initialUrl: '/groups' });
    await act(async () => router.push(`/groups/${GROUP.id}`));
    await screen.findByTestId('feed-post-0');
    await act(async () => router.back());
    await waitFor(() => expect(fake.channels).toHaveBeenCalledWith(`group-unread:${ME}`));
    const fresh = row({
      id: ID(41),
      author_id: CAROL,
      body: 'See you all on Thursday',
      created_at: '2026-11-30T11:59:50+00:00',
    });
    posts = [fresh, ...posts];
    await act(async () => fake.realtime.emit('group_posts', fresh));
    await act(async () => router.push(`/groups/${GROUP.id}`));
    expect(await screen.findByText('See you all on Thursday')).toBeOnTheScreen();
  });

  it('ignores changes in other groups', async () => {
    await openHome();
    const reads = () => fake.selects.mock.calls.filter(([c]) => c.table === 'group_posts').length;
    const before = reads();
    await act(async () => fake.realtime.emit('group_posts', { ...posts[0], group_id: ID(2) }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(reads()).toBe(before);
  });

  it('invites the first post when there are none', async () => {
    posts = [];
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${GROUP.id}` });
    expect(await screen.findByTestId('group-feed-empty')).toHaveTextContent(/No posts yet/);
  });

  it('says when the conversation can’t load offline, and tries again', async () => {
    fake.selectResults.group_posts = { data: null, error: OFFLINE };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${GROUP.id}` });
    expect(
      await screen.findByText('You’re offline. Connect to the internet to see the conversation.'),
    ).toBeOnTheScreen();
    fake.selectResults.group_posts = feedAnswer;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('feed-post-0')).toBeOnTheScreen();
  });
});

describe('the three tabs (2026-12-02)', () => {
  it('opens on Discussion, with Questions and Prayer beside it', async () => {
    await openHome();
    expect(screen.getByRole('tab', { name: 'Discussion' })).toBeSelected();
    expect(screen.getByRole('tab', { name: 'Questions' })).not.toBeSelected();
    expect(screen.getByRole('tab', { name: 'Prayer' })).not.toBeSelected();
    // The prompt's words (beside it, the person's own photo, decorative).
    expect(
      within(screen.getByRole('button', { name: 'Write to the group: a message' })).getByText(
        'Share a thought…',
      ),
    ).toBeOnTheScreen();
  });

  it('shows only questions on Questions, read by kind', async () => {
    await openHome();
    await fireEvent.press(screen.getByRole('tab', { name: 'Questions' }));
    expect(await screen.findByText('Who wrote Psalm 90?')).toBeOnTheScreen();
    expect(screen.getByRole('tab', { name: 'Questions' })).toBeSelected();
    expect(screen.queryByText('Verse 4 stayed with me all morning.')).toBeNull();
    expect(
      within(screen.getByRole('button', { name: 'Write to the group: a question' })).getByText(
        'Ask the group a question…',
      ),
    ).toBeOnTheScreen();
    const reads = fake.selects.mock.calls.map(([c]) => c).filter((c) => c.table === 'group_posts');
    expect(
      reads.some((c) =>
        c.filters.some((f) => f[0] === 'in' && f[1] === 'kind' && String(f[2]) === 'question'),
      ),
    ).toBe(true);
    // Other kinds have no "I prayed".
    expect(screen.queryByRole('togglebutton')).toBeNull();
    expect(rpcCalls('prayer_counts')).toEqual([]);
  });

  it('shows prayer requests on Prayer, each with how many prayed', async () => {
    await openHome();
    await fireEvent.press(screen.getByRole('tab', { name: 'Prayer' }));
    const first = within(await screen.findByTestId('feed-post-0'));
    expect(first.getByText('Please pray for my mum’s surgery on Friday.')).toBeOnTheScreen();
    expect(first.getByRole('togglebutton', { name: 'I prayed for this. 2 prayed' })).toHaveProp(
      'accessibilityState',
      { checked: false },
    );
    const second = within(screen.getByTestId('feed-post-1'));
    expect(second.getByRole('togglebutton', { name: 'I prayed for this' })).toBeOnTheScreen();
    expect(rpcCalls('prayer_counts')).toEqual([{ p_post_ids: [ID(36), ID(37)] }]);
    expect(
      within(
        screen.getByRole('button', { name: 'Write to the group: a prayer request' }),
      ).getByText('Share a prayer request…'),
    ).toBeOnTheScreen();
  });

  it('opens on the tab in the link (a prayer-request push)', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${GROUP.id}?tab=prayer` });
    expect(await screen.findByText('Wisdom for a job decision.')).toBeOnTheScreen();
    expect(screen.getByRole('tab', { name: 'Prayer' })).toBeSelected();
  });

  it('marks and unmarks "I prayed", showing it at once', async () => {
    await openHome();
    await fireEvent.press(screen.getByRole('tab', { name: 'Prayer' }));
    await fireEvent.press(
      await screen.findByRole('togglebutton', { name: 'I prayed for this. 2 prayed' }),
    );
    const mine = await screen.findByRole('togglebutton', {
      name: 'You prayed for this. 3 prayed',
    });
    expect(mine).toHaveProp('accessibilityState', { checked: true });
    expect(within(mine).getByText('You prayed')).toBeOnTheScreen();
    await waitFor(() =>
      expect(rpcCalls('set_prayed')).toEqual([{ p_post_id: ID(36), p_prayed: true }]),
    );
    await fireEvent.press(mine);
    expect(
      await screen.findByRole('togglebutton', { name: 'I prayed for this. 2 prayed' }),
    ).toHaveProp('accessibilityState', { checked: false });
    await waitFor(() =>
      expect(rpcCalls('set_prayed')).toEqual([
        { p_post_id: ID(36), p_prayed: true },
        { p_post_id: ID(36), p_prayed: false },
      ]),
    );
  });

  it('goes back and says why when "I prayed" can’t be saved', async () => {
    fake.rpcResults.set_prayed = { data: null, error: OFFLINE };
    await openHome();
    await fireEvent.press(screen.getByRole('tab', { name: 'Prayer' }));
    await fireEvent.press(
      await screen.findByRole('togglebutton', { name: 'I prayed for this. 2 prayed' }),
    );
    expect(await screen.findByText(GROUPS_OFFLINE)).toBeOnTheScreen();
    expect(
      await screen.findByRole('togglebutton', { name: 'I prayed for this. 2 prayed' }),
    ).toHaveProp('accessibilityState', { checked: false });
  });

  it('shares a prayer request from the Prayer tab, without a study link', async () => {
    fake.rpcResults.create_group_post = { data: ID(41), error: null };
    await openHome();
    await fireEvent.press(screen.getByRole('tab', { name: 'Prayer' }));
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Write to the group: a prayer request' }),
    );
    expect(await screen.findByRole('header', { name: 'Share a prayer request' })).toBeOnTheScreen();
    expect(screen).toHavePathname(`/groups/compose/${GROUP.id}`);
    expect(screen.queryByRole('button', { name: 'Link a study' })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Your prayer request'), 'Safe travels.');
    await fireEvent.press(screen.getByRole('button', { name: 'Share request' }));
    await waitFor(() =>
      expect(rpcCalls('create_group_post')).toEqual([
        {
          p_group_id: GROUP.id,
          p_kind: 'prayer',
          p_body: 'Safe travels.',
          p_study_id: undefined,
          p_parent_id: undefined,
        },
      ]),
    );
    expect(await screen.findByTestId('group-home')).toBeOnTheScreen();
  });

  it('invites the first prayer request when there are none', async () => {
    posts = posts.filter((p) => p.kind !== 'prayer');
    await openHome();
    await fireEvent.press(screen.getByRole('tab', { name: 'Prayer' }));
    expect(await screen.findByTestId('group-feed-empty')).toHaveTextContent(
      /No prayer requests yet/,
    );
  });
});

describe('writing to the group', () => {
  it('posts a message linked to today’s study and goes back to the conversation', async () => {
    fake.rpcResults.create_group_post = { data: ID(41), error: null };
    await openHome();
    await fireEvent.press(screen.getByRole('button', { name: /^Write to the group/ }));
    expect(await screen.findByTestId('compose-screen')).toBeOnTheScreen();
    expect(screen).toHavePathname(`/groups/compose/${GROUP.id}`);
    await fireEvent.changeText(screen.getByLabelText('Your message'), 'Thankful for this one.');
    await fireEvent.press(screen.getByRole('button', { name: 'Link a study' }));
    await fireEvent.press(
      await screen.findByRole('radio', { name: /^Psalm 23: The Lord is my shepherd/ }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() =>
      expect(rpcCalls('create_group_post')).toEqual([
        {
          p_group_id: GROUP.id,
          p_kind: 'message',
          p_body: 'Thankful for this one.',
          p_study_id: STUDY,
          p_parent_id: undefined,
        },
      ]),
    );
    expect(await screen.findByTestId('group-home')).toBeOnTheScreen();
  });

  it('asks a question from the Questions tab', async () => {
    fake.rpcResults.create_group_post = { data: ID(41), error: null };
    await openHome();
    await fireEvent.press(screen.getByRole('tab', { name: 'Questions' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Write to the group: a question' }));
    expect(await screen.findByRole('header', { name: 'Ask the group' })).toBeOnTheScreen();
    // The tab decides the kind: there's no message-or-question choice any more.
    expect(screen.queryByRole('radio', { name: 'Question' })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Your question'), 'Who wrote Psalm 23?');
    await fireEvent.press(screen.getByRole('button', { name: 'Ask the group' }));
    await waitFor(() =>
      expect(rpcCalls('create_group_post')[0]).toMatchObject({
        p_kind: 'question',
        p_body: 'Who wrote Psalm 23?',
        p_study_id: undefined,
      }),
    );
  });

  it('won’t send an empty post', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/compose/${GROUP.id}` });
    await fireEvent.changeText(await screen.findByLabelText('Your message'), '   ');
    await fireEvent.press(screen.getByRole('button', { name: 'Post' }));
    expect(await screen.findByText('Write something first.')).toBeOnTheScreen();
    expect(rpcCalls('create_group_post')).toEqual([]);
  });

  it('replies to a post, quoting it', async () => {
    fake.rpcResults.create_group_post = { data: ID(41), error: null };
    await openHome();
    await fireEvent.press(screen.getByRole('button', { name: 'Reply to Carol' }));
    expect(await screen.findByRole('header', { name: 'Reply to Carol' })).toBeOnTheScreen();
    expect(screen.getByTestId('compose-parent')).toHaveTextContent(
      'How do you pray through a psalm?',
    );
    // A reply is a message; there's no message-or-question choice.
    expect(screen.queryByRole('radio', { name: 'Question' })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Your reply'), 'Slowly, out loud.');
    await fireEvent.press(screen.getByRole('button', { name: 'Send reply' }));
    await waitFor(() =>
      expect(rpcCalls('create_group_post')[0]).toMatchObject({
        p_kind: 'message',
        p_body: 'Slowly, out loud.',
        p_parent_id: ID(32),
      }),
    );
  });

  it('edits the person’s own post, words only', async () => {
    fake.rpcResults.edit_group_post = { data: null, error: null };
    await openHome();
    await fireEvent.press(screen.getByRole('button', { name: 'Edit your post' }));
    const field = await screen.findByLabelText('Your post');
    expect(field).toHaveDisplayValue('One line at a time.');
    expect(screen.queryByRole('button', { name: 'Link a study' })).toBeNull();
    await fireEvent.changeText(field, 'One line at a time, slowly.');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(rpcCalls('edit_group_post')).toEqual([
        { p_post_id: ID(33), p_body: 'One line at a time, slowly.' },
      ]),
    );
    expect(await screen.findByTestId('group-home')).toBeOnTheScreen();
  });

  it('explains when the edit window has closed', async () => {
    fake.rpcResults.edit_group_post = { data: null, error: serverError('EDIT_WINDOW_CLOSED') };
    await renderRouter(APP_ROUTES, {
      initialUrl: `/groups/compose/${GROUP.id}?postId=${ID(33)}`,
    });
    await fireEvent.changeText(await screen.findByLabelText('Your post'), 'Changed');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByText(
        'Posts can be edited for 15 minutes after they’re written. You can still delete it.',
      ),
    ).toBeOnTheScreen();
  });

  it('explains blocked words, keeping what was typed', async () => {
    fake.rpcResults.create_group_post = { data: null, error: serverError('BLOCKED_CONTENT') };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/compose/${GROUP.id}` });
    await fireEvent.changeText(await screen.findByLabelText('Your message'), 'Some words');
    await fireEvent.press(screen.getByRole('button', { name: 'Post' }));
    expect(
      await screen.findByText(
        'Your post includes words this community doesn’t allow. Change them and try again.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Your message')).toHaveDisplayValue('Some words');
  });

  it('says when the post being edited is gone', async () => {
    await renderRouter(APP_ROUTES, {
      initialUrl: `/groups/compose/${GROUP.id}?postId=${ID(77)}`,
    });
    expect(await screen.findByText('This post has been removed.')).toBeOnTheScreen();
  });
});

describe('the content filter while writing (6.1ac)', () => {
  const WAIT = { timeout: 3000 };

  it('names a disguised word, masked, and keeps Post off until it’s changed', async () => {
    fake.rpcResults.content_rules = { data: [{ term: 'darn', match: 'word' }], error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/compose/${GROUP.id}` });
    await fireEvent.changeText(await screen.findByLabelText('Your message'), 'Well, D.A.R.N it');
    expect(
      await screen.findByText('Please change “d***”. Words like this aren’t allowed in Grow365.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Post' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Post' }));
    expect(rpcCalls('create_group_post')).toEqual([]);

    await fireEvent.changeText(screen.getByLabelText('Your message'), 'Darning socks tonight.');
    await waitFor(() => expect(screen.queryByTestId('compose-warning')).toBeNull());
    expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled();
  });

  it('asks about a pasted link once typing pauses, and says why it isn’t allowed', async () => {
    fake.rpcResults.check_links = { data: [{ host: 'bit.ly', reason: 'shortener' }], error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/compose/${GROUP.id}` });
    await fireEvent.changeText(
      await screen.findByLabelText('Your message'),
      'See https://bit.ly/abc',
    );
    expect(
      await screen.findByText(
        'Shortened links like bit.ly hide where they go. Paste the full link instead.',
        {},
        WAIT,
      ),
    ).toBeOnTheScreen();
    expect(rpcCalls('check_links')).toEqual([{ p_hosts: ['bit.ly'] }]);
    expect(screen.getByRole('button', { name: 'Post' })).toBeDisabled();

    // Taking the link out clears the warning at once.
    await fireEvent.changeText(screen.getByLabelText('Your message'), 'See you Sunday.');
    await waitFor(() => expect(screen.queryByTestId('compose-warning')).toBeNull());
    expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled();
  });

  it('names a blocked site, and asks about each set of sites only once', async () => {
    fake.rpcResults.check_links = { data: [{ host: 'pornhub.com', reason: 'adult' }], error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/compose/${GROUP.id}` });
    const box = await screen.findByLabelText('Your message');
    await fireEvent.changeText(box, 'go to pornhub dot com');
    expect(
      await screen.findByText(
        'Links to pornhub.com aren’t allowed in Grow365. Please remove it.',
        {},
        WAIT,
      ),
    ).toBeOnTheScreen();
    await fireEvent.changeText(box, 'go to pornhub dot com now');
    // renderRouter runs on Jest's fake clock.
    await act(async () => {
      jest.advanceTimersByTime(900);
    });
    expect(rpcCalls('check_links')).toEqual([{ p_hosts: ['pornhub.com'] }]);
  });

  it('shows no warning without the list (offline), and the server’s answer instead', async () => {
    fake.rpcResults.content_rules = { data: null, error: OFFLINE };
    fake.rpcResults.create_group_post = {
      data: null,
      error: { message: 'BLOCKED_LINK', code: 'P0001', details: '', hint: '' },
    };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/compose/${GROUP.id}` });
    await fireEvent.changeText(await screen.findByLabelText('Your message'), 'darn it');
    await fireEvent.press(screen.getByRole('button', { name: 'Post' }));
    expect(
      await screen.findByText(
        'Your post links to a site that isn’t allowed in Grow365. Remove the link and try again.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('compose-warning')).toBeNull();
  });

  it('checks a reply too', async () => {
    fake.rpcResults.content_rules = { data: [{ term: 'fuck', match: 'anywhere' }], error: null };
    await openHome();
    await fireEvent.press(
      within(screen.getByTestId('feed-post-0')).getByRole('button', { name: /^Reply/ }),
    );
    await fireEvent.changeText(await screen.findByLabelText('Your reply'), 'f u c k');
    expect(await screen.findByTestId('compose-warning')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Send reply' })).toBeDisabled();
  });
});

describe('a post’s More sheet (Report, Block, Delete)', () => {
  it('offers Report and Block on someone else’s post, not Delete', async () => {
    await openHome();
    await fireEvent.press(screen.getByTestId('feed-post-0-more'));
    const sheet = within(await screen.findByTestId('post-actions'));
    expect(await sheet.findByRole('header', { name: 'Bob’s post' })).toBeOnTheScreen();
    expect(sheet.getByRole('button', { name: 'Block Bob' })).toBeOnTheScreen();
    expect(sheet.queryByRole('button', { name: 'Delete post' })).toBeNull();
    await fireEvent.press(sheet.getByRole('button', { name: 'Report post' }));
    expect(await screen.findByTestId('report-sheet')).toBeOnTheScreen();
    expect(screen).toHavePathname('/report');
    expect(screen.getByRole('header', { name: 'Report Bob’s post' })).toBeOnTheScreen();
  });

  it('blocks the author after confirming', async () => {
    await renderRouter(APP_ROUTES, {
      initialUrl: `/groups/post/${ID(31)}?groupId=${GROUP.id}`,
    });
    await fireEvent.press(await screen.findByRole('button', { name: 'Block Bob' }));
    await expectDialog('Block Bob?');
    await answerDialog('Cancel');
    expect(noDialog()).toBe(true);
    expect(fake.inserts).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Block Bob' }));
    await answerDialog('Block');
    await waitFor(() =>
      expect(fake.inserts).toHaveBeenCalledWith('user_blocks', {
        blocker_id: ME,
        blocked_id: BOB,
      }),
    );
  });

  it('lets the author delete their post, without Report or Block', async () => {
    fake.rpcResults.delete_group_post = { data: null, error: null };
    await openHome();
    await fireEvent.press(screen.getByTestId('feed-post-1-reply-0-more'));
    const sheet = within(await screen.findByTestId('post-actions'));
    expect(await sheet.findByRole('header', { name: 'Your post' })).toBeOnTheScreen();
    expect(sheet.queryByRole('button', { name: 'Report post' })).toBeNull();
    expect(sheet.queryByRole('button', { name: /^Block/ })).toBeNull();
    await fireEvent.press(sheet.getByRole('button', { name: 'Delete post' }));
    await expectDialog('Delete your post?');
    posts = posts.filter((p) => p.id !== ID(33));
    await answerDialog('Delete');
    await waitFor(() => expect(rpcCalls('delete_group_post')).toEqual([{ p_post_id: ID(33) }]));
    expect(await screen.findByTestId('group-home')).toBeOnTheScreen();
    await waitFor(() => expect(screen.queryByText('One line at a time.')).toBeNull());
  });

  describe('"I did it" shares (6.1f, R13)', () => {
    beforeEach(() => {
      posts.push(
        row({
          id: ID(38),
          author_id: BOB,
          kind: 'practice',
          body: 'I called my sister and said sorry.',
          study_id: STUDY,
          created_at: '2026-11-30T11:58:00+00:00',
        }),
        row({
          id: ID(39),
          author_id: ME,
          kind: 'practice',
          body: 'Kept my words kind all day.',
          study_id: STUDY,
          created_at: '2026-11-30T11:57:00+00:00',
        }),
      );
    });

    it('shows each share in Discussion as a card: who, which day, the note and the study', async () => {
      await openHome();
      const card = within(await screen.findByTestId('feed-post-0-practice'));
      expect(card.getByText('Bob put today’s study into practice')).toBeOnTheScreen();
      expect(card.getByText('I called my sister and said sorry.')).toBeOnTheScreen();
      expect(card.getByRole('link', { name: /^Open the linked study/ })).toBeOnTheScreen();
      expect(
        within(screen.getByTestId('feed-post-1-practice')).getByText(
          'Alice put yesterday’s study into practice',
        ),
      ).toBeOnTheScreen();
      // Like any post: Reply and More (Report, Block, Delete).
      expect(screen.getByTestId('feed-post-0-reply')).toBeOnTheScreen();
      expect(screen.getByTestId('feed-post-0-more')).toBeOnTheScreen();
      expect(rpcCalls('practice_post_studies')).toEqual([{ p_post_ids: [ID(38), ID(39)] }]);
    });

    it('a share with no words shows just who and which study, with no empty quote (optional note)', async () => {
      posts = posts.map((p) => (p.id === ID(38) ? { ...p, body: '' } : p));
      await openHome();
      const card = within(await screen.findByTestId('feed-post-0-practice'));
      expect(card.getByText('Bob put today’s study into practice')).toBeOnTheScreen();
      expect(card.queryByTestId('feed-post-0-note')).toBeNull();
      expect(
        within(screen.getByTestId('feed-post-1-practice')).getByTestId('feed-post-1-note'),
      ).toHaveTextContent('Kept my words kind all day.');
      // Its More sheet and a reply don't quote nothing.
      await fireEvent.press(screen.getByTestId('feed-post-0-more'));
      const sheet = within(await screen.findByTestId('post-actions'));
      expect(sheet.queryByTestId('post-actions-quote')).toBeNull();
    });

    it('a reply to a share with no words quotes nothing', async () => {
      posts = posts.map((p) => (p.id === ID(38) ? { ...p, body: '' } : p));
      await openHome();
      await fireEvent.press(await screen.findByTestId('feed-post-0-reply'));
      expect(await screen.findByRole('header', { name: 'Reply to Bob' })).toBeOnTheScreen();
      expect(screen.queryByTestId('compose-parent')).toBeNull();
    });

    it('says "a study" when the server didn’t say which', async () => {
      fake.rpcResults.practice_post_studies = { data: [], error: null };
      await openHome();
      expect(
        within(await screen.findByTestId('feed-post-0-practice')).getByText(
          'Bob put a study into practice',
        ),
      ).toBeOnTheScreen();
    });

    it('names a special by its label, not its day (6.1g)', async () => {
      fake.rpcResults.practice_post_studies = {
        data: [
          {
            post_id: ID(38),
            study_id: STUDY,
            study_date: '2026-11-30',
            title: 'The Word became flesh',
            special_label: 'Christmas',
          },
        ],
        error: null,
      };
      await openHome();
      expect(
        within(await screen.findByTestId('feed-post-0-practice')).getByText(
          'Bob put the Christmas special into practice',
        ),
      ).toBeOnTheScreen();
    });

    it('the author’s Delete takes the whole share back, and the count with it', async () => {
      fake.rpcResults.delete_group_post = { data: null, error: null };
      await openHome();
      await fireEvent.press(await screen.findByTestId('feed-post-1-more'));
      const sheet = within(await screen.findByTestId('post-actions'));
      await fireEvent.press(await sheet.findByRole('button', { name: 'Delete post' }));
      await expectDialog('Delete your “Did it”?');
      expect(
        screen.getByText(
          'It will be removed from every group you shared it with, with its replies, and taken off your count. This can’t be undone.',
        ),
      ).toBeOnTheScreen();
      posts = posts.filter((p) => p.id !== ID(39));
      await answerDialog('Delete');
      await waitFor(() => expect(rpcCalls('delete_group_post')).toEqual([{ p_post_id: ID(39) }]));
      await waitFor(() => expect(screen.queryByText('Kept my words kind all day.')).toBeNull());
    });

    it('someone else’s share offers Report and Block', async () => {
      await openHome();
      await fireEvent.press(await screen.findByTestId('feed-post-0-more'));
      const sheet = within(await screen.findByTestId('post-actions'));
      expect(await sheet.findByRole('button', { name: 'Report post' })).toBeOnTheScreen();
      expect(sheet.getByRole('button', { name: 'Block Bob' })).toBeOnTheScreen();
      expect(sheet.queryByRole('button', { name: 'Delete post' })).toBeNull();
    });
  });

  it('lets the owner delete anyone’s post', async () => {
    myRole = 'owner';
    await renderRouter(APP_ROUTES, {
      initialUrl: `/groups/post/${ID(32)}?groupId=${GROUP.id}`,
    });
    const sheet = within(await screen.findByTestId('post-actions'));
    expect(await sheet.findByRole('button', { name: 'Delete post' })).toBeOnTheScreen();
    expect(sheet.getByRole('button', { name: 'Report post' })).toBeOnTheScreen();
  });

  it('says when the post can’t load offline, and tries again (6.3)', async () => {
    fake.selectResults.group_posts = { data: null, error: OFFLINE };
    await renderRouter(APP_ROUTES, {
      initialUrl: `/groups/post/${ID(32)}?groupId=${GROUP.id}`,
    });
    expect(
      await screen.findByText('You’re offline. Connect to the internet to see this post.'),
    ).toBeOnTheScreen();
    fake.selectResults.group_posts = feedAnswer;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    const sheet = within(await screen.findByTestId('post-actions'));
    expect(await sheet.findByRole('button', { name: 'Report post' })).toBeOnTheScreen();
  });

  it('says so when the post has gone', async () => {
    await renderRouter(APP_ROUTES, {
      initialUrl: `/groups/post/${ID(77)}?groupId=${GROUP.id}`,
    });
    expect(await screen.findByText('This post has been removed.')).toBeOnTheScreen();
  });
});

describe('a member’s profile sheet', () => {
  it('opens from a post’s author, with Report and Block', async () => {
    await openHome();
    await fireEvent.press(screen.getByRole('button', { name: 'Carol. More about them' }));
    const sheet = within(await screen.findByTestId('member-sheet'));
    expect(await sheet.findByRole('header', { name: 'Carol' })).toBeOnTheScreen();
    expect(sheet.getByText('Joined Friday 20 November')).toBeOnTheScreen();
    expect(sheet.queryByRole('button', { name: /Remove Carol/ })).toBeNull();
    await fireEvent.press(sheet.getByRole('button', { name: 'Report Carol' }));
    expect(await screen.findByRole('header', { name: 'Report Carol' })).toBeOnTheScreen();
  });

  it('unblocks someone already blocked, straight away', async () => {
    blocked = [CAROL];
    await renderRouter(APP_ROUTES, {
      initialUrl: `/groups/member/${CAROL}?groupId=${GROUP.id}`,
    });
    expect(await screen.findByTestId('member-blocked')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Unblock Carol' }));
    await waitFor(() =>
      expect(fake.deletes).toHaveBeenCalledWith('user_blocks', 'blocked_id', CAROL),
    );
  });

  it('shows the person’s own profile without Report or Block', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/member/${ME}?groupId=${GROUP.id}` });
    expect(await screen.findByRole('header', { name: 'Alice (you)' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Report|Block/ })).toBeNull();
  });

  it('gives the owner Make owner and Remove from group', async () => {
    myRole = 'owner';
    members = members.map((m) =>
      m.user_id === ME ? { ...m, role: 'owner' } : { ...m, role: 'member' },
    );
    fake.rpcResults.remove_group_member = { data: null, error: null };
    fake.rpcResults.transfer_group_ownership = { data: null, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/member/${BOB}?groupId=${GROUP.id}` });
    await fireEvent.press(await screen.findByRole('button', { name: 'Make Bob the owner' }));
    await answerDialog('Make owner');
    await waitFor(() =>
      expect(rpcCalls('transfer_group_ownership')).toEqual([
        { p_group_id: GROUP.id, p_new_owner: BOB },
      ]),
    );
  });

  it('says when the person can’t load offline, and tries again (6.3)', async () => {
    fake.rpcResults.group_members = { data: null, error: OFFLINE };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/member/${CAROL}?groupId=${GROUP.id}` });
    expect(
      await screen.findByText('You’re offline. Connect to the internet to see this person.'),
    ).toBeOnTheScreen();
    expect(screen.queryByText('They’re no longer in this group.')).toBeNull();
    delete fake.rpcResults.group_members;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('header', { name: 'Carol' })).toBeOnTheScreen();
  });

  it('removes a member after confirming', async () => {
    myRole = 'owner';
    fake.rpcResults.remove_group_member = { data: null, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/member/${CAROL}?groupId=${GROUP.id}` });
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Remove Carol from the group' }),
    );
    await expectDialog('Remove Carol?');
    await answerDialog('Remove');
    await waitFor(() =>
      expect(rpcCalls('remove_group_member')).toEqual([{ p_group_id: GROUP.id, p_user_id: CAROL }]),
    );
  });
});

const REMOVED = 'This message was deleted by an admin.';
/** Carol's question (ID 32) as the server has it after an admin deleted it (6.1b). */
const removeCarolsPost = () => {
  posts = posts.map((p) =>
    p.id === ID(32) ? { ...p, body: '', removed_at: '2026-11-30T12:00:00+00:00' } : p,
  );
};

describe('the author’s own post a moderator removed (6.1ab)', () => {
  it('shows it greyed with the notice, with no Reply or Edit, and still a More button', async () => {
    posts = [
      row({
        id: ID(39),
        author_id: ME,
        body: 'Something I shouldn’t have said.',
        created_at: '2026-11-30T11:58:00+00:00',
        hidden_at: '2026-11-30T11:59:00+00:00',
      }),
      ...posts,
    ];
    await openHome();
    expect(screen.getByText('Something I shouldn’t have said.')).toBeOnTheScreen();
    expect(screen.getByTestId('feed-post-0-hidden')).toHaveProp(
      'accessibilityLabel',
      'Removed by a moderator because it broke the community guidelines. Only you can see it.',
    );
    expect(screen.queryByTestId('feed-post-0-reply')).toBeNull();
    expect(screen.queryByTestId('feed-post-0-edit')).toBeNull();
    expect(screen.getByTestId('feed-post-0-more')).toBeOnTheScreen();
    // Other posts are untouched.
    expect(screen.queryByTestId('feed-post-1-hidden')).toBeNull();
  });
});

describe('group admins and deleted-by-an-admin posts (6.1b)', () => {
  it('shows a post an admin deleted as a placeholder, with its replies and no actions', async () => {
    removeCarolsPost();
    await openHome();
    expect(await screen.findByText(REMOVED)).toBeOnTheScreen();
    expect(screen.getByTestId('feed-post-1-removed')).toBeOnTheScreen();
    expect(screen.queryByText('How do you pray through a psalm?')).toBeNull();
    expect(screen.getByText('One line at a time.')).toBeOnTheScreen();
    expect(screen.queryByTestId('feed-post-1-more')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reply to Carol' })).toBeNull();
    // Its reply keeps its own actions.
    expect(screen.getByTestId('feed-post-1-reply-0-more')).toBeOnTheScreen();
  });

  it('lets an admin delete someone else’s post, leaving a placeholder', async () => {
    myRole = 'admin';
    fake.rpcResults.delete_group_post = { data: null, error: null };
    await openHome();
    await fireEvent.press(screen.getByTestId('feed-post-1-more'));
    const sheet = within(await screen.findByTestId('post-actions'));
    await fireEvent.press(await sheet.findByRole('button', { name: 'Delete post' }));
    await expectDialog(
      'Delete Carol’s post?',
      `Everyone will see “${REMOVED}” in its place. Its replies stay. This can’t be undone.`,
    );
    removeCarolsPost();
    await answerDialog('Delete');
    await waitFor(() => expect(rpcCalls('delete_group_post')).toEqual([{ p_post_id: ID(32) }]));
    expect(await screen.findByTestId('group-home')).toBeOnTheScreen();
    expect(await screen.findByText(REMOVED)).toBeOnTheScreen();
    expect(screen.getByText('One line at a time.')).toBeOnTheScreen();
  });

  it('says a removed post was deleted by an admin when its sheet is opened', async () => {
    removeCarolsPost();
    await renderRouter(APP_ROUTES, {
      initialUrl: `/groups/post/${ID(32)}?groupId=${GROUP.id}`,
    });
    expect(await screen.findByText(REMOVED)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Delete post' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Report post' })).toBeNull();
  });

  it('badges the owner and admins in the members list', async () => {
    members = members.map((m) => (m.user_id === CAROL ? { ...m, role: 'admin' } : m));
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    expect(await screen.findByRole('button', { name: 'Bob. Owner' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Carol. Admin' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Alice (you)' })).toBeOnTheScreen();
    // The badge is read as part of the row, so it's hidden from screen readers on its own.
    expect(
      screen.getByTestId('group-members-1-role', { includeHiddenElements: true }),
    ).toHaveTextContent('Admin');
  });

  it('gives an admin the group’s settings, but not Delete group', async () => {
    myRole = 'admin';
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    expect(
      await screen.findByRole('button', { name: 'Edit name and description' }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Ask for a password' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Delete group' })).toBeNull();
    expect(screen.queryByTestId('group-password-note', { includeHiddenElements: true })).toBeNull();
    // Admins leave like anyone else.
    expect(screen.getByRole('button', { name: 'Leave group' })).toBeEnabled();
  });

  it('shows members the password setting turned off, and who can change it', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    const password = await screen.findByRole('button', {
      name: 'Change password. Only the owner and admins can change the password.',
    });
    expect(password).toBeDisabled();
    expect(
      screen.getByTestId('group-password-note', { includeHiddenElements: true }),
    ).toHaveTextContent('Only the owner and admins can change the password.');
    expect(screen.queryByRole('button', { name: 'Edit name and description' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete group' })).toBeNull();
  });

  it('lets the owner make a member an admin, and back', async () => {
    myRole = 'owner';
    members = [
      { user_id: ME, display_name: 'Alice', role: 'owner' },
      { user_id: CAROL, display_name: 'Carol', role: 'member' },
    ];
    fake.rpcResults.set_group_admin = { data: null, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/member/${CAROL}?groupId=${GROUP.id}` });
    await fireEvent.press(await screen.findByRole('button', { name: 'Make Carol an admin' }));
    await expectDialog('Make Carol an admin?', /edit the group’s name, description and password/);
    await answerDialog('Cancel');
    expect(noDialog()).toBe(true);
    expect(rpcCalls('set_group_admin')).toEqual([]);
    members = members.map((m) => (m.user_id === CAROL ? { ...m, role: 'admin' } : m));
    await fireEvent.press(screen.getByRole('button', { name: 'Make Carol an admin' }));
    await answerDialog('Make admin');
    await waitFor(() =>
      expect(rpcCalls('set_group_admin')).toEqual([
        { p_group_id: GROUP.id, p_user_id: CAROL, p_admin: true },
      ]),
    );
    expect(
      await screen.findByTestId('member-role', { includeHiddenElements: true }),
    ).toHaveTextContent('Admin');
    expect(screen.getByRole('header', { name: 'Carol, admin' })).toBeOnTheScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove Carol as admin' }));
    await expectDialog('Remove Carol as admin?', 'They’ll stay in the group as a member.');
    await answerDialog('Remove as admin');
    await waitFor(() =>
      expect(rpcCalls('set_group_admin')).toContainEqual({
        p_group_id: GROUP.id,
        p_user_id: CAROL,
        p_admin: false,
      }),
    );
  });

  const adminView = () => {
    myRole = 'admin';
    members = [
      { user_id: BOB, display_name: 'Bob', role: 'owner' },
      { user_id: ME, display_name: 'Alice', role: 'admin' },
      { user_id: CAROL, display_name: 'Carol', role: 'member' },
      { user_id: GONE, display_name: 'Dan', role: 'admin' },
    ];
  };

  it('lets an admin remove a member, without owner tools', async () => {
    adminView();
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/member/${CAROL}?groupId=${GROUP.id}` });
    expect(
      await screen.findByRole('button', { name: 'Remove Carol from the group' }),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /admin/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Make Carol the owner' })).toBeNull();
  });

  it.each([
    [BOB, 'Bob', 'Bob, owner'],
    [GONE, 'Dan', 'Dan, admin'],
  ])('doesn’t let an admin remove %s', async (id, name, header) => {
    adminView();
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/member/${id}?groupId=${GROUP.id}` });
    expect(await screen.findByRole('header', { name: header })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: `Report ${name}` })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: `Remove ${name} from the group` })).toBeNull();
  });
});

describe('the group page redesign (2026-12-02)', () => {
  it('opens Group info from the members’ faces under the name', async () => {
    await openHome();
    await fireEvent.press(
      screen.getByRole('button', { name: "3 members. See who's in the group" }),
    );
    expect(await screen.findByTestId('group-info-screen')).toBeOnTheScreen();
  });

  it('shows the password setting as a row with its state', async () => {
    myRole = 'owner';
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    const row = await screen.findByRole('button', { name: 'Ask for a password' });
    expect(row).toHaveTextContent(/Password.*Off/);
  });
});

describe('the group’s picture (6.1c)', () => {
  const OLD = `${GROUP.id}/00000000-0000-4000-8000-0000000000aa.jpg`;
  const NEW = `${GROUP.id}/11111111-2222-4333-8444-555555555555.jpg`;
  const urlOf = (path: string) => `https://storage.test/object/public/group-images/${path}`;
  const sourceOf = (testID: string) =>
    screen.getByTestId(testID, { includeHiddenElements: true }).props.source;

  /** The manipulator renders what it's asked to and saves a JPEG of `bytes` bytes. */
  function mockManipulator(bytes = 120_000) {
    jest.mocked(ImageManipulator.manipulate).mockImplementation(((input: unknown) => {
      let size =
        typeof input === 'string'
          ? { width: 4000, height: 3000 }
          : (input as { width: number; height: number });
      const context = {
        crop: (rect: { width: number; height: number }) => {
          size = rect;
          return context;
        },
        resize: (target: { width: number; height: number }) => {
          size = target;
          return context;
        },
        renderAsync: async () => ({
          ...size,
          saveAsync: async () => ({
            uri: 'file:///cache/group.jpg',
            base64: Buffer.alloc(bytes, 1).toString('base64'),
          }),
        }),
      };
      return context;
    }) as unknown as typeof ImageManipulator.manipulate);
  }

  beforeEach(() => {
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockReset();
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///picked.jpg', width: 4000, height: 3000 }],
    });
    mockManipulator();
  });

  it('shows the picture as the cover on the group home', async () => {
    groupImage = OLD;
    await openHome();
    expect(sourceOf('group-cover-image')).toEqual([{ uri: urlOf(OLD) }]);
  });

  it('shows no cover without a picture', async () => {
    await openHome();
    expect(screen.queryByTestId('group-cover', { includeHiddenElements: true })).toBeNull();
  });

  it('lets members see the picture in Group info, but not change it', async () => {
    groupImage = OLD;
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    await screen.findByRole('button', { name: 'Leave group' });
    expect(sourceOf('group-info-cover-image')).toEqual([{ uri: urlOf(OLD) }]);
    expect(screen.queryByTestId('group-image-choose')).toBeNull();
    expect(screen.queryByTestId('group-image-remove')).toBeNull();
  });

  it('lets the owner add a picture: a 16:9 crop, uploaded under a new path, then saved', async () => {
    myRole = 'owner';
    fake.rpcResults.set_group_image = { data: null, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Add a picture for the group' }),
    );

    expect(await screen.findByText('Picture saved.')).toBeOnTheScreen();
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ mediaTypes: ['images'], allowsEditing: true, aspect: [16, 9] }),
    );
    expect(fake.uploads).toHaveBeenCalledTimes(1);
    const [bucket, path, body, options] = fake.uploads.mock.calls[0];
    expect([bucket, path]).toEqual(['group-images', NEW]);
    expect((body as ArrayBuffer).byteLength).toBe(120_000);
    expect(options).toEqual(expect.objectContaining({ contentType: 'image/jpeg', upsert: false }));
    expect(rpcCalls('set_group_image')).toEqual([{ p_group_id: GROUP.id, p_path: NEW }]);
    expect(fake.removes).not.toHaveBeenCalled();
  });

  it('lets an admin change the picture, and removes the old file', async () => {
    myRole = 'admin';
    groupImage = OLD;
    fake.rpcResults.set_group_image = { data: OLD, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Change the group’s picture' }),
    );

    expect(await screen.findByText('Picture saved.')).toBeOnTheScreen();
    expect(rpcCalls('set_group_image')).toEqual([{ p_group_id: GROUP.id, p_path: NEW }]);
    expect(fake.removes).toHaveBeenCalledWith('group-images', [OLD]);
  });

  it('does nothing when the picker is cancelled', async () => {
    myRole = 'owner';
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
      canceled: true,
      assets: null,
    });
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Add a picture for the group' }),
    );
    await waitFor(() => expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalled());
    expect(fake.uploads).not.toHaveBeenCalled();
    expect(rpcCalls('set_group_image')).toEqual([]);
  });

  it('removes the new file again when the server refuses it, and says why', async () => {
    myRole = 'admin';
    fake.rpcResults.set_group_image = { data: null, error: serverError('NOT_GROUP_ADMIN') };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Add a picture for the group' }),
    );

    expect(
      await screen.findByText('Only the group’s owner and admins can do that.'),
    ).toBeOnTheScreen();
    expect(fake.removes).toHaveBeenCalledWith('group-images', [NEW]);
  });

  it('says so when offline, without saving anything', async () => {
    myRole = 'owner';
    fake.uploads.mockResolvedValueOnce({ data: null, error: OFFLINE });
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Add a picture for the group' }),
    );

    expect(
      await screen.findByText('You’re offline. Connect, then choose the picture again.'),
    ).toBeOnTheScreen();
    expect(rpcCalls('set_group_image')).toEqual([]);
  });

  it('removes the picture after confirming, and deletes its file', async () => {
    myRole = 'owner';
    groupImage = OLD;
    fake.rpcResults.set_group_image = { data: OLD, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Remove the group’s picture' }),
    );
    await expectDialog(
      'Remove the group’s picture?',
      'Everyone will see the group’s first letter instead.',
    );
    await answerDialog('Remove');

    expect(await screen.findByText('Picture removed.')).toBeOnTheScreen();
    expect(rpcCalls('set_group_image')).toEqual([{ p_group_id: GROUP.id, p_path: null }]);
    expect(fake.removes).toHaveBeenCalledWith('group-images', [OLD]);
  });

  it('clears the picture before the owner deletes the group, so the file goes too', async () => {
    myRole = 'owner';
    groupImage = OLD;
    fake.rpcResults.set_group_image = { data: OLD, error: null };
    fake.rpcResults.delete_group = { data: null, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });

    await fireEvent.press(await screen.findByRole('button', { name: 'Delete group' }));
    await answerDialog('Delete');

    await waitFor(() => expect(rpcCalls('delete_group')).toEqual([{ p_group_id: GROUP.id }]));
    const order = fake.rpc.mock.calls
      .map(([name]) => name)
      .filter((name) => name === 'set_group_image' || name === 'delete_group');
    expect(order).toEqual(['set_group_image', 'delete_group']);
    expect(rpcCalls('set_group_image')).toEqual([{ p_group_id: GROUP.id, p_path: null }]);
    expect(fake.removes).toHaveBeenCalledWith('group-images', [OLD]);
  });

  it('clears the picture before the last member leaves (which deletes the group)', async () => {
    myRole = 'owner';
    groupImage = OLD;
    members = [{ user_id: ME, display_name: 'Alice', role: 'owner' }];
    fake.rpcResults.set_group_image = { data: OLD, error: null };
    fake.rpcResults.leave_group = { data: null, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    await screen.findByRole('button', { name: 'Alice (you). Owner' });

    await fireEvent.press(screen.getByRole('button', { name: 'Leave group' }));
    await answerDialog('Leave and delete');

    await waitFor(() => expect(rpcCalls('leave_group')).toEqual([{ p_group_id: GROUP.id }]));
    expect(rpcCalls('set_group_image')).toEqual([{ p_group_id: GROUP.id, p_path: null }]);
    expect(fake.removes).toHaveBeenCalledWith('group-images', [OLD]);
  });

  it('doesn’t touch the picture when a member leaves', async () => {
    groupImage = OLD;
    fake.rpcResults.leave_group = { data: null, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });

    await fireEvent.press(await screen.findByRole('button', { name: 'Leave group' }));
    await answerDialog('Leave');

    await waitFor(() => expect(rpcCalls('leave_group')).toEqual([{ p_group_id: GROUP.id }]));
    expect(rpcCalls('set_group_image')).toEqual([]);
    expect(fake.removes).not.toHaveBeenCalled();
  });
});

describe('Group info', () => {
  it('mutes the group’s notifications for this person only (task 5.3, R9)', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    const mute = await screen.findByRole('switch', { name: 'Mute notifications' });
    expect(mute).not.toBeChecked();
    await fireEvent.press(mute);
    await waitFor(() =>
      expect(
        fake.updates.mock.calls.map(([c]) => c).filter((c) => c.table === 'group_members'),
      ).toEqual([
        {
          table: 'group_members',
          patch: { muted: true },
          filters: [
            ['eq', 'group_id', GROUP.id],
            ['eq', 'user_id', ME],
            ['select', 'muted'],
            ['maybeSingle'],
          ],
        },
      ]),
    );
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Mute notifications' })).toBeChecked(),
    );
  });

  it('shows a muted group as muted, and unmutes it', async () => {
    muted = true;
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    const mute = await screen.findByRole('switch', { name: 'Mute notifications' });
    expect(mute).toBeChecked();
    await fireEvent.press(mute);
    await waitFor(() => expect(muted).toBe(false));
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Mute notifications' })).not.toBeChecked(),
    );
  });

  it('puts the switch back and says why when muting fails offline', async () => {
    fake.updateResults.group_members = () => ({
      data: null,
      error: { message: 'TypeError: Network request failed', code: '' },
    });
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    await fireEvent.press(await screen.findByRole('switch', { name: 'Mute notifications' }));
    expect(await screen.findByTestId('group-mute-error')).toHaveTextContent(
      'You’re offline, so that change wasn’t saved. Connect, then try again.',
    );
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Mute notifications' })).not.toBeChecked(),
    );
  });

  it('turns this group’s “Did it” notifications off, for this person only (6.1f)', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    const share = await screen.findByRole('switch', { name: '“Did it” notifications' });
    expect(share).toBeChecked();
    await fireEvent.press(share);
    await waitFor(() =>
      expect(
        fake.updates.mock.calls.map(([c]) => c).filter((c) => c.table === 'group_members'),
      ).toEqual([
        {
          table: 'group_members',
          patch: { notify_practice: false },
          filters: [
            ['eq', 'group_id', GROUP.id],
            ['eq', 'user_id', ME],
            ['select', 'notify_practice'],
            ['maybeSingle'],
          ],
        },
      ]),
    );
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: '“Did it” notifications' })).not.toBeChecked(),
    );
    expect(notifyPractice).toBe(false);
    expect(screen.getByRole('switch', { name: 'Mute notifications' })).not.toBeChecked();
  });

  it('greys out “Did it” notifications while the group is muted (6.1f)', async () => {
    muted = true;
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    const share = await screen.findByRole('switch', { name: '“Did it” notifications' });
    expect(share).not.toBeChecked();
    expect(share).toBeDisabled();
    expect(screen.getByText('Muted with the rest of this group.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('switch', { name: 'Mute notifications' }));
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: '“Did it” notifications' })).toBeChecked(),
    );
  });

  it('lists the members, and a member can leave or report the group', async () => {
    fake.rpcResults.leave_group = { data: null, error: null };
    await openHome();
    await fireEvent.press(screen.getByRole('link', { name: /^Group info for Morning Psalms/ }));
    const info = within(await screen.findByTestId('group-info-screen'));
    expect(await info.findByRole('button', { name: 'Bob. Owner' })).toBeOnTheScreen();
    expect(info.getByRole('button', { name: 'Alice (you)' })).toBeOnTheScreen();
    expect(info.getByRole('link', { name: 'Report Morning Psalms' })).toBeOnTheScreen();
    expect(info.queryByRole('button', { name: 'Delete group' })).toBeNull();
    await fireEvent.press(info.getByRole('button', { name: 'Leave group' }));
    await expectDialog(
      'Leave Morning Psalms?',
      'You’ll stop seeing its conversation. Your posts stay.',
    );
    await answerDialog('Leave');
    await waitFor(() => expect(rpcCalls('leave_group')).toEqual([{ p_group_id: GROUP.id }]));
    expect(await screen.findByTestId('groups-screen')).toBeOnTheScreen();
  });

  it('shows the owner the group’s settings and asks them to hand over before leaving', async () => {
    myRole = 'owner';
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    expect(
      await screen.findByRole('button', { name: 'Edit name and description' }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Ask for a password' })).toBeOnTheScreen();
    expect(screen.getByTestId('group-leave-note')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Leave group' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'Report Morning Psalms' })).toBeNull();
  });

  it('lets the last member leave, which deletes the group', async () => {
    myRole = 'owner';
    members = [{ user_id: ME, display_name: 'Alice', role: 'owner' }];
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    await screen.findByRole('button', { name: 'Alice (you). Owner' });
    await fireEvent.press(screen.getByRole('button', { name: 'Leave group' }));
    await expectDialog(
      'Leave Morning Psalms?',
      'You’re the only member, so leaving deletes the group and its conversation.',
    );
  });

  it('deletes the group after confirming', async () => {
    myRole = 'owner';
    fake.rpcResults.delete_group = { data: null, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    await fireEvent.press(await screen.findByRole('button', { name: 'Delete group' }));
    await answerDialog('Delete');
    await waitFor(() => expect(rpcCalls('delete_group')).toEqual([{ p_group_id: GROUP.id }]));
    // Back to the Groups tab, even though the group (and this screen's reason to exist) is gone.
    expect(await screen.findByTestId('groups-screen')).toBeOnTheScreen();
  });

  it('explains when the server says the owner must hand over first', async () => {
    fake.rpcResults.leave_group = { data: null, error: serverError('OWNER_MUST_TRANSFER') };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    await fireEvent.press(await screen.findByRole('button', { name: 'Leave group' }));
    await answerDialog('Leave');
    expect(
      await screen.findByText(
        'You started this group. Make another member the owner before you leave.',
      ),
    ).toBeOnTheScreen();
  });
});

describe('Lou’s updates (6.1l)', () => {
  beforeEach(() => {
    groupExtra = {
      name: "Lou's updates",
      description: 'Updates by Lucien Fortier',
      member_count: 1240,
      everyone: true,
    };
    // Only the posters and the person come back (the server hides everyone else).
    members = [
      { user_id: BOB, display_name: 'Lucien Fortier', role: 'member' },
      { user_id: ME, display_name: 'Alice', role: 'member' },
    ];
    posts = [
      row({
        id: ID(31),
        author_id: BOB,
        body: 'Welcome to Grow365. Thank you for reading with us.',
        created_at: '2026-11-30T11:50:00+00:00',
      }),
    ];
  });

  it('is read only for a member: one feed of updates, no tabs, today card, prompt or replies', async () => {
    await openHome();
    expect(screen.getByRole('header', { name: "Lou's updates" })).toBeOnTheScreen();
    expect(screen.getByText('Updates by Lucien Fortier')).toBeOnTheScreen();
    expect(screen.getByText('Everyone’s in this group')).toBeOnTheScreen();
    expect(
      screen.getByText('Welcome to Grow365. Thank you for reading with us.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Lucien Fortier')).toBeOnTheScreen();
    for (const id of ['group-tabs', 'group-today', 'group-write', 'group-members-faces']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(screen.queryByTestId('feed-post-0-reply')).toBeNull();
    // Report and Block stay, as wherever group content appears.
    expect(screen.getByTestId('feed-post-0-more')).toBeOnTheScreen();
    await waitFor(() =>
      expect(rpcCalls('mark_group_read')).toContainEqual({
        p_group_id: GROUP.id,
        p_tab: 'discussion',
      }),
    );
  });

  it('draws a full seam between every update, even from the same poster (2026-12-16)', async () => {
    posts = [
      row({
        id: ID(31),
        author_id: BOB,
        body: 'Update one',
        created_at: '2026-11-30T11:50:00+00:00',
      }),
      row({
        id: ID(32),
        author_id: BOB,
        body: 'Update two',
        created_at: '2026-11-30T10:00:00+00:00',
      }),
      row({
        id: ID(33),
        author_id: BOB,
        body: 'Update three',
        created_at: '2026-11-30T09:00:00+00:00',
      }),
    ];
    await openHome();
    await screen.findByText('Update three');
    // Three updates by one poster on one day: a line between each, nothing else.
    const seams = screen.getAllByTestId(/^feed-seam-(line|day)$/, { includeHiddenElements: true });
    expect(seams.map((seam) => seam.props.testID)).toEqual(['feed-seam-line', 'feed-seam-line']);
  });

  it('gives its posters the prompt to post an update', async () => {
    poster = true;
    await openHome();
    const prompt = await screen.findByRole('button', { name: 'Post an update for everyone' });
    expect(screen.getByText('Everyone’s in this group. You can post updates.')).toBeOnTheScreen();
    await fireEvent.press(prompt);
    await waitFor(() => expect(screen).toHavePathname(`/groups/compose/${GROUP.id}`));
    expect(screen).toHaveSearchParams({ id: GROUP.id, kind: 'message' });
  });

  it('says when there are no updates yet', async () => {
    posts = [];
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${GROUP.id}` });
    expect(await screen.findByText('No updates yet')).toBeOnTheScreen();
    expect(screen.getByText('They’ll appear here as soon as they’re posted.')).toBeOnTheScreen();
  });

  describe('“Did its today” (2026-12-15)', () => {
    const week = (totals: number[]) => ({
      data: totals.map((total, i) => ({
        day: `2026-11-${24 + i}`,
        total,
        is_today: i === totals.length - 1,
      })),
      error: null,
    });

    it('shows how many people put a study into practice today, the week and “Live”', async () => {
      fake.rpcResults.practice_totals = week([3, 5, 0, 8, 2, 4, 12]);
      await openHome();
      expect(await screen.findByLabelText(/^12 Did its today\./)).toBeOnTheScreen();
      expect(screen.getByText('people put a study into practice today')).toBeOnTheScreen();
      expect(screen.getByText('34 this week')).toBeOnTheScreen();
      expect(screen.getByRole('header', { name: 'Did its today' })).toBeOnTheScreen();
      expect(
        screen.getByLabelText(
          'Last 7 days: Tuesday 3, Wednesday 5, Thursday 0, Friday 8, Saturday 2, Sunday 4, today 12',
        ),
      ).toBeOnTheScreen();
      expect(await screen.findByLabelText('Live: updates as people say Did it')).toBeOnTheScreen();
      expect(fake.channels).toHaveBeenCalledWith(`practice-totals:${ME}`);
    });

    it('moves live as anyone’s “Did it” lands, with a “+” for the ones that arrived', async () => {
      fake.rpcResults.practice_totals = week([3, 5, 0, 8, 2, 4, 12]);
      await openHome();
      await screen.findByLabelText(/^12 Did its today\./);
      await act(async () =>
        fake.realtime.emit('practice_day_totals', { day: '2026-11-30', total: 15 }),
      );
      expect(await screen.findByLabelText(/^15 Did its today\./)).toBeOnTheScreen();
      // Hidden from screen readers, who hear the new total instead.
      expect(screen.getByText('+3', { includeHiddenElements: true })).toBeOnTheScreen();
      expect(screen.getByText('37 this week')).toBeOnTheScreen();
      expect(screen.getByLabelText(/today 15$/)).toBeOnTheScreen();
      // Someone already on tomorrow (UTC+14) changes nothing here; an earlier day's bar moves.
      await act(async () =>
        fake.realtime.emit('practice_day_totals', { day: '2026-12-01', total: 4 }),
      );
      await act(async () =>
        fake.realtime.emit('practice_day_totals', { day: '2026-11-29', total: 3 }),
      );
      expect(await screen.findByText('36 this week')).toBeOnTheScreen();
      expect(screen.getByLabelText(/^15 Did its today\./)).toBeOnTheScreen();
      // Junk from the wire is ignored.
      await act(async () => fake.realtime.emit('practice_day_totals', { day: 'today', total: -1 }));
      expect(screen.getByLabelText(/^15 Did its today\./)).toBeOnTheScreen();
    });

    it('“Add yours” opens today’s study; leaving the page stops listening', async () => {
      await openHome();
      expect(await screen.findByText('Nobody yet today. Be the first.')).toBeOnTheScreen();
      expect(screen.getByText('0 this week')).toBeOnTheScreen();
      await fireEvent.press(
        await screen.findByRole('button', { name: 'Add yours: open today’s study' }),
      );
      expect(screen).toHavePathname(`/study/${STUDY}`);
      await waitFor(() =>
        expect(fake.removeChannel).toHaveBeenCalledWith(
          expect.objectContaining({ name: `practice-totals:${ME}` }),
        ),
      );
    });

    it('says “You’re one of them” once the reader’s own is in', async () => {
      fake.rpcResults.practice_status = {
        data: [{ practice_count: 4, done_today: true, today_study_id: STUDY }],
        error: null,
      };
      fake.rpcResults.practice_totals = week([0, 0, 0, 0, 0, 0, 1]);
      await openHome();
      expect(await screen.findByText('You’re one of them')).toBeOnTheScreen();
      expect(screen.getByText('person put a study into practice today')).toBeOnTheScreen();
      expect(screen.queryByTestId('did-its-add')).toBeNull();
    });

    it('says when it’s offline, and tries again', async () => {
      fake.rpcResults.practice_totals = { data: null, error: OFFLINE };
      await openHome();
      expect(
        await screen.findByText('You’re offline. Today’s count will show when you’re back.'),
      ).toBeOnTheScreen();
      fake.rpcResults.practice_totals = week([0, 0, 0, 0, 0, 0, 2]);
      await fireEvent.press(screen.getByRole('button', { name: 'Try again to get today’s count' }));
      expect(await screen.findByLabelText(/^2 Did its today\./)).toBeOnTheScreen();
    });

    it('says when the server couldn’t give it (after one more try)', async () => {
      fake.rpcResults.practice_totals = { data: null, error: { message: 'boom', code: 'XX000' } };
      await openHome();
      expect(
        await screen.findByText('We couldn’t get today’s count.', {}, { timeout: 4000 }),
      ).toBeOnTheScreen();
      expect(rpcCalls('practice_totals').length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('links in updates (2026-12-15)', () => {
    const VIDEO = 'jNQXAC9IVRw';
    const savedPreview = (row: Record<string, unknown> | null) => {
      fake.selectResults.link_previews = () => ({ data: row ? [row] : [], error: null });
    };

    it('a YouTube link plays in the update, and goes full screen from the same moment', async () => {
      posts[0] = { ...posts[0], body: `Our Easter message https://youtu.be/${VIDEO}` };
      savedPreview({
        url: `https://youtu.be/${VIDEO}`,
        kind: 'video',
        title: 'He is risen',
        description: 'Grow Ministries',
        image_url: `https://i.ytimg.com/vi/${VIDEO}/hqdefault.jpg`,
        site_name: 'YouTube',
      });
      await openHome();
      expect(await screen.findByText('He is risen')).toBeOnTheScreen();
      expect(screen.getByText('YouTube · Grow Ministries')).toBeOnTheScreen();
      // The card shows the link, so the words don't repeat it.
      expect(screen.getByTestId('feed-post-0-text')).toHaveTextContent('Our Easter message', {
        exact: true,
      });
      expect(screen.queryByTestId('feed-post-0-video-player')).toBeNull();

      await fireEvent.press(screen.getByRole('button', { name: 'Play video: He is risen' }));
      const player = await screen.findByTestId('feed-post-0-video-player');
      expect(player.props.source.html).toContain(`videoId:"${VIDEO}"`);
      expect(player.props.source.baseUrl).toMatch(/^https:\/\/[a-z0-9.]+\/$/);
      expect(player.props.mediaPlaybackRequiresUserAction).toBe(false);
      // The player reports where it is; full screen carries on from there.
      await act(async () => {
        player.props.onMessage({ nativeEvent: { data: '{"type":"time","seconds":37}' } });
      });
      await fireEvent.press(screen.getByRole('button', { name: 'Watch full screen' }));
      await waitFor(() => expect(screen).toHavePathname(`/video/${VIDEO}`));
      expect(screen).toHaveSearchParams({ id: VIDEO, t: '37', title: 'He is risen' });
      const full = await screen.findByTestId('video-player');
      expect(full.props.source.html).toContain('start:37');
      expect(screen.getByRole('header', { name: 'He is risen' })).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'Close video' }));
      await waitFor(() => expect(screen).toHavePathname(`/groups/${GROUP.id}`));
    });

    it('a video YouTube won’t play here offers YouTube instead', async () => {
      posts[0] = { ...posts[0], body: `https://www.youtube.com/watch?v=${VIDEO}` };
      savedPreview(null);
      await openHome();
      await fireEvent.press(await screen.findByRole('button', { name: 'Play video' }));
      const player = await screen.findByTestId('feed-post-0-video-player');
      await act(async () => {
        player.props.onMessage({ nativeEvent: { data: '{"type":"error","code":150}' } });
      });
      expect(await screen.findByText('This video can’t play in the app.')).toBeOnTheScreen();
      expect(screen.getByRole('link', { name: 'Watch on YouTube' })).toBeOnTheScreen();
      // A post that was only the link has no words left to show.
      expect(screen.queryByTestId('feed-post-0-text')).toBeNull();
    });

    it('only one video plays at a time', async () => {
      posts = [
        row({
          id: ID(31),
          author_id: BOB,
          body: `https://youtu.be/${VIDEO}`,
          created_at: '2026-11-30T11:50:00+00:00',
        }),
        row({
          id: ID(32),
          author_id: BOB,
          body: 'https://youtu.be/dQw4w9WgXcQ',
          created_at: '2026-11-30T10:00:00+00:00',
        }),
      ];
      savedPreview(null);
      await openHome();
      await fireEvent.press(
        within(screen.getByTestId('feed-post-0')).getByRole('button', { name: 'Play video' }),
      );
      expect(await screen.findByTestId('feed-post-0-video-player')).toBeOnTheScreen();
      await fireEvent.press(
        within(screen.getByTestId('feed-post-1')).getByRole('button', { name: 'Play video' }),
      );
      expect(await screen.findByTestId('feed-post-1-video-player')).toBeOnTheScreen();
      expect(screen.queryByTestId('feed-post-0-video-player')).toBeNull();
    });

    describe('Facebook videos and reels (2026-12-15)', () => {
      const SHARE = 'https://www.facebook.com/share/r/1CpdAsbuF9/';
      const FB_ID = '1524370369546414';
      const reel = (extra: Record<string, unknown> = {}) => ({
        url: SHARE,
        kind: 'video',
        title: 'Israel expected a warrior.',
        description: null,
        image_url: 'https://scontent.example.fbcdn.net/poster.jpg',
        site_name: 'Facebook',
        facebook_video_id: FB_ID,
        video_aspect: 0.5625,
        ...extra,
      });

      it('a Facebook reel plays in the update, in Facebook’s own player', async () => {
        posts[0] = { ...posts[0], body: `Watch this ${SHARE}` };
        savedPreview(reel());
        await openHome();
        expect(await screen.findByText('Israel expected a warrior.')).toBeOnTheScreen();
        expect(screen.getByText('Facebook · Reel')).toBeOnTheScreen();
        // The card shows the link, so the words don't repeat it.
        expect(screen.getByTestId('feed-post-0-text')).toHaveTextContent('Watch this', {
          exact: true,
        });
        expect(screen.queryByTestId('feed-post-0-video-player')).toBeNull();

        await fireEvent.press(
          screen.getByRole('button', { name: 'Play video: Israel expected a warrior.' }),
        );
        const player = await screen.findByTestId('feed-post-0-video-player');
        const uri: string = player.props.source.uri;
        expect(
          uri.startsWith(
            `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
              `https://www.facebook.com/watch/?v=${FB_ID}`,
            )}&`,
          ),
        ).toBe(true);
        // Facebook ignores autoplay: the app starts the video (with sound) once it's there.
        expect(player.props.injectedJavaScript).toContain('video.play()');
        expect(player.props.mediaPlaybackRequiresUserAction).toBe(false);
        expect(player.props.scalesPageToFit).toBe(false);
        expect(player.props.injectedJavaScriptBeforeContentLoaded).toContain('width=device-width');
        expect(player.props.incognito).toBe(true);
        expect(player.props.onMessage).toBeUndefined();
        // Taps on Facebook's name or logo leave the app; the player's own frames load inside.
        const go = (url: string, isTopFrame: boolean) =>
          player.props.onShouldStartLoadWithRequest({ url, isTopFrame });
        const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
        expect(go(uri, true)).toBe(true);
        expect(go('https://www.facebook.com/plugins/video.php?x', false)).toBe(true);
        expect(go('https://www.facebook.com/desiringGod', true)).toBe(false);
        expect(openURL).toHaveBeenCalledWith('https://www.facebook.com/desiringGod');
        expect(go('intent://evil', true)).toBe(false);
      });

      it('“Watch on Facebook” opens the link in Facebook and stops the video', async () => {
        posts[0] = { ...posts[0], body: SHARE };
        savedPreview(reel());
        const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
        await openHome();
        await fireEvent.press(
          await screen.findByRole('button', { name: 'Play video: Israel expected a warrior.' }),
        );
        expect(await screen.findByTestId('feed-post-0-video-player')).toBeOnTheScreen();
        await fireEvent.press(screen.getByRole('link', { name: 'Watch on Facebook' }));
        expect(openURL).toHaveBeenCalledWith(SHARE);
        await waitFor(() => expect(screen.queryByTestId('feed-post-0-video-player')).toBeNull());
        // A post that was only the link has no words left to show.
        expect(screen.queryByTestId('feed-post-0-text')).toBeNull();
      });

      it('a wide video says so; with no picture saved, the card shows its own poster', async () => {
        posts[0] = { ...posts[0], body: SHARE };
        savedPreview(reel({ title: null, image_url: null, video_aspect: 16 / 9 }));
        await openHome();
        expect(await screen.findByText('Facebook · Video')).toBeOnTheScreen();
        expect(
          screen.getByTestId('feed-post-0-video-poster', { includeHiddenElements: true }),
        ).toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Play Facebook video' })).toBeOnTheScreen();
      });

      it('a Facebook link saved without a video (private, removed) is an ordinary card', async () => {
        posts[0] = { ...posts[0], body: SHARE };
        savedPreview(reel({ kind: 'page', facebook_video_id: null, video_aspect: null }));
        await openHome();
        expect(
          await screen.findByRole('link', {
            name: 'Open Israel expected a warrior., from facebook.com',
          }),
        ).toBeOnTheScreen();
        expect(screen.queryByTestId('feed-post-0-video')).toBeNull();
      });

      it('a poster writing a Facebook link sees the video as it will be', async () => {
        poster = true;
        fake.functions.invoke.mockImplementation(async (_name, options) => ({
          data: {
            preview: {
              url: (options?.body as { url: string }).url,
              kind: 'video',
              title: 'Israel expected a warrior.',
              description: null,
              imageUrl: null,
              siteName: 'Facebook',
              facebookVideoId: FB_ID,
              videoAspect: 0.5625,
            },
          },
          error: null,
        }));
        await renderRouter(APP_ROUTES, { initialUrl: `/groups/compose/${GROUP.id}` });
        await fireEvent.changeText(await screen.findByTestId('compose-body'), `Watch ${SHARE}`);
        expect(
          await screen.findByTestId('compose-url-video', {}, { timeout: 3000 }),
        ).toBeOnTheScreen();
        expect(screen.getByText('Facebook · Reel')).toBeOnTheScreen();
        expect(fake.functions.invoke).toHaveBeenCalledWith('link-preview', {
          method: 'POST',
          body: { url: SHARE },
        });
      });
    });

    describe('Clapper videos (2026-12-15)', () => {
      const CLAPPER =
        'https://www.clapperapp.com/video/b4JopkxYn30zgQKm?m=co&fbclid=IwY2&is_invite=1&r=KjJ5qmbNJp&c=sh';
      const FILE =
        'https://d-1.myclapper.com/watermark_video_aws/KjJ5qmbNJp/04ec8eec-8020-11ec-b38b-0242ac110002.mp4';
      const POSTER =
        'https://v13.myclapper.com/cdn-cgi/image/width=720,quality=90/video_cover_aws/a.jpg';
      const clip = (extra: Record<string, unknown> = {}) => ({
        url: CLAPPER,
        kind: 'video',
        title: 'Grow365 Bible study from Genesis 41',
        description: null,
        image_url: POSTER,
        site_name: 'Clapper',
        facebook_video_id: null,
        clapper_video_url: FILE,
        video_aspect: 375 / 666,
        ...extra,
      });

      it('a Clapper video plays in the update, from Clapper’s own file', async () => {
        posts[0] = { ...posts[0], body: `Genesis 41 ${CLAPPER}` };
        savedPreview(clip());
        await openHome();
        expect(await screen.findByText('Grow365 Bible study from Genesis 41')).toBeOnTheScreen();
        expect(screen.getByText('Clapper · Video')).toBeOnTheScreen();
        expect(screen.getByTestId('feed-post-0-text')).toHaveTextContent('Genesis 41', {
          exact: true,
        });
        expect(screen.queryByTestId('feed-post-0-video-player')).toBeNull();

        await fireEvent.press(
          screen.getByRole('button', { name: 'Play video: Grow365 Bible study from Genesis 41' }),
        );
        const player = await screen.findByTestId('feed-post-0-video-player');
        const html: string = player.props.source.html;
        expect(html).toContain(`<video src="${FILE}" poster="${POSTER}"`);
        expect(html).toContain('playsinline');
        // The tap on the card was the tap to play: it starts at once, with sound.
        expect(html).toContain('v.play()');
        expect(player.props.mediaPlaybackRequiresUserAction).toBe(false);
        expect(player.props.allowsFullscreenVideo).toBe(true);
        expect(player.props.incognito).toBe(true);
        expect(player.props.onMessage).toBeUndefined();
        // The page is ours; nothing in it may take the view anywhere else.
        const go = (url: string, isTopFrame: boolean) =>
          player.props.onShouldStartLoadWithRequest({ url, isTopFrame });
        expect(go(player.props.source.baseUrl, true)).toBe(true);
        expect(go('intent://evil', true)).toBe(false);
      });

      it('“Watch on Clapper” opens the link in Clapper and stops the video', async () => {
        posts[0] = { ...posts[0], body: CLAPPER };
        savedPreview(clip());
        const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
        await openHome();
        await fireEvent.press(
          await screen.findByRole('button', {
            name: 'Play video: Grow365 Bible study from Genesis 41',
          }),
        );
        expect(await screen.findByTestId('feed-post-0-video-player')).toBeOnTheScreen();
        await fireEvent.press(screen.getByRole('link', { name: 'Watch on Clapper' }));
        expect(openURL).toHaveBeenCalledWith(CLAPPER);
        await waitFor(() => expect(screen.queryByTestId('feed-post-0-video-player')).toBeNull());
      });

      it('a saved file that isn’t Clapper’s own .mp4 is never played: an ordinary card', async () => {
        posts[0] = { ...posts[0], body: CLAPPER };
        savedPreview(clip({ clapper_video_url: 'https://evil.example.com/a.mp4' }));
        await openHome();
        expect(
          await screen.findByRole('link', {
            name: 'Open Grow365 Bible study from Genesis 41, from clapperapp.com',
          }),
        ).toBeOnTheScreen();
        expect(screen.queryByTestId('feed-post-0-video')).toBeNull();
      });

      it('a poster writing a Clapper link sees the video as it will be', async () => {
        poster = true;
        fake.functions.invoke.mockImplementation(async (_name, options) => ({
          data: {
            preview: {
              url: (options?.body as { url: string }).url,
              kind: 'video',
              title: 'Grow365 Bible study from Genesis 41',
              description: null,
              imageUrl: POSTER,
              siteName: 'Clapper',
              clapperVideoUrl: FILE,
              videoAspect: 375 / 666,
            },
          },
          error: null,
        }));
        await renderRouter(APP_ROUTES, { initialUrl: `/groups/compose/${GROUP.id}` });
        await fireEvent.changeText(await screen.findByTestId('compose-body'), `Watch ${CLAPPER}`);
        expect(
          await screen.findByTestId('compose-url-video', {}, { timeout: 3000 }),
        ).toBeOnTheScreen();
        expect(screen.getByText('Clapper · Video')).toBeOnTheScreen();
      });

      it('the poster’s phone reads Clapper’s page and sends what it says with the link', async () => {
        // Clapper's site refuses the server (403) but answers phones (2026-12-15).
        poster = true;
        const page = `<head><meta property="og:title" content="Genesis 41 - Clapper">
<meta property="og:video:secure_url" content="${FILE}">
<meta property="og:video:width" content="375"><meta property="og:video:height" content="666">
<meta property="og:image" content="${POSTER}"></head>`;
        const pageFetch = jest
          .spyOn(global, 'fetch')
          .mockResolvedValue(new Response(page, { status: 200 }));
        fake.functions.invoke.mockResolvedValue({ data: { preview: null }, error: null });
        await renderRouter(APP_ROUTES, { initialUrl: `/groups/compose/${GROUP.id}` });
        await fireEvent.changeText(await screen.findByTestId('compose-body'), `Watch ${CLAPPER}`);
        await waitFor(() => expect(fake.functions.invoke).toHaveBeenCalled(), { timeout: 3000 });
        expect(pageFetch).toHaveBeenCalledWith(
          'https://www.clapperapp.com/video/b4JopkxYn30zgQKm',
          expect.anything(),
        );
        expect(fake.functions.invoke).toHaveBeenCalledWith('link-preview', {
          method: 'POST',
          body: {
            url: CLAPPER,
            clapper: {
              file: FILE,
              poster: POSTER,
              title: 'Genesis 41 - Clapper',
              width: 375,
              height: 666,
            },
          },
        });
      });

      it('when Clapper’s page can’t be read on the phone, the link goes alone', async () => {
        poster = true;
        jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('Network request failed'));
        fake.functions.invoke.mockResolvedValue({ data: { preview: null }, error: null });
        await renderRouter(APP_ROUTES, { initialUrl: `/groups/compose/${GROUP.id}` });
        await fireEvent.changeText(await screen.findByTestId('compose-body'), `Watch ${CLAPPER}`);
        await waitFor(
          () =>
            expect(fake.functions.invoke).toHaveBeenCalledWith('link-preview', {
              method: 'POST',
              body: { url: CLAPPER },
            }),
          { timeout: 3000 },
        );
        expect(await screen.findByTestId('compose-url-note')).toHaveTextContent(
          'This page has no preview. The link will still work.',
        );
      });
    });

    describe('Instagram videos (2026-12-15)', () => {
      const INSTAGRAM = 'https://www.instagram.com/share/GI4NGLnCP';
      const CODE = 'CVyZ5ZOhCYI';
      const POSTER = 'https://instagram.fsyd15-2.fna.fbcdn.net/v/t51.71878-15/628884989_n.jpg?x=1';
      const reel = (extra: Record<string, unknown> = {}) => ({
        url: INSTAGRAM,
        kind: 'video',
        title: 'Today’s Bible study from Acts 28',
        description: null,
        image_url: POSTER,
        site_name: 'Instagram',
        facebook_video_id: null,
        clapper_video_url: null,
        instagram_code: CODE,
        video_aspect: 720 / 1280,
        ...extra,
      });

      it('an Instagram reel plays in the update, in Instagram’s own embed', async () => {
        posts[0] = { ...posts[0], body: `Acts 28 ${INSTAGRAM}` };
        savedPreview(reel());
        await openHome();
        expect(await screen.findByText('Today’s Bible study from Acts 28')).toBeOnTheScreen();
        expect(screen.getByText('Instagram · Reel')).toBeOnTheScreen();
        expect(screen.getByTestId('feed-post-0-text')).toHaveTextContent('Acts 28', {
          exact: true,
        });
        expect(screen.queryByTestId('feed-post-0-video-player')).toBeNull();

        await fireEvent.press(
          screen.getByRole('button', { name: 'Play video: Today’s Bible study from Acts 28' }),
        );
        const player = await screen.findByTestId('feed-post-0-video-player');
        const embed = `https://www.instagram.com/p/${CODE}/embed/`;
        expect(player.props.source).toEqual({ uri: embed });
        // The tap on the card was the tap to play: it starts at once, with sound.
        expect(player.props.injectedJavaScript).toContain('video.play()');
        expect(player.props.injectedJavaScriptBeforeContentLoaded).toContain('width=device-width');
        expect(player.props.mediaPlaybackRequiresUserAction).toBe(false);
        expect(player.props.allowsFullscreenVideo).toBe(true);
        expect(player.props.incognito).toBe(true);
        expect(player.props.onMessage).toBeUndefined();
        // Instagram's links open outside the app; the view itself never leaves the embed.
        const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
        const go = (url: string, isTopFrame: boolean) =>
          player.props.onShouldStartLoadWithRequest({ url, isTopFrame });
        expect(go(embed, true)).toBe(true);
        expect(go('https://www.instagram.com/grow365net/', true)).toBe(false);
        expect(openURL).toHaveBeenCalledWith('https://www.instagram.com/grow365net/');
        expect(go('intent://evil', true)).toBe(false);
      });

      it('“Watch on Instagram” opens the link in Instagram and stops the video', async () => {
        posts[0] = { ...posts[0], body: INSTAGRAM };
        savedPreview(reel());
        const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
        await openHome();
        await fireEvent.press(
          await screen.findByRole('button', {
            name: 'Play video: Today’s Bible study from Acts 28',
          }),
        );
        expect(await screen.findByTestId('feed-post-0-video-player')).toBeOnTheScreen();
        await fireEvent.press(screen.getByRole('link', { name: 'Watch on Instagram' }));
        expect(openURL).toHaveBeenCalledWith(INSTAGRAM);
        await waitFor(() => expect(screen.queryByTestId('feed-post-0-video-player')).toBeNull());
      });

      it('a wide Instagram video says Video, not Reel', async () => {
        posts[0] = { ...posts[0], body: INSTAGRAM };
        savedPreview(reel({ video_aspect: 16 / 9 }));
        await openHome();
        expect(await screen.findByText('Instagram · Video')).toBeOnTheScreen();
      });

      it('a saved code that isn’t a post code is never played: an ordinary card', async () => {
        posts[0] = { ...posts[0], body: INSTAGRAM };
        savedPreview(reel({ instagram_code: 'a/../../evil' }));
        await openHome();
        expect(
          await screen.findByRole('link', {
            name: 'Open Today’s Bible study from Acts 28, from instagram.com',
          }),
        ).toBeOnTheScreen();
        expect(screen.queryByTestId('feed-post-0-video')).toBeNull();
      });

      it('in the feed, a video starts on its own, with sound, as it scrolls into view', async () => {
        posts[0] = { ...posts[0], body: `Acts 28 ${INSTAGRAM}` };
        savedPreview(reel());
        await openHome();
        expect(await screen.findByText('Today’s Bible study from Acts 28')).toBeOnTheScreen();
        expect(screen.queryByTestId('feed-post-0-video-player')).toBeNull();

        // The feed reports the post in view (FlatList's viewability, which Jest doesn't lay out).
        await act(async () => useVideoStore.getState().setVisible([posts[0].id], true));
        const player = await screen.findByTestId('feed-post-0-video-player');
        // The same start as a tap: with sound (the human's choice), nothing to turn on.
        expect(player.props.injectedJavaScript).toContain('video.muted = false');
        expect(player.props.injectedJavaScript).not.toContain('video.muted = true');
        expect(player.props.mediaPlaybackRequiresUserAction).toBe(false);
        expect(screen.queryByRole('button', { name: /sound/i })).toBeNull();

        // Scrolled away: it stops.
        await act(async () => useVideoStore.getState().setVisible(['someone-else'], true));
        await waitFor(() => expect(screen.queryByTestId('feed-post-0-video-player')).toBeNull());
      });

      it('with Reduce Motion nothing starts on its own', async () => {
        posts[0] = { ...posts[0], body: INSTAGRAM };
        savedPreview(reel());
        await openHome();
        expect(await screen.findByText('Today’s Bible study from Acts 28')).toBeOnTheScreen();
        await act(async () => useVideoStore.getState().setVisible([posts[0].id], false));
        expect(screen.queryByTestId('feed-post-0-video-player')).toBeNull();
        // A tap plays it, with sound.
        await fireEvent.press(
          screen.getByRole('button', { name: 'Play video: Today’s Bible study from Acts 28' }),
        );
        const player = await screen.findByTestId('feed-post-0-video-player');
        expect(player.props.injectedJavaScript).toContain('video.muted = false');
      });

      it('in the feed, a YouTube video that starts on its own plays with sound', async () => {
        posts[0] = { ...posts[0], body: `Our Easter message https://youtu.be/${VIDEO}` };
        savedPreview(null);
        await openHome();
        await screen.findByTestId('feed-post-0-video');
        await act(async () => useVideoStore.getState().setVisible([posts[0].id], true));
        const player = await screen.findByTestId('feed-post-0-video-player');
        const html = (player.props.source as { html: string }).html;
        expect(html).toContain('autoplay:1');
        expect(html).not.toMatch(/mute/i);
      });

      it('a poster writing an Instagram link sees the reel as it will be', async () => {
        poster = true;
        fake.functions.invoke.mockImplementation(async (_name, options) => ({
          data: {
            preview: {
              url: (options?.body as { url: string }).url,
              kind: 'video',
              title: 'Today’s Bible study from Acts 28',
              description: null,
              imageUrl: POSTER,
              siteName: 'Instagram',
              instagramCode: CODE,
              videoAspect: 720 / 1280,
            },
          },
          error: null,
        }));
        await renderRouter(APP_ROUTES, { initialUrl: `/groups/compose/${GROUP.id}` });
        await fireEvent.changeText(await screen.findByTestId('compose-body'), `Watch ${INSTAGRAM}`);
        expect(
          await screen.findByTestId('compose-url-video', {}, { timeout: 3000 }),
        ).toBeOnTheScreen();
        expect(screen.getByText('Instagram · Reel')).toBeOnTheScreen();
        // The server reads Instagram itself: the link goes alone.
        expect(fake.functions.invoke).toHaveBeenCalledWith('link-preview', {
          method: 'POST',
          body: { url: INSTAGRAM },
        });
      });
    });

    it('a link to a page shows its saved preview; a tap opens it in the app', async () => {
      posts[0] = { ...posts[0], body: 'This Sunday: https://example.org/easter' };
      savedPreview({
        url: 'https://example.org/easter',
        kind: 'page',
        title: 'Easter at Grow',
        description: 'Join us at 10.',
        image_url: 'https://example.org/e.jpg',
        site_name: 'Grow Ministries',
      });
      await openHome();
      const card = await screen.findByRole('link', {
        name: 'Open Easter at Grow, from example.org',
      });
      expect(screen.getByText('Join us at 10.')).toBeOnTheScreen();
      expect(screen.getByText('Grow Ministries')).toBeOnTheScreen();
      expect(screen.getByTestId('feed-post-0-text')).toHaveTextContent('This Sunday:', {
        exact: true,
      });
      await fireEvent.press(card);
      expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://example.org/easter');
    });

    it('without a saved preview the link stays in the words, tappable', async () => {
      posts[0] = { ...posts[0], body: 'This Sunday: https://example.org/easter, all welcome.' };
      savedPreview(null);
      await openHome();
      const link = await screen.findByRole('link', { name: 'Link to example.org' });
      expect(link).toHaveTextContent('example.org/easter');
      expect(screen.queryByTestId('feed-post-0-preview')).toBeNull();
      await fireEvent.press(link);
      expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://example.org/easter');
    });

    it('a poster sees how a link will look while writing (the server reads the page)', async () => {
      poster = true;
      fake.functions.invoke.mockImplementation(async (_name, options) => ({
        data: {
          preview: {
            url: (options?.body as { url: string }).url,
            kind: 'page',
            title: 'Easter at Grow',
            description: null,
            imageUrl: null,
            siteName: 'Grow Ministries',
          },
        },
        error: null,
      }));
      await renderRouter(APP_ROUTES, { initialUrl: `/groups/compose/${GROUP.id}` });
      await fireEvent.changeText(
        await screen.findByTestId('compose-body'),
        'This Sunday: https://example.org/easter',
      );
      expect(
        await screen.findByRole(
          'link',
          { name: 'Open Easter at Grow, from example.org' },
          { timeout: 3000 },
        ),
      ).toBeOnTheScreen();
      expect(fake.functions.invoke).toHaveBeenCalledWith('link-preview', {
        method: 'POST',
        body: { url: 'https://example.org/easter' },
      });
      // A YouTube link shows its video.
      await fireEvent.changeText(
        screen.getByTestId('compose-body'),
        `Watch https://youtu.be/${VIDEO}`,
      );
      expect(
        await screen.findByTestId('compose-url-video', {}, { timeout: 3000 }),
      ).toBeOnTheScreen();
    });

    it('says when a page has no preview, or it couldn’t be read', async () => {
      poster = true;
      fake.functions.invoke.mockResolvedValueOnce({ data: { preview: null }, error: null });
      await renderRouter(APP_ROUTES, { initialUrl: `/groups/compose/${GROUP.id}` });
      await fireEvent.changeText(
        await screen.findByTestId('compose-body'),
        'https://example.org/plain',
      );
      expect(
        await screen.findByText(
          'This page has no preview. The link will still work.',
          {},
          { timeout: 3000 },
        ),
      ).toBeOnTheScreen();
      fake.functions.invoke.mockResolvedValueOnce({ data: null, error: new Error('offline') });
      await fireEvent.changeText(screen.getByTestId('compose-body'), 'https://example.org/other');
      expect(
        await screen.findByText(
          'We couldn’t get a preview. The link will still work.',
          {},
          { timeout: 3000 },
        ),
      ).toBeOnTheScreen();
    });
  });

  it('has a Group info with mute and Report group, but no members, leaving or settings', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });
    expect(await screen.findByRole('switch', { name: 'Mute notifications' })).toBeOnTheScreen();
    expect(screen.getByTestId('group-report')).toBeOnTheScreen();
    expect(screen.getByTestId('group-updates-note')).toHaveTextContent(
      'Everyone who uses Grow365 is in this group, so it can’t be left. You can mute it above.',
    );
    expect(screen.getByText('Everyone’s in this group')).toBeOnTheScreen();
    for (const id of [
      'group-members',
      'group-leave',
      'group-delete',
      'group-password',
      'group-invite',
      'group-practice-notify',
    ]) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(rpcCalls('group_members')).toEqual([]);
    // 6.1an: only the named editors change its details.
    expect(screen.queryByTestId('group-image-choose')).toBeNull();
    expect(screen.queryByTestId('group-edit')).toBeNull();
    expect(screen.queryByText('Group details')).toBeNull();
  });

  it('gives its named editors Group details: picture, name and description, nothing else (6.1an)', async () => {
    fake.rpcResults.can_edit_group_details = { data: true, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });

    expect(
      await screen.findByRole('button', { name: 'Add a picture for the group' }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Group details' })).toBeOnTheScreen();
    expect(rpcCalls('can_edit_group_details')).toEqual([{ p_group_id: GROUP.id }]);
    for (const id of [
      'group-members',
      'group-leave',
      'group-delete',
      'group-password',
      'group-invite',
    ]) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(screen.getByTestId('group-report')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Edit name and description' }));
    expect(await screen.findByTestId('edit-group-screen')).toBeOnTheScreen();
  });

  it('offers a named editor Change and Remove when it has a picture (6.1an)', async () => {
    fake.rpcResults.can_edit_group_details = { data: true, error: null };
    groupImage = `${GROUP.id}/00000000-0000-4000-8000-0000000000aa.jpg`;
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });

    expect(
      await screen.findByRole('button', { name: 'Change the group’s picture' }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Remove the group’s picture' })).toBeOnTheScreen();
  });

  it('shows no editing when the check fails (6.1an)', async () => {
    fake.rpcResults.can_edit_group_details = { data: null, error: OFFLINE };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${GROUP.id}` });

    expect(await screen.findByTestId('group-report')).toBeOnTheScreen();
    expect(screen.queryByTestId('group-image-choose')).toBeNull();
    expect(screen.queryByTestId('group-edit')).toBeNull();
  });
});

describe('seams between posts (2026-12-15)', () => {
  beforeEach(() => {
    posts = [
      row({
        id: ID(41),
        author_id: BOB,
        body: 'Second from Bob',
        created_at: '2026-11-30T11:50:00+00:00',
      }),
      row({
        id: ID(42),
        author_id: BOB,
        body: 'First from Bob',
        created_at: '2026-11-30T10:00:00+00:00',
      }),
      row({
        id: ID(43),
        author_id: CAROL,
        body: 'Carol, this morning',
        created_at: '2026-11-30T08:00:00+00:00',
      }),
      row({
        id: ID(44),
        author_id: ME,
        parent_id: ID(43),
        body: 'A reply',
        created_at: '2026-11-30T08:30:00+00:00',
      }),
      row({
        id: ID(45),
        author_id: BOB,
        parent_id: ID(43),
        body: 'Another reply',
        created_at: '2026-11-30T08:40:00+00:00',
      }),
      row({
        id: ID(46),
        author_id: CAROL,
        body: 'Carol, last night',
        created_at: '2026-11-29T21:00:00+00:00',
      }),
      row({
        id: ID(47),
        author_id: ME,
        body: 'From last week',
        created_at: '2026-11-24T09:00:00+00:00',
      }),
    ];
  });

  it('a line between every two posts, the same person’s too, and the day for an older one', async () => {
    await openHome();
    await screen.findByText('From last week');
    // Bob, Bob: a line (2026-12-16). Bob, Carol: a line. Carol (today), Carol (yesterday): the day.
    const seams = screen.getAllByTestId(/^feed-seam-(line|day)$/, { includeHiddenElements: true });
    expect(seams.map((seam) => seam.props.testID)).toEqual([
      'feed-seam-line',
      'feed-seam-line',
      'feed-seam-day',
      'feed-seam-day',
    ]);
    // The dot is the line's colour, not orange (2026-12-16).
    expect(
      screen.getAllByTestId('feed-seam-line-bead', { includeHiddenElements: true })[0],
    ).toHaveStyle({ backgroundColor: themes.light.colors.border });
    expect(screen.getAllByTestId('feed-seam-day', { includeHiddenElements: true })).toHaveLength(2);
    expect(screen.getByRole('header', { name: 'Yesterday' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Tuesday 24 November' })).toBeOnTheScreen();
    // Seams without words are hidden from screen readers; the days are headings.
    expect(screen.queryByRole('header', { name: '' })).toBeNull();
  });

  // 6.1y (the human, 2026-12-16): the dot is orange only while the post below it is new.
  describe('orange only for new posts (6.1y)', () => {
    const marksAt = (discussion: string) => ({
      data: [
        { tab: 'discussion', read_at: discussion },
        { tab: 'questions', read_at: '2026-11-20T08:00:00+00:00' },
        { tab: 'prayer', read_at: '2026-11-20T08:00:00+00:00' },
      ],
      error: null,
    });
    const bead = (id: string, at = 0) =>
      screen.getAllByTestId(`${id}-bead`, { includeHiddenElements: true })[at];
    const ORANGE = { backgroundColor: themes.light.colors.accent };
    const GREY = { backgroundColor: themes.light.colors.border };

    it('orange before each post new since the person last looked, grey before the rest', async () => {
      // Last looked at 08:35: Bob's two posts are new, and so is Carol's morning post, for Bob's
      // reply at 08:40 (the person's own reply at 08:30 doesn't count).
      fake.rpcResults.group_read_marks = marksAt('2026-11-30T08:35:00+00:00');
      await openHome();
      await screen.findByText('From last week');
      await waitFor(() => expect(bead('feed-seam-top')).toHaveStyle(ORANGE));
      expect(bead('feed-seam-line', 0)).toHaveStyle(ORANGE);
      expect(bead('feed-seam-line', 1)).toHaveStyle(ORANGE);
      expect(bead('feed-seam-day', 0)).toHaveStyle(GREY);
      expect(bead('feed-seam-day', 1)).toHaveStyle(GREY);
      expect(rpcCalls('group_read_marks')).toEqual([{ p_group_id: GROUP.id }]);
    });

    it('a seam above the newest post as well, grey when nothing is new', async () => {
      fake.rpcResults.group_read_marks = marksAt('2026-11-30T12:00:00+00:00');
      await openHome();
      await screen.findByText('From last week');
      await waitFor(() => expect(rpcCalls('mark_group_read').length).toBeGreaterThan(0));
      expect(screen.getAllByTestId('feed-seam-top', { includeHiddenElements: true })).toHaveLength(
        1,
      );
      expect(bead('feed-seam-top')).toHaveStyle(GREY);
      expect(bead('feed-seam-line', 0)).toHaveStyle(GREY);
      expect(bead('feed-seam-line', 1)).toHaveStyle(GREY);
    });

    it('takes the marks before marking the tab read, once for the visit', async () => {
      fake.rpcResults.group_read_marks = marksAt('2026-11-30T08:35:00+00:00');
      await openHome();
      await waitFor(() => expect(rpcCalls('mark_group_read').length).toBeGreaterThan(0));
      const order = fake.rpc.mock.calls
        .map(([name]) => name)
        .filter((name) => name === 'group_read_marks' || name === 'mark_group_read');
      expect(order[0]).toBe('group_read_marks');
      // Switching tabs marks them read; the marks from when the group opened stay.
      await fireEvent.press(screen.getByRole('tab', { name: /^Questions/ }));
      await waitFor(() =>
        expect(rpcCalls('mark_group_read')).toContainEqual({
          p_group_id: GROUP.id,
          p_tab: 'questions',
        }),
      );
      await fireEvent.press(screen.getByRole('tab', { name: /^Discussion/ }));
      await screen.findByText('From last week');
      expect(rpcCalls('group_read_marks')).toHaveLength(1);
      expect(bead('feed-seam-top')).toHaveStyle(ORANGE);
    });

    // 6.1ap (the human, 2026-12-18): while a post is new its fading line is orange too, and a new
    // reply's rail and elbow, down from the post and round to the reply, are orange; seen, grey.
    const hidden = { includeHiddenElements: true };
    const lineStart = (id: string, at = 0) =>
      String(
        StyleSheet.flatten(screen.getAllByTestId(`${id}-line`, hidden)[at].props.style)
          .experimental_backgroundImage,
      );
    const lineFrom = (colour: string) => `linear-gradient(90deg, ${colour} 0%`;
    const rail = (id: string) =>
      StyleSheet.flatten(screen.getByTestId(id, hidden).props.style).backgroundColor;
    const elbow = (id: string) =>
      StyleSheet.flatten(screen.getByTestId(id, hidden).props.style).borderColor;
    const accent = themes.light.colors.accent;
    const border = themes.light.colors.border;

    it('a new post’s fading line is orange like its dot; a seen post’s is grey', async () => {
      fake.rpcResults.group_read_marks = marksAt('2026-11-30T08:35:00+00:00');
      await openHome();
      await screen.findByText('From last week');
      await waitFor(() => expect(lineStart('feed-seam-top')).toContain(lineFrom(accent)));
      expect(lineStart('feed-seam-line', 0)).toContain(lineFrom(accent));
      expect(lineStart('feed-seam-line', 1)).toContain(lineFrom(accent));
      expect(lineStart('feed-seam-day', 0)).toContain(lineFrom(border));
      expect(lineStart('feed-seam-day', 1)).toContain(lineFrom(border));
    });

    it('a new reply: the rail down from its post and the elbow round to it are orange', async () => {
      // Carol's thread (the third): the person's own reply at 08:30 isn't new; Bob's at 08:40 is.
      fake.rpcResults.group_read_marks = marksAt('2026-11-30T08:35:00+00:00');
      await openHome();
      await screen.findByText('Another reply');
      await waitFor(() => expect(rail('feed-post-2-rail')).toBe(accent));
      expect(elbow('feed-post-2-reply-0-elbow')).toBe(border);
      expect(rail('feed-post-2-reply-0-rail')).toBe(accent);
      expect(elbow('feed-post-2-reply-1-elbow')).toBe(accent);
      // The last reply's rail stops at its elbow.
      expect(screen.queryByTestId('feed-post-2-reply-1-rail', hidden)).toBeNull();
    });

    it('once seen, the lines, rails and elbows are grey again', async () => {
      fake.rpcResults.group_read_marks = marksAt('2026-11-30T12:00:00+00:00');
      await openHome();
      await screen.findByText('Another reply');
      await waitFor(() => expect(rpcCalls('mark_group_read').length).toBeGreaterThan(0));
      expect(lineStart('feed-seam-top')).toContain(lineFrom(border));
      expect(lineStart('feed-seam-line', 0)).toContain(lineFrom(border));
      expect(rail('feed-post-2-rail')).toBe(border);
      expect(elbow('feed-post-2-reply-0-elbow')).toBe(border);
      expect(rail('feed-post-2-reply-0-rail')).toBe(border);
      expect(elbow('feed-post-2-reply-1-elbow')).toBe(border);
    });

    it('if the marks can’t load: every dot grey, and the tab is still marked read', async () => {
      fake.rpcResults.group_read_marks = { data: null, error: OFFLINE };
      await openHome();
      await screen.findByText('From last week');
      await waitFor(() =>
        expect(rpcCalls('mark_group_read')).toContainEqual({
          p_group_id: GROUP.id,
          p_tab: 'discussion',
        }),
      );
      expect(bead('feed-seam-top')).toHaveStyle(GREY);
      expect(bead('feed-seam-line', 0)).toHaveStyle(GREY);
    });
  });

  it('the replies stay with their post: they are drawn under it, not separated from it', async () => {
    await openHome();
    const thread = await screen.findByText('Carol, this morning');
    expect(thread).toBeOnTheScreen();
    expect(screen.getByText('A reply')).toBeOnTheScreen();
    expect(screen.getByText('Another reply')).toBeOnTheScreen();
    // Five threads, four seams: none between a post and its replies.
    expect(
      screen.getAllByTestId(/^feed-seam-(line|day)$/, { includeHiddenElements: true }),
    ).toHaveLength(4);
  });
});

describe('“Did its today” only in Lou’s updates (2026-12-15)', () => {
  it('isn’t on an ordinary group’s page, which never asks for it', async () => {
    await openHome();
    expect(screen.queryByTestId('did-its-today')).toBeNull();
    expect(rpcCalls('practice_totals')).toEqual([]);
    expect(fake.channels).not.toHaveBeenCalledWith(`practice-totals:${ME}`);
  });
});

describe('links in posts (2026-12-15)', () => {
  it('are tappable in any group, without a video or preview card', async () => {
    posts[0] = {
      ...posts[0],
      body: 'Loved this https://youtu.be/jNQXAC9IVRw and https://example.org/notes.',
    };
    await openHome();
    const links = await screen.findAllByRole('link', { name: /^Link to / });
    expect(links.map((l) => l.props.children)).toEqual([
      'youtu.be/jNQXAC9IVRw',
      'example.org/notes',
    ]);
    expect(screen.queryByTestId('feed-post-0-video')).toBeNull();
    expect(screen.queryByTestId('feed-post-0-preview')).toBeNull();
    expect(fake.selects.mock.calls.some(([call]) => call.table === 'link_previews')).toBe(false);
    await fireEvent.press(links[1]!);
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://example.org/notes');
  });

  it('nobody but Lou’s updates’ posters has links read while writing', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/compose/${GROUP.id}` });
    await fireEvent.changeText(
      await screen.findByTestId('compose-body'),
      'See https://example.org/',
    );
    // renderRouter runs on Jest's fake clock.
    await act(async () => {
      jest.advanceTimersByTime(900);
    });
    expect(screen.queryByTestId('compose-url-preview')).toBeNull();
    expect(fake.functions.invoke).not.toHaveBeenCalled();
  });
});

describe('owner tools', () => {
  beforeEach(() => {
    myRole = 'owner';
  });

  it('says when the group can’t load offline, and tries again (6.3)', async () => {
    const answer = fake.selectResults.groups;
    fake.selectResults.groups = { data: null, error: OFFLINE };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/edit/${GROUP.id}` });
    expect(
      await screen.findByText('You’re offline. Connect to the internet to edit this group.'),
    ).toBeOnTheScreen();
    fake.selectResults.groups = answer;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Group name')).toHaveDisplayValue('Morning Psalms');
  });

  it('edits the name and description', async () => {
    fake.rpcResults.update_group = { data: null, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/edit/${GROUP.id}` });
    const name = await screen.findByLabelText('Group name');
    expect(name).toHaveDisplayValue('Morning Psalms');
    await fireEvent.changeText(name, '  Morning Psalms Club ');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(rpcCalls('update_group')).toEqual([
        {
          p_group_id: GROUP.id,
          p_name: 'Morning Psalms Club',
          p_description: 'We read the day’s study before work.',
        },
      ]),
    );
  });

  it('names a word that isn’t allowed in a changed name, and keeps Save off (6.1ac)', async () => {
    fake.rpcResults.content_rules = { data: [{ term: 'shit', match: 'word' }], error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/edit/${GROUP.id}` });
    await fireEvent.changeText(await screen.findByLabelText('Group name'), 'Sh!t Psalms');
    expect(await screen.findByTestId('edit-group-name-warning')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
    expect(rpcCalls('update_group')).toEqual([]);
  });

  it('explains a change the server refuses for a link (6.1ac)', async () => {
    fake.rpcResults.update_group = {
      data: null,
      error: { message: 'BLOCKED_LINK', code: 'P0001', details: '', hint: '' },
    };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/edit/${GROUP.id}` });
    await fireEvent.changeText(await screen.findByLabelText('Group name'), 'Morning Psalms Club');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByText(
        'The name or description links to a site that isn’t allowed in Grow365. Remove the link and try again.',
      ),
    ).toBeOnTheScreen();
  });

  it('checks the name before saving', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/edit/${GROUP.id}` });
    await fireEvent.changeText(await screen.findByLabelText('Group name'), 'ab');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Use at least 3 characters.')).toBeOnTheScreen();
    expect(rpcCalls('update_group')).toEqual([]);
  });

  it('sets a password typed twice', async () => {
    fake.rpcResults.set_group_password = { data: null, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/password/${GROUP.id}` });
    await fireEvent.changeText(await screen.findByLabelText('Password'), 'grow365-new');
    await fireEvent.changeText(screen.getByLabelText('Type it again'), 'grow365-nex');
    await fireEvent.press(screen.getByRole('button', { name: 'Save password' }));
    expect(await screen.findByText('The passwords don’t match.')).toBeOnTheScreen();
    expect(rpcCalls('set_group_password')).toEqual([]);
    await fireEvent.changeText(screen.getByLabelText('Type it again'), 'grow365-new');
    await fireEvent.press(screen.getByRole('button', { name: 'Save password' }));
    await waitFor(() =>
      expect(rpcCalls('set_group_password')).toEqual([
        { p_group_id: GROUP.id, p_password: 'grow365-new' },
      ]),
    );
  });

  it('keeps the phone’s password manager out of the password fields', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/password/${GROUP.id}` });
    for (const label of ['Password', 'Type it again']) {
      expect((await screen.findByLabelText(label)).props).toMatchObject({
        secureTextEntry: false,
        autoCorrect: false,
        autoComplete: 'off',
        importantForAutofill: 'no',
        textContentType: 'none',
      });
    }
  });

  it('removes the password after confirming', async () => {
    fake.selectResults.groups = () => ({ data: [{ ...GROUP, has_password: true }], error: null });
    fake.rpcResults.set_group_password = { data: null, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/password/${GROUP.id}` });
    await fireEvent.press(await screen.findByRole('link', { name: 'Remove the password' }));
    await answerDialog('Remove');
    await waitFor(() =>
      expect(rpcCalls('set_group_password')).toEqual([{ p_group_id: GROUP.id, p_password: null }]),
    );
  });
});

// 6.1i (the human's request, 2026-12-14): each tab shows its own count of new posts, and the tab
// on screen is marked read once its posts have loaded, as they refresh, and on leaving.
describe('unread counts in a group (6.1i)', () => {
  let unread: { discussion: number; questions: number; prayer: number };

  beforeEach(() => {
    unread = { discussion: 2, questions: 3, prayer: 0 };
    const answer = fake.rpc.getMockImplementation();
    fake.rpc.mockImplementation(async (name: string, args?: Record<string, unknown>) => {
      if (name === 'group_unread_counts') {
        return { data: [{ group_id: GROUP.id, ...unread, muted }], error: null };
      }
      if (name === 'mark_group_read') {
        unread = { ...unread, [String(args?.p_tab)]: 0 };
        return { data: null, error: null };
      }
      return answer ? answer(name, args) : { data: null, error: null };
    });
  });

  const marks = () => rpcCalls('mark_group_read');
  const tabNamed = (name: string) => screen.getByRole('tab', { name });

  it('marks the tab on screen read and shows the other tabs’ counts', async () => {
    await openHome();
    await waitFor(() =>
      expect(marks()).toContainEqual({ p_group_id: GROUP.id, p_tab: 'discussion' }),
    );
    expect(await screen.findByRole('tab', { name: 'Questions, 3 unread' })).toBeOnTheScreen();
    expect(tabNamed('Discussion')).toBeOnTheScreen();
    expect(tabNamed('Prayer')).toBeOnTheScreen();
    const badge = screen.getByTestId('group-tab-question-unread', { includeHiddenElements: true });
    expect(within(badge).getByText('3', { includeHiddenElements: true })).toBeTruthy();
    expect(
      screen.queryByTestId('group-tab-message-unread', { includeHiddenElements: true }),
    ).toBeNull();
  });

  it('marks a tab read when the person switches to it', async () => {
    await openHome();
    await fireEvent.press(await screen.findByRole('tab', { name: 'Questions, 3 unread' }));
    await waitFor(() =>
      expect(marks()).toContainEqual({ p_group_id: GROUP.id, p_tab: 'questions' }),
    );
    expect(await screen.findByRole('tab', { name: 'Questions' })).toBeSelected();
  });

  it('marks the tab once more on leaving, for posts that came in meanwhile', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/groups' });
    await fireEvent.press(await screen.findByTestId('groups-mine-0'));
    await screen.findByTestId('feed-post-0');
    await waitFor(() => expect(marks()).toHaveLength(1));
    await act(async () => router.back());
    await waitFor(() => expect(marks().length).toBeGreaterThanOrEqual(2));
    expect(marks().at(-1)).toEqual({ p_group_id: GROUP.id, p_tab: 'discussion' });
  });

  it('fetches the posts again when a tab has unread ones, even within the 30 seconds', async () => {
    // A post can come while nothing is listening for it live (the app was on another tab, or in
    // the background): only the counts hear of it, from a push or the app coming back. Opening
    // the group must still show it, not the feed kept from a moment ago.
    await renderRouter(APP_ROUTES, { initialUrl: '/groups' });
    await act(async () => router.push(`/groups/${GROUP.id}`));
    await screen.findByTestId('feed-post-0');
    await waitFor(() => expect(marks()).toHaveLength(1));
    await act(async () => router.back());
    await waitFor(() => expect(marks().length).toBeGreaterThanOrEqual(2));
    const fresh = row({
      id: ID(42),
      author_id: CAROL,
      body: 'Bring a friend on Thursday',
      created_at: '2026-11-30T11:59:55+00:00',
    });
    posts = [fresh, ...posts];
    unread = { ...unread, discussion: 1 };
    const asked = rpcCalls('group_unread_counts').length;
    const heard = jest
      .mocked(Notifications.addNotificationReceivedListener)
      .mock.calls.map(([listener]) => listener);
    await act(async () => {
      for (const listener of heard) {
        listener({
          request: { content: { data: { kind: 'group-post', groupId: GROUP.id } } },
        } as unknown as Notifications.Notification);
      }
    });
    await waitFor(() => expect(rpcCalls('group_unread_counts').length).toBeGreaterThan(asked));
    await act(async () => router.push(`/groups/${GROUP.id}`));
    expect(await screen.findByText('Bring a friend on Thursday')).toBeOnTheScreen();
  });

  it('marks again when a new post comes in while the tab is open', async () => {
    await openHome();
    await waitFor(() => expect(marks()).toHaveLength(1));
    await act(async () => fake.realtime.emit('group_posts', { id: ID(80), group_id: GROUP.id }));
    await waitFor(() => expect(marks().length).toBeGreaterThanOrEqual(2));
  });

  it('marks nothing while the tab’s posts can’t load', async () => {
    fake.selectResults.group_posts = { data: null, error: OFFLINE };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/${GROUP.id}` });
    await screen.findByTestId('group-home');
    await waitFor(() => expect(rpcCalls('group_unread_counts').length).toBeGreaterThan(0));
    await act(async () => undefined);
    expect(marks()).toEqual([]);
  });

  it('shows a muted group’s tab counts in grey', async () => {
    muted = true;
    await openHome();
    const badge = await screen.findByTestId('group-tab-question-unread', {
      includeHiddenElements: true,
    });
    expect(StyleSheet.flatten(badge.props.style).backgroundColor).toBe(palette.badgeGray);
  });
});
