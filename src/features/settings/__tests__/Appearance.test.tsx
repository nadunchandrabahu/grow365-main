import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';
import { themes } from '@/theme';
import { unsyncedThemeKey } from '@/theme/themeStore';

// Task 5.2 (R12): Profile → Appearance. The choice applies at once, is kept on this phone
// (AsyncStorage, mocked at the boundary in jest.setup.js) and saved to profiles.theme; after
// sign-in the account's theme wins unless this phone holds a choice that never reached it.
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

const USER_ID = fakeSession().user.id;
const OFFLINE = { message: 'TypeError: Network request failed', code: '' };

let fake: ReturnType<typeof createFakeSupabase>;

function themeUpdates() {
  return fake.updates.mock.calls
    .map(([call]) => call)
    .filter((c) => c.table === 'profiles' && 'theme' in c.patch)
    .map((c) => c.patch.theme);
}

/** What the AsyncStorage mock holds now (read synchronously, so it works inside waitFor). */
function stored(key: string): string | null {
  const storage = (AsyncStorage as unknown as { __INTERNAL_MOCK_STORAGE__: Record<string, string> })
    .__INTERNAL_MOCK_STORAGE__;
  return storage[key] ?? null;
}

function backgroundOf(testID: string): unknown {
  const style = [screen.getByTestId(testID).props.style].flat(Infinity) as (
    { backgroundColor?: string } | undefined
  )[];
  return style.reduce<unknown>((found, s) => s?.backgroundColor ?? found, undefined);
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

describe('Appearance (task 5.2)', () => {
  it('opens from Profile, whose row names the current theme', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });

    await fireEvent.press(await screen.findByRole('link', { name: 'Appearance: System' }));

    expect(await screen.findByRole('header', { name: 'Appearance' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/profile/appearance');
  });

  it('offers all nine themes as one radio group, with what each looks like', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/appearance' });

    expect((await screen.findByLabelText('Theme')).props.accessibilityRole).toBe('radiogroup');
    const options = screen.getAllByRole('radio');
    expect(options.map((o) => o.props.accessibilityLabel)).toEqual([
      'System theme',
      'Light theme',
      'Cream theme',
      'Dark theme',
      'Olive theme',
      'Retro theme',
      'Sage theme',
      'Starlight theme',
      'Vineyard theme',
    ]);
    expect(options[0].props.accessibilityHint).toBe('Matches your phone’s light or dark setting.');
    expect(screen.getByRole('radio', { name: 'System theme' })).toBeChecked();
    expect(
      screen.getByText('Choose how Grow365 looks. Studies keep their own design.'),
    ).toBeOnTheScreen();
  });

  it('applies a choice at once, keeps it on this phone and saves it to the account', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/appearance' });

    await fireEvent.press(await screen.findByRole('radio', { name: 'Dark theme' }));

    expect(screen.getByRole('radio', { name: 'Dark theme' })).toBeChecked();
    expect(backgroundOf('appearance-screen')).toBe(themes.dark.colors.background);
    await waitFor(() => expect(stored('grow365-theme')).toBe('dark'));
    await waitFor(() => expect(themeUpdates()).toEqual(['dark']));
    await waitFor(() => expect(stored(unsyncedThemeKey(USER_ID))).toBeNull());
    expect(screen.queryByTestId('appearance-not-synced')).toBeNull();
  });

  it.each([
    ['Olive', 'olive'],
    ['Retro', 'retro'],
    ['Sage', 'sage'],
    ['Starlight', 'starlight'],
    ['Vineyard', 'vineyard'],
  ] as const)('applies and saves the %s theme', async (label, name) => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/appearance' });

    await fireEvent.press(await screen.findByRole('radio', { name: `${label} theme` }));

    expect(screen.getByRole('radio', { name: `${label} theme` })).toBeChecked();
    expect(backgroundOf('appearance-screen')).toBe(themes[name].colors.background);
    await waitFor(() => expect(stored('grow365-theme')).toBe(name));
    await waitFor(() => expect(themeUpdates()).toEqual([name]));
  });

  it('reads a theme this version doesn’t know as System, and still loads the profile', async () => {
    fake.profileRow.theme = 'neon' as never;

    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });

    expect(await screen.findByRole('header', { name: 'Alice' })).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: 'Appearance: System' })).toBeOnTheScreen();
  });

  it('keeps an offline choice on this phone and marks it for the account later', async () => {
    fake.updateResults.profiles = () => ({ data: null, error: OFFLINE });
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/appearance' });

    await fireEvent.press(await screen.findByRole('radio', { name: 'Cream theme' }));

    expect(backgroundOf('appearance-screen')).toBe(themes.cream.colors.background);
    expect(
      await screen.findByText(
        'Saved on this phone. It’ll be saved to your account next time you’re online.',
      ),
    ).toBeOnTheScreen();
    expect(stored(unsyncedThemeKey(USER_ID))).toBe('cream');
    expect(stored('grow365-theme')).toBe('cream');
  });

  it('opens in the theme kept on this phone', async () => {
    await AsyncStorage.setItem('grow365-theme', 'cream');
    fake.profileRow.theme = 'cream';

    await renderRouter(APP_ROUTES, { initialUrl: '/profile/appearance' });

    expect(await screen.findByRole('radio', { name: 'Cream theme' })).toBeChecked();
    expect(backgroundOf('appearance-screen')).toBe(themes.cream.colors.background);
  });

  it('takes the account’s theme after signing in on a phone that has none', async () => {
    fake.profileRow.theme = 'dark';

    await renderRouter(APP_ROUTES, { initialUrl: '/profile/appearance' });

    await waitFor(() => expect(screen.getByRole('radio', { name: 'Dark theme' })).toBeChecked());
    await waitFor(() => expect(stored('grow365-theme')).toBe('dark'));
    expect(themeUpdates()).toEqual([]);
  });

  it('sends a choice that never reached the account instead of taking the older one', async () => {
    await AsyncStorage.setItem('grow365-theme', 'dark');
    await AsyncStorage.setItem(unsyncedThemeKey(USER_ID), 'dark');
    fake.profileRow.theme = 'light';

    await renderRouter(APP_ROUTES, { initialUrl: '/profile/appearance' });

    await waitFor(() => expect(themeUpdates()).toEqual(['dark']));
    expect(screen.getByRole('radio', { name: 'Dark theme' })).toBeChecked();
    await waitFor(() => expect(stored(unsyncedThemeKey(USER_ID))).toBeNull());
  });
});
