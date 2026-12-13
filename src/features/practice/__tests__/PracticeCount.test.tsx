import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import * as dates from '@/lib/dates';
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
  fake.rpcResults.practice_count = { data: 3, error: null };
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Home: the "I did it" chip', () => {
  it('shows the mark and the count left of the streak', async () => {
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
    expect(ids.indexOf('practice-chip')).toBeLessThan(ids.indexOf('streak-chip'));
  });

  it('says "1 study" for the first one', async () => {
    fake.rpcResults.practice_count = { data: 1, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    expect(await screen.findByLabelText('You’ve put 1 study into practice')).toHaveTextContent('1');
  });

  it('stays hidden at 0', async () => {
    fake.rpcResults.practice_count = { data: 0, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    expect(await screen.findByTestId('streak-chip')).toBeOnTheScreen();
    await waitFor(() => expect(fake.rpc).toHaveBeenCalledWith('practice_count'));
    expect(screen.queryByTestId('practice-chip')).toBeNull();
  });

  it('stays hidden when the count can’t load', async () => {
    fake.rpcResults.practice_count = { data: null, error: SERVER_ERROR };
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    expect(await screen.findByTestId('streak-chip')).toBeOnTheScreen();
    await waitFor(() => expect(fake.rpc).toHaveBeenCalledWith('practice_count'));
    expect(screen.queryByTestId('practice-chip')).toBeNull();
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
    fake.rpcResults.practice_count = { data: 1, error: null };
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    expect(
      within(await statSays('Put into practice, 1 time')).getByText('1 time'),
    ).toBeOnTheScreen();
  });

  it('shows a dash while it can’t load', async () => {
    fake.rpcResults.practice_count = { data: null, error: SERVER_ERROR };
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    expect(
      within(await statSays('Put into practice, not loaded')).getByText('–'),
    ).toBeOnTheScreen();
  });
});
