import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import {
  createFakeSupabase,
  fakeAuthError,
  fakeNetworkError,
  fakeSession,
} from '@/test/fakeSupabase';

// Task 1.4. Env and the Supabase client are the boundaries; the screens, form, mutation, error
// mapping and route guards are real. Error shapes come from the local stack (1.4 probe).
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

const EMAIL = 'alice@test.local';
const CURRENT = 'oldpass11';
const NEW = 'newpass22';

let fake: ReturnType<typeof createFakeSupabase>;

beforeEach(() => {
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  fake = createFakeSupabase(fakeSession(EMAIL));
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

async function open(url: string) {
  await renderRouter(APP_ROUTES, { initialUrl: url });
}

async function type(label: string, value: string) {
  await fireEvent.changeText(await screen.findByLabelText(label), value);
}

async function press(name: string | RegExp, role: 'button' | 'link' = 'button') {
  await fireEvent.press(await screen.findByRole(role, { name }));
}

async function fill(current = CURRENT, next = NEW, confirm = next) {
  await type('Current password', current);
  await type('New password', next);
  await type('Confirm new password', confirm);
}

function serverCalls() {
  return [fake.auth.signInWithPassword, fake.auth.updateUser, fake.auth.signOut].map(
    (mock) => mock.mock.calls.length,
  );
}

describe('change password', () => {
  it('opens from Profile', async () => {
    await open('/profile');
    await press('Change password', 'link');
    expect(await screen.findByRole('header', { name: 'Change password' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/profile/change-password');
  });

  it('shows every field problem and doesn’t call the server', async () => {
    await open('/profile/change-password');
    await press('Change password');

    expect(await screen.findByText('Enter your current password.')).toBeOnTheScreen();
    expect(screen.getByText('Use at least 8 characters.')).toBeOnTheScreen();
    expect(serverCalls()).toEqual([0, 0, 0]);
  });

  it('checks the new password rules, the match and that it differs, before sending', async () => {
    await open('/profile/change-password');

    await fill(CURRENT, 'onlyletters');
    await press('Change password');
    expect(await screen.findByText('Use letters and numbers.')).toBeOnTheScreen();

    await fill(CURRENT, NEW, 'newpass23');
    await press('Change password');
    expect(await screen.findByText('The passwords don’t match.')).toBeOnTheScreen();

    await fill(CURRENT, CURRENT);
    await press('Change password');
    expect(
      await screen.findByText('Choose a new password that’s different from your current one.'),
    ).toBeOnTheScreen();

    expect(serverCalls()).toEqual([0, 0, 0]);
  });

  it('re-authenticates, saves the new password, then signs out other devices', async () => {
    await open('/profile/change-password');
    await fill();
    await press('Change password');

    expect(await screen.findByRole('header', { name: 'Password changed' })).toBeOnTheScreen();
    expect(
      screen.getByText(
        'You’re still signed in on this device. Any other devices have been signed out.',
      ),
    ).toBeOnTheScreen();

    expect(fake.auth.signInWithPassword).toHaveBeenCalledWith({ email: EMAIL, password: CURRENT });
    expect(fake.auth.updateUser).toHaveBeenCalledWith({ password: NEW });
    expect(fake.auth.signOut).toHaveBeenCalledWith({ scope: 'others' });
    const order = [fake.auth.signInWithPassword, fake.auth.updateUser, fake.auth.signOut].map(
      (mock) => mock.mock.invocationCallOrder[0],
    );
    expect(order).toEqual([...order].sort((a, b) => (a ?? 0) - (b ?? 0)));
    // Never the local or global scope: this device stays signed in.
    expect(fake.auth.signOut).toHaveBeenCalledTimes(1);

    await press('Done');
    expect(await screen.findByTestId('profile-screen')).toBeOnTheScreen();
    expect(screen).toHavePathname('/profile');
  });

  it('explains a wrong current password and changes nothing', async () => {
    fake.auth.signInWithPassword.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: fakeAuthError('invalid_credentials'),
    } as never);
    await open('/profile/change-password');
    await fill('wrongpass9');
    await press('Change password');

    expect(
      await screen.findByText('Your current password isn’t right. Check it and try again.'),
    ).toBeOnTheScreen();
    expect(fake.auth.updateUser).not.toHaveBeenCalled();
    expect(fake.auth.signOut).not.toHaveBeenCalled();
    expect(screen.getByTestId('change-password-screen')).toBeOnTheScreen();
  });

  it.each([
    [
      'a weak password',
      fakeAuthError('weak_password', 422, { name: 'AuthWeakPasswordError', reasons: ['length'] }),
      'Use at least 8 characters with letters and numbers.',
    ],
    [
      'a breached password',
      fakeAuthError('weak_password', 422, { name: 'AuthWeakPasswordError', reasons: ['pwned'] }),
      'That password has appeared in a data breach. Choose a different one.',
    ],
    [
      'the same password',
      fakeAuthError('same_password', 422),
      'Choose a new password that’s different from your current one.',
    ],
  ])('explains when the server refuses %s, and signs nothing out', async (_case, error, text) => {
    fake.auth.updateUser.mockResolvedValueOnce({ data: { user: null }, error } as never);
    await open('/profile/change-password');
    await fill();
    await press('Change password');

    expect(await screen.findByText(text)).toBeOnTheScreen();
    expect(fake.auth.signOut).not.toHaveBeenCalled();
    expect(screen.queryByRole('header', { name: 'Password changed' })).toBeNull();
  });

  it('says when the server can’t be reached', async () => {
    fake.auth.signInWithPassword.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: fakeNetworkError(),
    } as never);
    await open('/profile/change-password');
    await fill();
    await press('Change password');

    expect(
      await screen.findByText('Can’t reach the server. Check your connection and try again.'),
    ).toBeOnTheScreen();
    expect(fake.auth.updateUser).not.toHaveBeenCalled();
  });

  it('still reports success if signing out other devices fails after the password is saved', async () => {
    // Supabase already revokes other sessions when the password changes (1.4 probe), so the
    // explicit sign-out is a second guarantee, not the only one.
    fake.auth.signOut.mockResolvedValueOnce({ error: fakeNetworkError() } as never);
    await open('/profile/change-password');
    await fill();
    await press('Change password');

    expect(await screen.findByRole('header', { name: 'Password changed' })).toBeOnTheScreen();
    expect(fake.auth.updateUser).toHaveBeenCalledWith({ password: NEW });
  });

  it('can be retried after a refusal, re-authenticating again', async () => {
    fake.auth.updateUser.mockResolvedValueOnce({
      data: { user: null },
      error: fakeAuthError('weak_password', 422, {
        name: 'AuthWeakPasswordError',
        reasons: ['pwned'],
      }),
    } as never);
    await open('/profile/change-password');
    await fill(CURRENT, 'password1');
    await press('Change password');
    expect(
      await screen.findByText(
        'That password has appeared in a data breach. Choose a different one.',
      ),
    ).toBeOnTheScreen();

    await fill(CURRENT, NEW);
    await press('Change password');
    expect(await screen.findByRole('header', { name: 'Password changed' })).toBeOnTheScreen();
    await waitFor(() => expect(fake.auth.signInWithPassword).toHaveBeenCalledTimes(2));
    expect(fake.auth.updateUser).toHaveBeenLastCalledWith({ password: NEW });
  });

  it('is only for signed-in people', async () => {
    fake = createFakeSupabase(null);
    jest.mocked(getSupabase).mockReturnValue(fake.client);
    await open('/profile/change-password');

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(screen.queryByTestId('change-password-screen')).toBeNull();
  });
});
