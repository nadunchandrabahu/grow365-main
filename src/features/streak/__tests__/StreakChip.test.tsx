import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { AccessibilityInfo } from 'react-native';

import { CHIP_TIP_MS } from '@/features/home/components/HomeScreen';
import { CELEBRATE_AFTER_MS } from '@/features/streak/components/StreakChip';
import { seenStreakKey } from '@/features/streak/lib/seenStreakStore';

import * as dates from '@/lib/dates';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// Task 2.6: the Home streak chip. Env, the Supabase client, the clock, the WebView and haptics are
// the boundaries; Home, the reader, the query hooks and the growth rule are real.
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

const TODAY_ID = '00000000-0000-4000-8000-000000000002';
const STUDY_URL = 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh';
const TODAY = {
  id: TODAY_ID,
  study_date: '2026-11-29',
  relative_day: 0,
  title: 'Walking in the Light',
  cover_path: null,
  express_url: STUDY_URL,
  scripture_ref: '1 John 1:5-10',
};

let fake: ReturnType<typeof createFakeSupabase>;

function streakIs(current: number, longest: number, todayCompleted: boolean) {
  fake.rpcResults.get_my_streak = {
    data: [{ current, longest, today_completed: todayCompleted }],
    error: null,
  };
}

const ALICE_ID = fakeSession().user.id;

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(AsyncStorage.setItem).mockClear();
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  jest.spyOn(dates, 'deviceTimeZone').mockReturnValue('UTC');
  jest.spyOn(dates, 'now').mockReturnValue(new Date('2026-11-29T08:00:00Z'));
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  fake.rpcResults.home_studies = { data: [TODAY], error: null };
  fake.rpcResults.get_study = {
    data: [{ ...TODAY, relative_day: undefined, reader_mode: 'page' }],
    error: null,
  };
  fake.rpcResults.record_study_view = {
    data: [{ completed: false, current_streak: 2 }],
    error: null,
  };
  streakIs(2, 5, false);
  jest.mocked(getSupabase).mockReturnValue(fake.client);
  jest.mocked(Haptics.notificationAsync).mockClear();
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

/** Lets real time pass (a celebration would have played by then). */
async function waitPast(ms: number) {
  const start = Date.now();
  await waitFor(() => expect(Date.now() - start).toBeGreaterThanOrEqual(ms), {
    timeout: ms + 1000,
  });
}

async function openHome() {
  await renderRouter(APP_ROUTES, { initialUrl: '/' });
  return await screen.findByTestId('home-screen');
}

describe('streak chip', () => {
  it('shows the streak while today is still to read', async () => {
    await openHome();
    const chip = await screen.findByLabelText('2-day streak. Read today’s study to keep it going.');
    expect(chip).toHaveTextContent('2');
    expect(screen.getByTestId('streak-leaf')).toBeOnTheScreen();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled(); // opening the app isn't growth
  });

  it('fills in once today’s study is read', async () => {
    streakIs(3, 5, true);
    await openHome();
    expect(
      await screen.findByLabelText('3-day streak. You’ve read today’s study.'),
    ).toHaveTextContent('3');
    expect(screen.getByTestId('streak-leaf-filled')).toBeOnTheScreen();
  });

  it('invites a first read when there is no streak', async () => {
    streakIs(0, 0, false);
    await openHome();
    expect(
      await screen.findByLabelText('No streak yet. Read today’s study to start one.'),
    ).toHaveTextContent('0');
  });

  it('a tap opens the streak page (6.1ai)', async () => {
    await openHome();
    await fireEvent.press(await screen.findByTestId('streak-chip'));
    expect(screen).toHavePathname('/streak');
    expect(await screen.findByTestId('streak-screen')).toBeOnTheScreen();
  });

  it('a long press says what the streak means, for a moment (2026-12-15; 6.1ai)', async () => {
    await openHome();
    const chip = await screen.findByTestId('streak-chip');
    expect(chip).toHaveAccessibleName('2-day streak. Read today’s study to keep it going.');
    expect(screen.queryByTestId('home-chip-tip')).toBeNull();
    jest.useFakeTimers();
    await fireEvent(chip, 'longPress');
    expect(screen.getByTestId('home-chip-tip')).toHaveTextContent(
      '2-day streak. Read today’s study to keep it going.',
    );
    await act(async () => jest.advanceTimersByTime(CHIP_TIP_MS));
    expect(screen.queryByTestId('home-chip-tip')).toBeNull();
  });

  it('a long press with no streak says how to start one', async () => {
    streakIs(0, 0, false);
    await openHome();
    await fireEvent(await screen.findByTestId('streak-chip'), 'longPress');
    expect(screen.getByTestId('home-chip-tip')).toHaveTextContent(
      'No streak yet. Read today’s study to start one.',
    );
  });

  it('shows a placeholder while loading', async () => {
    fake.rpc.mockImplementation(async (name: string) =>
      name === 'get_my_streak'
        ? new Promise<never>(() => undefined)
        : (fake.rpcResults[name] ?? { data: null, error: null }),
    );
    await openHome();
    expect(await screen.findByLabelText('Loading your streak')).toBeOnTheScreen();
  });

  it('shows a dash when the streak can’t load, and still leads to the streak page', async () => {
    fake.rpcResults.get_my_streak = { data: null, error: { message: 'boom', code: 'XX000' } };
    await openHome();
    expect(await screen.findByText('Walking in the Light')).toBeOnTheScreen();
    await waitFor(() => expect(screen.queryByLabelText('Loading your streak')).toBeNull());
    const chip = screen.getByTestId('streak-chip');
    expect(chip).toHaveAccessibleName('Your streak');
    expect(chip).toHaveTextContent('–');
  });

  it('refreshes with a pull, and celebrates growth once (haptic + announcement)', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await openHome();
    await screen.findByLabelText('2-day streak. Read today’s study to keep it going.');
    streakIs(3, 5, true);
    const control = screen.getByTestId('home-scroll').props.refreshControl as {
      props: { onRefresh: () => void };
    };
    await act(async () => control.props.onRefresh());
    expect(
      await screen.findByLabelText('3-day streak. You’ve read today’s study.'),
    ).toHaveTextContent('3');
    // It waits for the screen to settle (CELEBRATE_AFTER_MS), then plays once.
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
    await waitFor(() => expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1));
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(
      Haptics.NotificationFeedbackType.Success,
    );
    expect(announce).toHaveBeenCalledWith('Streak grew to 3 days.');
    await act(async () => control.props.onRefresh());
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
  });

  it('celebrates only once the screen has settled (after the back transition)', async () => {
    await openHome();
    await screen.findByLabelText('2-day streak. Read today’s study to keep it going.');
    jest.useFakeTimers();
    streakIs(3, 5, true);
    const control = screen.getByTestId('home-scroll').props.refreshControl as {
      props: { onRefresh: () => void };
    };
    await act(async () => control.props.onRefresh());
    await act(async () => jest.advanceTimersByTime(0)); // TanStack Query notifies on a 0 ms timer
    expect(screen.getByTestId('streak-chip')).toHaveTextContent('3');
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(CELEBRATE_AFTER_MS - 1));
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(1));
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    expect(CELEBRATE_AFTER_MS).toBeGreaterThanOrEqual(400); // longer than the ~350 ms back slide
  });

  it('celebrates growth that happened while the app was closed (read, quit, reopen)', async () => {
    await AsyncStorage.setItem(seenStreakKey(ALICE_ID), '2');
    streakIs(3, 5, true);
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await openHome();
    await screen.findByLabelText('3-day streak. You’ve read today’s study.');
    await waitFor(() => expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1));
    expect(announce).toHaveBeenCalledWith('Streak grew to 3 days.');
    await waitFor(() =>
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(seenStreakKey(ALICE_ID), '3'),
    );
  });

  it('doesn’t celebrate on a first open on this device, and remembers what it showed', async () => {
    streakIs(3, 5, true);
    await openHome();
    await screen.findByLabelText('3-day streak. You’ve read today’s study.');
    await waitFor(() =>
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(seenStreakKey(ALICE_ID), '3'),
    );
    await waitPast(CELEBRATE_AFTER_MS + 100);
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it('doesn’t celebrate a streak that fell (a missed day), and remembers the lower number', async () => {
    await AsyncStorage.setItem(seenStreakKey(ALICE_ID), '5');
    streakIs(1, 5, true);
    await openHome();
    await screen.findByLabelText('1-day streak. You’ve read today’s study.');
    await waitFor(() =>
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(seenStreakKey(ALICE_ID), '1'),
    );
    await waitPast(CELEBRATE_AFTER_MS + 100);
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it('remembers each account separately', async () => {
    await AsyncStorage.setItem(seenStreakKey('someone-else'), '1');
    streakIs(3, 5, true);
    await openHome();
    await screen.findByLabelText('3-day streak. You’ve read today’s study.');
    await waitPast(CELEBRATE_AFTER_MS + 100);
    expect(Haptics.notificationAsync).not.toHaveBeenCalled(); // alice has no record here yet
    expect(await AsyncStorage.getItem(seenStreakKey('someone-else'))).toBe('1');
  });

  it('updates after a completed view in the reader, celebrating back on Home', async () => {
    jest.useFakeTimers({ now: new Date('2026-11-29T08:00:00Z'), advanceTimers: true });
    jest.mocked(dates.now).mockImplementation(() => new Date(Date.now()));
    await openHome();
    await screen.findByLabelText('2-day streak. Read today’s study to keep it going.');
    const streakCalls = () => fake.rpc.mock.calls.filter(([name]) => name === 'get_my_streak');
    const before = streakCalls().length;

    await fireEvent.press(
      await screen.findByRole('button', { name: /^Open today’s study: Walking in the Light/ }),
    );
    const webView = await screen.findByTestId('study-reader-webview');
    await act(async () =>
      webView.props.onMessage({ nativeEvent: { data: '{"type":"content"}', url: STUDY_URL } }),
    );
    // The first report (15 s) doesn't complete the view: the streak is left alone.
    await act(async () => jest.advanceTimersByTime(15_000));
    await waitFor(() =>
      expect(fake.rpc).toHaveBeenCalledWith('record_study_view', expect.anything()),
    );
    await act(async () => undefined);
    expect(streakCalls().length).toBe(before);

    fake.rpcResults.record_study_view = {
      data: [{ completed: true, current_streak: 3 }],
      error: null,
    };
    streakIs(3, 5, true);
    await act(async () => jest.advanceTimersByTime(15_000));
    await waitFor(() => expect(streakCalls().length).toBeGreaterThan(before));
    // Two more reports, still completed: the streak is refetched only once.
    await act(async () => jest.advanceTimersByTime(30_000));
    expect(streakCalls().length).toBe(before + 1);
    expect(Haptics.notificationAsync).not.toHaveBeenCalled(); // Home is hidden behind the reader

    await act(async () => router.back());
    expect(
      await screen.findByLabelText('3-day streak. You’ve read today’s study.'),
    ).toHaveTextContent('3');
    await waitFor(() => expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1));
  });
});
