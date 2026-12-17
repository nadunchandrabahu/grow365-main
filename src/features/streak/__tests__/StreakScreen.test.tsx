import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { toStreakDays } from '@/features/streak/api/streak';
import * as dates from '@/lib/dates';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// 6.1ai: the streak page. Env, the Supabase client and the clock are the boundaries; the screen,
// the query hooks and the wording are real.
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

const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const page = (n: number, date: string, relative: -1 | 0 | 1, title: string) => ({
  id: id(n),
  study_date: date,
  relative_day: relative,
  title,
  cover_path: null,
  express_url: `https://new.express.adobe.com/webpage/s${n}`,
  scripture_ref: null,
});
const day = (
  n: number,
  date: string,
  title: string,
  canOpen: boolean,
  cover: string | null = null,
) => ({
  study_date: date,
  study_id: id(n),
  title,
  scripture_ref: `Psalm ${n}`,
  cover_path: cover,
  can_open: canOpen,
});

const TODAY = page(29, '2026-11-29', 0, 'Walking in the Light');
const YESTERDAY = page(28, '2026-11-28', -1, 'Bread for the Day');
const OFFLINE = { message: 'TypeError: Network request failed', code: '' };

let fake: ReturnType<typeof createFakeSupabase>;

function streakIs(current: number, longest: number, todayCompleted: boolean) {
  fake.rpcResults.get_my_streak = {
    data: [{ current, longest, today_completed: todayCompleted }],
    error: null,
  };
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  jest.spyOn(dates, 'deviceTimeZone').mockReturnValue('UTC');
  jest.spyOn(dates, 'now').mockReturnValue(new Date('2026-11-29T08:00:00Z'));
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  fake.rpcResults.home_studies = { data: [YESTERDAY, TODAY], error: null };
  // Three days, today not read yet: yesterday, and two older days.
  streakIs(3, 3, false);
  fake.rpcResults.my_streak_days = {
    data: [
      day(28, '2026-11-28', 'Bread for the Day', true, 'covers/28.jpg'),
      day(27, '2026-11-27', 'The Good Shepherd', false),
      day(26, '2026-11-26', 'Salt and Light', false),
    ],
    error: null,
  };
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function openStreak() {
  await renderRouter(APP_ROUTES, { initialUrl: '/streak' });
  return await screen.findByTestId('streak-screen');
}

describe('toStreakDays', () => {
  it('maps rows, builds cover URLs and drops empty scripture', () => {
    const rows = [{ ...day(5, '2026-11-05', 'A', true, 'c/5.jpg'), scripture_ref: '  ' }];
    expect(toStreakDays(rows, (path) => `https://x/${path}`)).toEqual([
      {
        date: '2026-11-05',
        studyId: id(5),
        title: 'A',
        scriptureRef: null,
        coverUrl: 'https://x/c/5.jpg',
        canOpen: true,
      },
    ]);
  });

  it('refuses rows that aren’t the server’s shape', () => {
    expect(() => toStreakDays([{ study_date: 'yesterday' }], (p) => p)).toThrow();
  });
});

describe('the streak page (6.1ai)', () => {
  it('shows the number, what keeps it going today and the next milestone', async () => {
    await openStreak();
    expect(
      await screen.findByRole('header', { name: 'Your streak: 3 days in a row' }),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('streak-number')).toHaveTextContent('3');
    expect(screen.getByTestId('streak-encouragement')).toHaveTextContent(
      'Read today’s study to make it 4 days. Your streak is waiting for you.',
    );
    expect(screen.getByTestId('streak-milestone')).toHaveAccessibleName(
      'Next milestone: 7 days. 4 more days to 7 days. This is your longest streak yet.',
    );
    // 3 is a milestone itself.
    expect(screen.getByTestId('streak-milestone-reached')).toHaveTextContent('You reached 3 days');
  });

  it('lists the studies in the streak, newest first, with their day numbers', async () => {
    await openStreak();
    const newest = await screen.findByTestId('streak-day-3');
    expect(newest).toHaveAccessibleName('Day 3, Yesterday: Bread for the Day, Psalm 28');
    expect(screen.getByTestId('streak-day-2')).toHaveAccessibleName(
      'Day 2, Friday 27 November: The Good Shepherd, Psalm 27',
    );
    expect(screen.getByTestId('streak-day-1')).toHaveTextContent(/Salt and Light/);
    expect(screen.getByTestId('streak-started')).toHaveTextContent(
      'It began on Thursday 26 November. Keep it growing.',
    );
  });

  it('opens a study the reader allows; older ones are listed without a way in', async () => {
    await openStreak();
    expect(await screen.findByTestId('streak-day-3')).toHaveProp('accessibilityRole', 'link');
    expect(screen.getByTestId('streak-day-2')).not.toHaveProp('accessibilityRole', 'link');
    await fireEvent.press(screen.getByTestId('streak-day-3'));
    expect(screen).toHavePathname(`/study/${id(28)}`);
  });

  it('keeps today’s study at the top of the vine until it’s read', async () => {
    await openStreak();
    const next = await screen.findByTestId('streak-up-next');
    expect(next).toHaveAccessibleName(
      'Today, not read yet: Walking in the Light. Read it to make it 4 days.',
    );
    await fireEvent.press(screen.getByTestId('streak-read-today'));
    expect(screen).toHavePathname(`/study/${id(29)}`);
  });

  it('once today is read: today leads the vine, and tomorrow is the next step', async () => {
    streakIs(4, 9, true);
    fake.rpcResults.my_streak_days = {
      data: [
        day(29, '2026-11-29', 'Walking in the Light', true),
        day(28, '2026-11-28', 'Bread for the Day', true),
        day(27, '2026-11-27', 'The Good Shepherd', false),
        day(26, '2026-11-26', 'Salt and Light', false),
      ],
      error: null,
    };
    await openStreak();
    expect(await screen.findByTestId('streak-day-4')).toHaveAccessibleName(
      'Day 4, Today: Walking in the Light, Psalm 29',
    );
    expect(screen.getByTestId('streak-encouragement')).toHaveTextContent(
      'Today’s study is read. Come back tomorrow to make it 5 days.',
    );
    expect(screen.queryByTestId('streak-up-next')).toBeNull();
    expect(screen.queryByTestId('streak-read-today')).toBeNull();
    expect(screen.getByTestId('streak-record')).toHaveTextContent('Your longest: 9 days.');
    expect(screen.getByTestId('streak-hero-leaf-lit')).toBeOnTheScreen();
  });

  it('leads to the longest streak (6.1aj)', async () => {
    streakIs(4, 9, true);
    await openStreak();
    const link = await screen.findByTestId('streak-see-longest');
    expect(link).toHaveAccessibleName('Your longest streak: 9 days');
    await fireEvent.press(link);
    expect(screen).toHavePathname('/streak/longest');
  });

  it('has no way to a longest streak before there is one', async () => {
    streakIs(0, 0, false);
    fake.rpcResults.my_streak_days = { data: [], error: null };
    await openStreak();
    expect(await screen.findByTestId('streak-empty')).toBeOnTheScreen();
    expect(screen.queryByTestId('streak-see-longest')).toBeNull();
  });

  it('says when this is the longest streak yet', async () => {
    streakIs(5, 5, true);
    fake.rpcResults.my_streak_days = {
      data: [29, 28, 27, 26, 25].map((n) => day(n, `2026-11-${n}`, `Study ${n}`, n >= 28)),
      error: null,
    };
    await openStreak();
    expect(await screen.findByTestId('streak-record')).toHaveTextContent(
      'This is your longest streak yet.',
    );
    expect(screen.queryByTestId('streak-milestone-reached')).toBeNull();
  });

  it('with no streak: invites a start, offers yesterday’s study, and waits for the first leaf', async () => {
    streakIs(0, 6, false);
    fake.rpcResults.my_streak_days = { data: [], error: null };
    await openStreak();
    expect(
      await screen.findByRole('header', { name: 'Your streak: no streak yet' }),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('streak-encouragement')).toHaveTextContent(
      'Your best so far is 6 days. Read today’s study to begin again.',
    );
    expect(screen.getByTestId('streak-empty')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('streak-read-yesterday'));
    expect(screen).toHavePathname(`/study/${id(28)}`);
  });

  it('shows the error with a retry, and says when it’s offline', async () => {
    fake.rpcResults.my_streak_days = { data: null, error: OFFLINE };
    await openStreak();
    expect(await screen.findByTestId('streak-error')).toHaveTextContent(
      'You’re offline. Connect to the internet to see your streak.',
    );
    fake.rpcResults.my_streak_days = {
      data: [day(28, '2026-11-28', 'Bread for the Day', true)],
      error: null,
    };
    streakIs(1, 1, false);
    await fireEvent.press(screen.getByTestId('streak-retry'));
    expect(await screen.findByTestId('streak-day-1')).toBeOnTheScreen();
  });

  it('shows a spinner while it loads', async () => {
    fake.rpc.mockImplementation(async (name: string) =>
      name === 'my_streak_days'
        ? new Promise<never>(() => undefined)
        : (fake.rpcResults[name] ?? { data: null, error: null }),
    );
    await openStreak();
    expect(await screen.findByLabelText('Loading your streak')).toBeOnTheScreen();
    await waitFor(() =>
      expect(
        within(screen.getByTestId('streak-hero')).getByTestId('streak-number'),
      ).toHaveTextContent('3'),
    );
  });
});
