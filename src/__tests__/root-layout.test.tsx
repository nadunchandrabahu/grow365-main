import { renderRouter, screen } from 'expo-router/testing-library';

import RootLayout from '@/app/_layout';
import HomeScreen from '@/app/index';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase, type AppSupabaseClient } from '@/lib/supabase';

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

const rpc = jest.fn();

beforeEach(() => {
  jest.mocked(getEnv).mockReset().mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  rpc.mockReset().mockResolvedValue({ data: 'ok', error: null });
  jest
    .mocked(getSupabase)
    .mockReset()
    .mockReturnValue({ rpc } as unknown as AppSupabaseClient);
});

describe('root layout', () => {
  it('renders the home route inside the root layout', async () => {
    await renderRouter(
      {
        _layout: RootLayout,
        index: HomeScreen,
      },
      { initialUrl: '/' },
    );

    expect(screen).toHavePathname('/');
    expect(await screen.findByRole('header', { name: 'Grow365' })).toBeOnTheScreen();
  });

  it('shows the primary tagline and the theme options on the placeholder home', async () => {
    await renderRouter({ _layout: RootLayout, index: HomeScreen }, { initialUrl: '/' });

    expect(await screen.findByText('Following Jesus Every Day')).toBeOnTheScreen();
    expect(screen.getByLabelText('Theme').props.accessibilityRole).toBe('radiogroup');
    expect(screen.getAllByRole('radio')).toHaveLength(4);
  });

  it('checks the server with health() on the placeholder home', async () => {
    await renderRouter({ _layout: RootLayout, index: HomeScreen }, { initialUrl: '/' });

    expect(await screen.findByText('Connected to the local server')).toBeOnTheScreen();
    expect(rpc).toHaveBeenCalledWith('health');
  });

  it('links to the reader spike outside production only', async () => {
    await renderRouter({ _layout: RootLayout, index: HomeScreen }, { initialUrl: '/' });
    expect(await screen.findByRole('link', { name: 'Open the reader spike' })).toBeOnTheScreen();
  });

  it('hides the reader spike link in production', async () => {
    if (VALID_ENV.ok) {
      jest.mocked(requireEnv).mockReturnValue({ ...VALID_ENV.env, appEnv: 'prod' });
    }
    await renderRouter({ _layout: RootLayout, index: HomeScreen }, { initialUrl: '/' });
    expect(await screen.findByRole('header', { name: 'Grow365' })).toBeOnTheScreen();
    expect(screen.queryByTestId('home-spike-reader-link')).toBeNull();
  });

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

    await renderRouter({ _layout: RootLayout, index: HomeScreen }, { initialUrl: '/' });

    expect(
      await screen.findByRole('header', { name: 'This build is missing its settings' }),
    ).toBeOnTheScreen();
    expect(screen.getByText(/EXPO_PUBLIC_SUPABASE_URL/)).toBeOnTheScreen();
    expect(screen.getByText(/EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY/)).toBeOnTheScreen();
    expect(screen.queryByTestId('home-placeholder')).toBeNull();
    expect(getSupabase).not.toHaveBeenCalled();
  });
});
