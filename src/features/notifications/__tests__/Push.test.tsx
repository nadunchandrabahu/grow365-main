import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { notifyManager } from '@tanstack/react-query';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// Task 5.4 (R9): this phone's push token is saved to the account after sign-in, only on a real
// phone and only once notifications are allowed (the app never asks just for this), and removed
// on sign-out. Env, the Supabase client, expo-device, expo-constants and expo-notifications are
// the boundaries.
jest.mock('@/lib/env', () => ({
  ...jest.requireActual('@/lib/env'),
  getEnv: jest.fn(),
  requireEnv: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({
  ...jest.requireActual('@/lib/supabase'),
  getSupabase: jest.fn(),
}));
jest.mock('expo-device', () => ({ __esModule: true, isDevice: true }));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.0.0', extra: { eas: { projectId: 'test-project-id' } } } },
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
const TOKEN = 'ExponentPushToken[test-phone-token-1]';

// renderRouter switches Jest's fake timers on, and each test's call installs a new clock.
// TanStack Query hands its updates to screens on a zero-delay timer, so an update queued as a
// sign-out test ended (the cache is cleared at sign-out) sat on the old clock for good, and the
// next test's app never rendered (found in 6.1i, when the Groups tab's unread count added one more
// such update). Here updates go out on a microtask, which fake timers don't hold back. Other files
// keep the default: their tests watch loading states that the timer lets them see.
notifyManager.setScheduler(queueMicrotask);

type NotificationsMock = typeof Notifications & {
  __mock: {
    setPermission: (permission: string, canAskAgain?: boolean) => void;
    answerPromptWith: (answer: string) => void;
    renewToken: (token: string) => void;
  };
};
const phone = (Notifications as NotificationsMock).__mock;

let fake: ReturnType<typeof createFakeSupabase>;

function registrations() {
  return fake.rpc.mock.calls.filter(([name]) => name === 'register_push_token').map(([, a]) => a);
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  fake.rpcResults.register_push_token = { data: null, error: null };
  jest.mocked(getSupabase).mockReturnValue(fake.client);
  jest.replaceProperty(Device, 'isDevice', true);
});

afterEach(() => jest.restoreAllMocks());

describe('registering this phone for group pushes (R9)', () => {
  it('saves the token after sign-in when notifications are allowed', async () => {
    phone.setPermission('granted');
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await waitFor(() =>
      expect(registrations()).toContainEqual({ p_token: TOKEN, p_platform: 'ios' }),
    );
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({
      projectId: 'test-project-id',
    });
    expect(await AsyncStorage.getItem('grow365-push-token')).toBe(TOKEN);
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('does nothing, and never asks, while notifications aren’t allowed', async () => {
    phone.setPermission('undetermined');
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await screen.findByTestId('home-screen');
    await act(async () => undefined);
    expect(registrations()).toEqual([]);
    expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('does nothing on a simulator or emulator', async () => {
    jest.replaceProperty(Device, 'isDevice', false);
    phone.setPermission('granted');
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await screen.findByTestId('home-screen');
    await act(async () => undefined);
    expect(registrations()).toEqual([]);
  });

  it('registers the moment the person allows notifications in the app', async () => {
    phone.answerPromptWith('granted');
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/notifications' });
    await fireEvent.press(await screen.findByRole('switch', { name: 'Daily reminder' }));
    await waitFor(() =>
      expect(registrations()).toContainEqual({ p_token: TOKEN, p_platform: 'ios' }),
    );
  });

  it('registers a renewed token', async () => {
    phone.setPermission('granted');
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await waitFor(() => expect(registrations()).toHaveLength(1));
    const renewed = 'ExponentPushToken[test-phone-token-2]';
    await act(async () => phone.renewToken(renewed));
    await waitFor(() =>
      expect(registrations()).toContainEqual({ p_token: renewed, p_platform: 'ios' }),
    );
  });

  it('fetching the token is not a renewal: one registration per opening, no loop', async () => {
    // Fetching the token makes the OS report it to the token listener again. Treated as a new
    // token, that fetched again, for ever: about 10 registrations a second while the app was open
    // (1.2 million on cloud dev by 2026-12-15), which slowed the whole app.
    phone.setPermission('granted');
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await waitFor(() => expect(registrations()).toHaveLength(1));
    for (let i = 0; i < 10; i++) {
      await act(async () => {
        await jest.advanceTimersByTimeAsync(100);
      });
    }
    expect(registrations()).toHaveLength(1);
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledTimes(1);
  });

  it('a failed registration (no push service yet, or offline) is quiet and harmless', async () => {
    phone.setPermission('granted');
    fake.rpcResults.register_push_token = { data: null, error: { message: 'x', code: 'P0001' } };
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await waitFor(() => expect(registrations()).toHaveLength(1));
    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen();
    expect(await AsyncStorage.getItem('grow365-push-token')).toBeNull();
  });
});

describe('signing out (R9: the next person on this phone gets nothing of the last one’s)', () => {
  it('removes this phone’s token from the account, then signs out', async () => {
    phone.setPermission('granted');
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    await waitFor(async () => expect(await AsyncStorage.getItem('grow365-push-token')).toBe(TOKEN));
    // Profile first, as a person sees it, so none of its loading runs on past the sign-out.
    await screen.findByTestId('profile-screen');
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign out' }));

    await waitFor(() =>
      expect(fake.deletes).toHaveBeenCalledWith('push_tokens', 'expo_token', TOKEN),
    );
    const deleteOrder = fake.deletes.mock.invocationCallOrder[0];
    const signOutOrder = jest.mocked(fake.auth.signOut).mock.invocationCallOrder[0];
    expect(deleteOrder).toBeLessThan(signOutOrder);
    expect(await AsyncStorage.getItem('grow365-push-token')).toBeNull();
    // Let the sign-out finish (Welcome shows) so none of it runs on into the next test.
    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
  });

  it('keeps the token on the phone when the server didn’t remove it, so it can be cleared later', async () => {
    phone.setPermission('granted');
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    await waitFor(async () => expect(await AsyncStorage.getItem('grow365-push-token')).toBe(TOKEN));
    fake.deletes.mockResolvedValueOnce({
      error: { message: 'TypeError: Network request failed', code: '' },
    });
    // Profile first, as a person sees it, so none of its loading runs on past the sign-out.
    await screen.findByTestId('profile-screen');
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(fake.auth.signOut).toHaveBeenCalled());
    expect(await AsyncStorage.getItem('grow365-push-token')).toBe(TOKEN);
    // Let the sign-out finish (Welcome shows) so none of it runs on into the next test.
    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
  });

  it('signs out normally on a phone that never registered', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    // Profile first, as a person sees it, so none of its loading runs on past the sign-out.
    await screen.findByTestId('profile-screen');
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(fake.auth.signOut).toHaveBeenCalled());
    expect(fake.deletes).not.toHaveBeenCalledWith(
      'push_tokens',
      expect.anything(),
      expect.anything(),
    );
    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
  });
});
