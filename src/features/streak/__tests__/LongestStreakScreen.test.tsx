import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import * as dates from '@/lib/dates';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// 6.1aj: the longest-streak page. Env, the Supabase client and the clock are the boundaries; the
// screen, the query hooks and the wording are real.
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
const day = (n: number, date: string, title: string, canOpen: boolean) => ({
  study_date: date,
  study_id: id(n),
  title,
  scripture_ref: `Psalm ${n}`,
  cover_path: null,
  can_open: canOpen,
});

const TODAY = page(29, '2026-11-29', 0, 'Walking in the Light');
const YESTERDAY = page(28, '2026-11-28', -1, 'Bread for the Day');
const OFFLINE = { message: 'TypeError: Network request failed', code: '' };
// A record of 4, 10 to 13 November, long over.
const RECORD = [13, 12, 11, 10].map((n) => day(n, `2026-11-${n}`, `Study ${n}`, n === 12));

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
  streakIs(1, 4, false);
  fake.rpcResults.my_longest_streak_days = { data: RECORD, error: null };
  fake.rpcResults.my_streak_days = { data: [], error: null };
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function openLongest() {
  await renderRouter(APP_ROUTES, { initialUrl: '/streak/longest' });
  return await screen.findByTestId('longest-screen');
}

describe('the longest-streak page (6.1aj)', () => {
  it('shows the record, its dates and its studies, newest first', async () => {
    await openLongest();
    expect(
      await screen.findByRole('header', { name: 'Your longest streak: 4 days in a row' }),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('longest-number')).toHaveTextContent('4');
    expect(screen.getByTestId('longest-hero-note')).toHaveTextContent('10–13 November 2026');
    expect(screen.getByTestId('longest-hero-trophy')).toBeOnTheScreen();
    expect(screen.queryByTestId('longest-live')).toBeNull();
    expect(screen.getByTestId('longest-day-4')).toHaveAccessibleName(
      'Day 4, Friday 13 November: Study 13, Psalm 13',
    );
    expect(screen.getByTestId('longest-day-1')).toHaveTextContent(/Study 10/);
    expect(screen.getByTestId('longest-started')).toHaveTextContent(
      'It ran from Tuesday 10 November to Friday 13 November.',
    );
  });

  it('sets the current streak against the record', async () => {
    await openLongest();
    expect(await screen.findByTestId('longest-chase')).toHaveAccessibleName(
      'Your current streak: 1 day of 4 days.',
    );
    expect(screen.getByTestId('longest-challenge')).toHaveTextContent(
      'Your current streak is 1 day. 3 more days to match your record, 4 more days to beat it.',
    );
    await fireEvent.press(screen.getByTestId('longest-read-today'));
    expect(screen).toHavePathname(`/study/${id(29)}`);
  });

  it('opens a study the reader allows; older ones are listed without a way in', async () => {
    await openLongest();
    expect(await screen.findByTestId('longest-day-3')).toHaveProp('accessibilityRole', 'link');
    expect(screen.getByTestId('longest-day-2')).not.toHaveProp('accessibilityRole', 'link');
    await fireEvent.press(screen.getByTestId('longest-day-3'));
    expect(screen).toHavePathname(`/study/${id(12)}`);
  });

  it('leads to the current streak', async () => {
    await openLongest();
    const link = await screen.findByTestId('longest-see-current');
    expect(link).toHaveAccessibleName('Your current streak: 1 day');
    await fireEvent.press(link);
    expect(screen).toHavePathname('/streak');
  });

  it('while the record is the streak still going: says so and keeps it growing', async () => {
    streakIs(3, 3, true);
    fake.rpcResults.my_longest_streak_days = {
      data: [29, 28, 27].map((n) => day(n, `2026-11-${n}`, `Study ${n}`, n >= 28)),
      error: null,
    };
    await openLongest();
    expect(await screen.findByTestId('longest-live')).toHaveTextContent('Still going');
    expect(screen.getByTestId('longest-challenge')).toHaveTextContent(
      'You’re setting your record right now. Come back tomorrow to make it longer.',
    );
    expect(screen.queryByTestId('longest-chase')).toBeNull();
    expect(screen.queryByTestId('longest-read-today')).toBeNull();
    expect(screen.getByTestId('longest-day-3')).toHaveAccessibleName(
      'Day 3, Today: Study 29, Psalm 29',
    );
    expect(screen.getByTestId('longest-started')).toHaveTextContent(
      'It began on Friday 27 November. Keep it growing.',
    );
  });

  it('with no streak yet: invites a start and waits for the first leaf', async () => {
    streakIs(0, 0, false);
    fake.rpcResults.my_longest_streak_days = { data: [], error: null };
    await openLongest();
    expect(
      await screen.findByRole('header', { name: 'Your longest streak: none yet' }),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('longest-challenge')).toHaveTextContent(
      'You haven’t started a streak yet. Read today’s study to begin one.',
    );
    expect(screen.getByTestId('longest-empty')).toBeOnTheScreen();
    expect(screen.queryByTestId('longest-see-current')).toBeNull();
  });

  it('shows the error with a retry, and says when it’s offline', async () => {
    fake.rpcResults.my_longest_streak_days = { data: null, error: OFFLINE };
    await openLongest();
    expect(await screen.findByTestId('longest-error')).toHaveTextContent(
      'You’re offline. Connect to the internet to see your longest streak.',
    );
    fake.rpcResults.my_longest_streak_days = { data: RECORD, error: null };
    await fireEvent.press(screen.getByTestId('longest-retry'));
    expect(await screen.findByTestId('longest-day-4')).toBeOnTheScreen();
  });

  it('shows a spinner while it loads', async () => {
    fake.rpc.mockImplementation(async (name: string) =>
      name === 'my_longest_streak_days'
        ? new Promise<never>(() => undefined)
        : (fake.rpcResults[name] ?? { data: null, error: null }),
    );
    await openLongest();
    expect(await screen.findByLabelText('Loading your longest streak')).toBeOnTheScreen();
    await waitFor(() =>
      expect(
        within(screen.getByTestId('longest-hero')).getByTestId('longest-number'),
      ).toHaveTextContent('4'),
    );
  });
});
