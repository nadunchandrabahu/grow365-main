import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { useEffect } from 'react';

import AppLayout from '@/app/(app)/_layout';
import HomeScreen from '@/app/(app)/index';
import AuthLayout from '@/app/(auth)/_layout';
import WelcomeRoute from '@/app/(auth)/welcome';
import RootLayout from '@/app/_layout';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// The env parser has its own tests (src/lib/__tests__/env.test.ts). Here we choose its result,
// and stand in for the network at the Supabase client.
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
  },
};

const ROUTES = {
  _layout: RootLayout,
  '(app)/_layout': AppLayout,
  '(app)/index': HomeScreen,
  '(app)/spike-reader': () => null,
  '(auth)/_layout': AuthLayout,
  '(auth)/welcome': WelcomeRoute,
};

let fake: ReturnType<typeof createFakeSupabase>;

function useFake(initialSession: Parameters<typeof createFakeSupabase>[0]) {
  fake = createFakeSupabase(initialSession);
  jest.mocked(getSupabase).mockReturnValue(fake.client);
}

beforeEach(() => {
  jest.mocked(getEnv).mockReset().mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReset().mockReturnValue(VALID_ENV.env);
  jest.mocked(getSupabase).mockReset();
  useFake(fakeSession());
});

describe('root layout: signed in', () => {
  it('renders the home route inside the root layout', async () => {
    await renderRouter(ROUTES, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'Grow365' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
    expect(screen.getByTestId('home-placeholder')).toBeOnTheScreen();
  });

  it('shows the primary tagline and the theme options on the placeholder home', async () => {
    await renderRouter(ROUTES, { initialUrl: '/' });

    expect(await screen.findByText('Following Jesus Every Day')).toBeOnTheScreen();
    expect(screen.getByLabelText('Theme').props.accessibilityRole).toBe('radiogroup');
    expect(screen.getAllByRole('radio')).toHaveLength(4);
  });

  it('checks the server with health() on the placeholder home', async () => {
    await renderRouter(ROUTES, { initialUrl: '/' });

    expect(await screen.findByText('Connected to the local server')).toBeOnTheScreen();
    expect(fake.rpc).toHaveBeenCalledWith('health');
  });

  it('links to the reader spike outside production only', async () => {
    await renderRouter(ROUTES, { initialUrl: '/' });
    expect(await screen.findByRole('link', { name: 'Open the reader spike' })).toBeOnTheScreen();
  });

  it('hides the reader spike link in production', async () => {
    if (VALID_ENV.ok) {
      jest.mocked(requireEnv).mockReturnValue({ ...VALID_ENV.env, appEnv: 'prod' });
    }
    await renderRouter(ROUTES, { initialUrl: '/' });
    expect(await screen.findByRole('header', { name: 'Grow365' })).toBeOnTheScreen();
    expect(screen.queryByTestId('home-spike-reader-link')).toBeNull();
  });

  it('sends a signed-in user away from the welcome screen to home', async () => {
    await renderRouter(ROUTES, { initialUrl: '/welcome' });

    expect(await screen.findByTestId('home-placeholder')).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
    expect(screen.queryByTestId('welcome-screen')).toBeNull();
  });

  it('signs out from home (this device only) and lands on the welcome screen', async () => {
    await renderRouter(ROUTES, { initialUrl: '/' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Sign out' }));

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(fake.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(screen).toHavePathname('/welcome');
    expect(screen.queryByTestId('home-placeholder')).toBeNull();
  });

  it('shows an error and stays on home when signing out fails', async () => {
    fake.auth.signOut.mockResolvedValueOnce({
      error: Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError' }),
    } as never);
    await renderRouter(ROUTES, { initialUrl: '/' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Sign out' }));

    expect(
      await screen.findByText('Couldn’t sign out. Check your connection and try again.'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('home-placeholder')).toBeOnTheScreen();
  });

  it('leaves the app when the session ends elsewhere (e.g. refresh token revoked)', async () => {
    await renderRouter(ROUTES, { initialUrl: '/' });
    expect(await screen.findByTestId('home-placeholder')).toBeOnTheScreen();

    await act(async () => fake.emit('SIGNED_OUT', null));

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(screen.queryByTestId('home-placeholder')).toBeNull();
  });

  it('clears cached server data on sign-out, so the next person never sees it', async () => {
    let client: QueryClient | null = null;
    function CacheProbe() {
      const queryClient = useQueryClient();
      useEffect(() => {
        client = queryClient;
        queryClient.setQueryData(['private', 'thing'], 'alice data');
      }, [queryClient]);
      return null;
    }
    function HomeWithProbe() {
      return (
        <>
          <HomeScreen />
          <CacheProbe />
        </>
      );
    }

    await renderRouter({ ...ROUTES, '(app)/index': HomeWithProbe }, { initialUrl: '/' });
    expect(await screen.findByTestId('home-placeholder')).toBeOnTheScreen();
    await waitFor(() => expect(client?.getQueryData(['private', 'thing'])).toBe('alice data'));

    await act(async () => fake.emit('SIGNED_OUT', null));

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    await waitFor(() => expect(client?.getQueryCache().getAll()).toHaveLength(0));
  });
});

describe('root layout: signed out', () => {
  beforeEach(() => useFake(null));

  it('sends a signed-out user from home to the welcome screen', async () => {
    await renderRouter(ROUTES, { initialUrl: '/' });

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(screen).toHavePathname('/welcome');
    expect(screen.getByRole('header', { name: 'Grow365' })).toBeOnTheScreen();
    expect(screen.getByText('Following Jesus Every Day')).toBeOnTheScreen();
    expect(screen.queryByTestId('home-placeholder')).toBeNull();
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it('keeps signed-out users out of other app screens too', async () => {
    await renderRouter(ROUTES, { initialUrl: '/spike-reader' });

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(screen).toHavePathname('/welcome');
  });

  it('signs in with the trimmed email and moves to home', async () => {
    await renderRouter(ROUTES, { initialUrl: '/' });

    await fireEvent.changeText(await screen.findByLabelText('Email'), '  alice@test.local ');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'grow365-local-1');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() =>
      expect(fake.auth.signInWithPassword).toHaveBeenCalledWith({
        email: 'alice@test.local',
        password: 'grow365-local-1',
      }),
    );
    await act(async () => fake.emit('SIGNED_IN', fakeSession()));

    expect(await screen.findByTestId('home-placeholder')).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
  });

  it('asks for both fields before calling the server', async () => {
    await renderRouter(ROUTES, { initialUrl: '/' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Enter your email and password.')).toBeOnTheScreen();
    expect(fake.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('shows a friendly message for wrong credentials and never echoes the password', async () => {
    fake.auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: Object.assign(new Error('Invalid login credentials'), {
        name: 'AuthApiError',
        status: 400,
        code: 'invalid_credentials',
      }),
    } as never);
    await renderRouter(ROUTES, { initialUrl: '/' });

    await fireEvent.changeText(await screen.findByLabelText('Email'), 'alice@test.local');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong-pass-9');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByText('That email and password don’t match an account.'),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/wrong-pass-9/)).toBeNull();
    expect(screen.getByTestId('welcome-screen')).toBeOnTheScreen();
  });

  it('shows an offline message when the server can’t be reached', async () => {
    fake.auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: Object.assign(new Error('Failed to fetch'), {
        name: 'AuthRetryableFetchError',
        status: 0,
      }),
    } as never);
    await renderRouter(ROUTES, { initialUrl: '/' });

    await fireEvent.changeText(await screen.findByLabelText('Email'), 'alice@test.local');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'grow365-local-1');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByText('Can’t reach the server. Check your connection and try again.'),
    ).toBeOnTheScreen();
  });
});

describe('root layout: before the stored session is read', () => {
  it('shows neither the app nor the welcome screen', async () => {
    useFake(undefined);
    await renderRouter(ROUTES, { initialUrl: '/' });

    // Give effects a chance to run; nothing may render until the session is known.
    await act(async () => {});
    expect(screen.queryByTestId('home-placeholder')).toBeNull();
    expect(screen.queryByTestId('welcome-screen')).toBeNull();
    expect(fake.rpc).not.toHaveBeenCalled();
  });
});

describe('root layout: invalid settings', () => {
  it('shows a configuration error screen instead of the app when settings are invalid', async () => {
    jest.mocked(getEnv).mockReturnValue({
      ok: false,
      problems: [
        { variable: 'EXPO_PUBLIC_SUPABASE_URL', message: 'is missing' },
        {
          variable: 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
          message: 'must be a publishable key (starts with sb_publishable_)',
        },
      ],
    });

    await renderRouter(ROUTES, { initialUrl: '/' });

    expect(
      await screen.findByRole('header', { name: 'This build is missing its settings' }),
    ).toBeOnTheScreen();
    expect(screen.getByText(/EXPO_PUBLIC_SUPABASE_URL/)).toBeOnTheScreen();
    expect(screen.getByText(/EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY/)).toBeOnTheScreen();
    expect(screen.queryByTestId('home-placeholder')).toBeNull();
    expect(screen.queryByTestId('welcome-screen')).toBeNull();
    expect(getSupabase).not.toHaveBeenCalled();
  });
});
