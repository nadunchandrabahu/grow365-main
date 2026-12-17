import { fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import * as WebBrowser from 'expo-web-browser';
import { Dimensions } from 'react-native';

import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeNetworkError, fakeSession } from '@/test/fakeSupabase';

// Profile's rows and links (tasks 1.4–1.6, 5.1, 5.2). The header itself is in EditProfile.test.tsx.
jest.mock('@/lib/env', () => ({
  ...jest.requireActual('@/lib/env'),
  getEnv: jest.fn(),
  requireEnv: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({
  ...jest.requireActual('@/lib/supabase'),
  getSupabase: jest.fn(),
}));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({})) }));
// The app config isn't embedded under Jest; the version comes from app.config.ts on devices.
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.0.0' } },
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

let fake: ReturnType<typeof createFakeSupabase>;

beforeEach(() => {
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

describe('profile', () => {
  it('opens from home', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await fireEvent.press(await screen.findByRole('link', { name: 'Profile' }));

    // Since 5.1 the page is headed by the person's name.
    expect(await screen.findByRole('header', { name: 'Alice' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/profile');
  });

  it('shows the signed-in email, Change password and Sign out', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });

    expect(await screen.findByText('alice@test.local')).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: 'Change password' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeOnTheScreen();
  });

  it('draws Change password and Profile as framed rows, not bare text', async () => {
    // Regression: <Link asChild> dropped Pressable's style function, so these lost their frames.
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    // Since 6.1ai the photo is the round end of Home's bar, which carries the frame.
    expect(await screen.findByTestId('home-actions')).toHaveStyle({ borderWidth: 1 });
    expect(
      within(screen.getByTestId('home-actions')).getByTestId('home-profile-link'),
    ).toBeTruthy();

    await fireEvent.press(screen.getByRole('link', { name: 'Profile' }));
    expect(await screen.findByTestId('profile-change-password')).toHaveStyle({
      flexDirection: 'row',
    });
  });

  it.each([
    ['Privacy Policy', 'privacy'],
    ['Terms of Use', 'terms'],
    ['Frequently asked questions', 'faq'],
    ['Help and contact', 'support'],
  ])('opens %s built into the app, not the browser (task 1.6; 2026-12-17)', async (name, slug) => {
    jest.mocked(WebBrowser.openBrowserAsync).mockClear();
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    await fireEvent.press(await screen.findByRole('link', { name }));

    expect(await screen.findByTestId(`legal-page-${slug}`)).toBeOnTheScreen();
    expect(screen).toHavePathname(`/legal/${slug}`);
    expect(screen.getByRole('header', { name })).toBeOnTheScreen();
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
  });

  it('signs out on this device only and lands on the welcome screen', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign out' }));

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(fake.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(screen).toHavePathname('/welcome');
  });

  it('shows an error and stays on Profile when signing out fails', async () => {
    fake.auth.signOut.mockResolvedValueOnce({ error: fakeNetworkError() } as never);
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign out' }));

    expect(
      await screen.findByText('Couldn’t sign out. Check your connection and try again.'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('profile-screen')).toBeOnTheScreen();
  });

  // Moved from the placeholder home in task 2.4 (Appearance is refined in 5.2).
  it('lists Edit profile and Appearance (with the current theme), and the app version', async () => {
    // The theme options themselves moved to their own screen in 5.2 (Appearance.test.tsx).
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    expect(await screen.findByRole('link', { name: 'Edit profile' })).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: 'Appearance: System' })).toBeOnTheScreen();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByText('Grow365 version 1.0.0')).toBeOnTheScreen();
  });

  // Redesign (2026-12-03): titled cards of rows, as in Group info.
  it('groups the rows under Account, Settings and About; the policies open in the app', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    await screen.findByRole('link', { name: 'Edit profile' });
    ['Account', 'Settings', 'About'].forEach((title) =>
      expect(screen.getByRole('header', { name: title })).toBeOnTheScreen(),
    );
    // Built into the app since 2026-12-17: no "Opens in your browser" any more.
    for (const name of [
      'Privacy Policy',
      'Terms of Use',
      'Frequently asked questions',
      'Help and contact',
    ]) {
      expect(screen.getByRole('link', { name })).not.toHaveProp('accessibilityHint');
    }
    expect(screen.getByRole('link', { name: 'Edit profile' })).not.toHaveProp('accessibilityHint');
  });

  it('shows the developer tools outside production: the server check', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    expect(await screen.findByText('Connected to the local server')).toBeOnTheScreen();
    expect(fake.rpc).toHaveBeenCalledWith('health');
    // The Phase 0 reader spike and its link were removed on 2026-12-13.
    expect(screen.queryByTestId('profile-spike-reader-link')).toBeNull();
  });

  it('hides the developer tools in production', async () => {
    if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue({ ...VALID_ENV.env, appEnv: 'prod' });
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    expect(await screen.findByTestId('profile-screen')).toBeOnTheScreen();
    expect(screen.queryByTestId('profile-spike-reader-link')).toBeNull();
    expect(screen.queryByTestId('server-status')).toBeNull();
  });

  it('is only for signed-in people', async () => {
    fake = createFakeSupabase(null);
    jest.mocked(getSupabase).mockReturnValue(fake.client);
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(screen.queryByTestId('profile-screen')).toBeNull();
  });
});

describe('the streak numbers, each a way in (6.1aj)', () => {
  beforeEach(() => {
    fake.rpcResults.get_my_streak = {
      data: [{ current: 3, longest: 9, today_completed: true }],
      error: null,
    };
    fake.rpcResults.my_streak_days = { data: [], error: null };
    fake.rpcResults.my_longest_streak_days = { data: [], error: null };
  });

  it('the current streak opens the streak page', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    const current = await screen.findByRole('link', { name: 'Current streak, 3 days' });
    expect(current).toHaveProp('accessibilityHint', 'Opens your streak');
    // Today is read: the leaf is lit, as on Home's bar.
    expect(screen.getByTestId('profile-streak-leaf-lit')).toBeOnTheScreen();
    await fireEvent.press(current);
    expect(screen).toHavePathname('/streak');
    expect(await screen.findByTestId('streak-screen')).toBeOnTheScreen();
  });

  describe('at different text sizes', () => {
    const windowAt = (fontScale: number) =>
      jest
        .spyOn(Dimensions, 'get')
        .mockReturnValue({ width: 412, height: 915, scale: 3, fontScale });
    afterEach(() => jest.restoreAllMocks());

    it('shows the numbers side by side at the usual text size', async () => {
      windowAt(1);
      await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
      const longest = await screen.findByRole('link', { name: 'Longest streak, 9 days' });
      expect(longest).not.toHaveStyle({ flexDirection: 'row' });
    });

    it('stacks the numbers as rows at large text sizes, so no word is split', async () => {
      windowAt(2);
      await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
      const longest = await screen.findByRole('link', { name: 'Longest streak, 9 days' });
      expect(longest).toHaveStyle({ flexDirection: 'row' });
      await fireEvent.press(longest);
      expect(screen).toHavePathname('/streak/longest');
    });
  });

  it('the longest streak opens the longest-streak page', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    const longest = await screen.findByRole('link', { name: 'Longest streak, 9 days' });
    expect(longest).toHaveProp('accessibilityHint', 'Opens your longest streak');
    await fireEvent.press(longest);
    expect(screen).toHavePathname('/streak/longest');
    expect(await screen.findByTestId('longest-screen')).toBeOnTheScreen();
  });

  it('shows the leaf unlit before today is read', async () => {
    fake.rpcResults.get_my_streak = {
      data: [{ current: 3, longest: 9, today_completed: false }],
      error: null,
    };
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    expect(await screen.findByTestId('profile-streak-leaf')).toBeOnTheScreen();
    expect(
      screen.getByTestId('profile-practice-bolt', { includeHiddenElements: true }),
    ).toBeTruthy();
  });
});
