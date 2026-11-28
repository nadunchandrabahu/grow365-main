import { useQueryClient, type QueryClient } from '@tanstack/react-query';

import HomeScreen from '@/app/(app)/index';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { useEffect } from 'react';

import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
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

const ROUTES = APP_ROUTES;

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

  it('signs out from Profile (this device only) and lands on the welcome screen', async () => {
    // Sign out moved from the placeholder home to Profile in task 1.4 (SPEC §2).
    await renderRouter(ROUTES, { initialUrl: '/profile' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Sign out' }));

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(fake.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(screen).toHavePathname('/welcome');
    expect(screen.queryByTestId('profile-screen')).toBeNull();
  });

  it('shows an error and stays on Profile when signing out fails', async () => {
    fake.auth.signOut.mockResolvedValueOnce({
      error: Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError' }),
    } as never);
    await renderRouter(ROUTES, { initialUrl: '/profile' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Sign out' }));

    expect(
      await screen.findByText('Couldn’t sign out. Check your connection and try again.'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('profile-screen')).toBeOnTheScreen();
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

  it('sends a signed-in user away from the other auth screens too', async () => {
    useFake(fakeSession());
    await renderRouter(ROUTES, { initialUrl: '/sign-up' });
    expect(await screen.findByTestId('home-placeholder')).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
  });

  it.each(['/spike-reader', '/profile', '/profile/change-password'])(
    'keeps signed-out users out of other app screens too (%s)',
    async (url) => {
      await renderRouter(ROUTES, { initialUrl: url });

      expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
      expect(screen).toHavePathname('/welcome');
    },
  );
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
