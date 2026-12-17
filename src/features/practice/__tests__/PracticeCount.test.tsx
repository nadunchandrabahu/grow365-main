import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { AccessibilityInfo } from 'react-native';
import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { useJournalView } from '@/features/journal/lib/journalView';
import * as dates from '@/lib/dates';
import { CELEBRATE_AFTER_MS } from '@/features/streak/components/StreakChip';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// 6.1f step 6 (R13): the "I did it" count beside the streak on Home, and in the Profile header.
// Env, the Supabase client and the clock are the boundaries; Home, Profile and the hooks are real.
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
const ALICE_ID = fakeSession().user.id;
const SERVER_ERROR = { message: 'boom', code: 'XX000', details: '', hint: '' };

let fake: ReturnType<typeof createFakeSupabase>;

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  jest.spyOn(dates, 'deviceTimeZone').mockReturnValue('UTC');
  jest.spyOn(dates, 'now').mockReturnValue(new Date('2026-12-13T08:00:00Z'));
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  fake.rpcResults.get_my_streak = {
    data: [{ current: 2, longest: 5, today_completed: false }],
    error: null,
  };
  fake.rpcResults.practice_status = {
    data: [{ practice_count: 3, done_today: false, today_study_id: null }],
    error: null,
  };
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Home: the "I did it" chip', () => {
  it('shows the mark and the count first in the bar: count, streak, photo (6.1ai)', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    const chip = await screen.findByLabelText('You’ve put 3 studies into practice');
    expect(chip).toHaveTextContent('3');
    expect(await screen.findByTestId('streak-chip')).toBeOnTheScreen();
    // Left of the streak: earlier in the header.
    const header = screen.getByTestId('home-header');
    const ids: string[] = [];
    const walk = (node: unknown) => {
      const n = node as { props?: { testID?: string }; children?: unknown[] };
      if (n.props?.testID) ids.push(n.props.testID);
      (n.children ?? []).forEach(walk);
    };
    walk(header);
    expect(ids.indexOf('home-actions')).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf('practice-chip')).toBeGreaterThan(ids.indexOf('home-actions'));
    expect(ids.indexOf('practice-chip')).toBeLessThan(ids.indexOf('streak-chip'));
    expect(ids.indexOf('streak-chip')).toBeLessThan(ids.indexOf('home-profile-link'));
    // The journal's mark: the bolt on an orange disc.
    expect(
      within(chip).getByTestId('practice-chip-bolt', { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it('a tap opens the journal’s “Did it”s, as Profile’s count does (6.1al)', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    const chip = await screen.findByTestId('practice-chip');
    expect(chip).toHaveAccessibleName('You’ve put 3 studies into practice');
    expect(chip).toHaveProp('accessibilityHint', 'Opens your “Did it”s in your journal');
    await fireEvent.press(chip);
    expect(screen).toHavePathname('/journal');
    expect(useJournalView.getState()).toMatchObject({ segment: 'entries', filter: 'practice' });
  });

  it('a long press says what the bolt counts; one tip at a time with the streak’s', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await fireEvent(await screen.findByTestId('practice-chip'), 'longPress');
    expect(screen.getByTestId('home-chip-tip')).toHaveTextContent(
      'You’ve put 3 studies into practice.',
    );
    await fireEvent(await screen.findByTestId('streak-chip'), 'longPress');
    expect(screen.getAllByTestId('home-chip-tip')).toHaveLength(1);
    expect(screen.getByTestId('home-chip-tip')).not.toHaveTextContent(/into practice/);
  });

  it('says "1 study" for the first one', async () => {
    fake.rpcResults.practice_status = {
      data: [{ practice_count: 1, done_today: false, today_study_id: null }],
      error: null,
    };
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    expect(await screen.findByLabelText('You’ve put 1 study into practice')).toHaveTextContent('1');
  });

  it('shows 0 before the first, so the bar keeps its shape (6.1ai)', async () => {
    fake.rpcResults.practice_status = {
      data: [{ practice_count: 0, done_today: false, today_study_id: null }],
      error: null,
    };
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    expect(await screen.findByLabelText('You’ve put 0 studies into practice')).toHaveTextContent(
      '0',
    );
  });

  it('shows only the mark when the count can’t load, and still opens the “Did it”s', async () => {
    fake.rpcResults.practice_status = { data: null, error: SERVER_ERROR };
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await waitFor(() => expect(fake.rpc).toHaveBeenCalledWith('practice_status'));
    const chip = await screen.findByLabelText('Put into practice');
    expect(chip).not.toHaveTextContent(/\d/);
    await fireEvent.press(chip);
    expect(screen).toHavePathname('/journal');
  });
});

/** Real time passing (the burst waits CELEBRATE_AFTER_MS before it plays). */
async function waitPast(ms: number) {
  const start = Date.now();
  await waitFor(() => expect(Date.now() - start).toBeGreaterThanOrEqual(ms), {
    timeout: ms + 1000,
  });
}

describe('Home: the "I did it" chip bursts when the count goes up (6.1h)', () => {
  const seenKey = (userId: string) => `grow365-practice-seen-${userId}`;
  const status = (count: number, doneToday = false) => ({
    data: [{ practice_count: count, done_today: doneToday, today_study_id: null }],
    error: null,
  });

  beforeEach(() => {
    jest.mocked(Haptics.notificationAsync).mockClear();
  });

  it('shows the bolt and the count', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    const chip = await screen.findByTestId('practice-chip');
    expect(
      within(chip).getByTestId('practice-chip-bolt', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
  });

  it('bursts once, with a haptic and an announcement, for a share made while Home was away', async () => {
    const userId = ALICE_ID;
    await AsyncStorage.setItem(seenKey(userId), '2');
    fake.rpcResults.practice_status = status(3, true);
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await screen.findByLabelText('You’ve put 3 studies into practice');
    await waitFor(() => expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1));
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(
      Haptics.NotificationFeedbackType.Success,
    );
    expect(announce).toHaveBeenCalledWith('You’ve put 3 studies into practice.');
    await waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalledWith(seenKey(userId), '3'));
  });

  it('doesn’t burst on a first open on this device, and remembers what it showed', async () => {
    const userId = ALICE_ID;
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await screen.findByLabelText('You’ve put 3 studies into practice');
    await waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalledWith(seenKey(userId), '3'));
    await waitPast(CELEBRATE_AFTER_MS + 100);
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it('doesn’t burst when the count went down (a share deleted)', async () => {
    const userId = ALICE_ID;
    await AsyncStorage.setItem(seenKey(userId), '5');
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await screen.findByLabelText('You’ve put 3 studies into practice');
    await waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalledWith(seenKey(userId), '3'));
    await waitPast(CELEBRATE_AFTER_MS + 100);
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });
});

describe('Profile: the "I did it" count', () => {
  /** The stat's spoken label once Profile has loaded it. */
  async function statSays(label: string) {
    await screen.findByTestId('profile-header');
    await waitFor(() =>
      expect(screen.getByTestId('profile-practice')).toHaveProp('accessibilityLabel', label),
    );
    return screen.getByTestId('profile-practice');
  }

  it('sits with the streak numbers', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    const stat = await statSays('Put into practice, 3 times');
    expect(within(stat).getByText('3 times')).toBeOnTheScreen();
    expect(within(stat).getByText('Put into practice')).toBeOnTheScreen();
  });

  it('says "1 time" for the first one', async () => {
    fake.rpcResults.practice_status = {
      data: [{ practice_count: 1, done_today: false, today_study_id: null }],
      error: null,
    };
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    expect(
      within(await statSays('Put into practice, 1 time')).getByText('1 time'),
    ).toBeOnTheScreen();
  });

  it('shows a dash while it can’t load', async () => {
    fake.rpcResults.practice_status = { data: null, error: SERVER_ERROR };
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    expect(
      within(await statSays('Put into practice, not loaded')).getByText('–'),
    ).toBeOnTheScreen();
  });
});
