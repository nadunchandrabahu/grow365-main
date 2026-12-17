import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import * as WebBrowser from 'expo-web-browser';

import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import {
  createFakeSupabase,
  fakeAuthError,
  fakeNetworkError,
  fakeSession,
} from '@/test/fakeSupabase';

// Env and the Supabase client are the boundaries; the screens, forms, hooks, error mapping and
// route guards are all real.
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
  fake = createFakeSupabase(null);
  jest.mocked(getSupabase).mockReturnValue(fake.client);
  jest.mocked(WebBrowser.openBrowserAsync).mockClear();
});

async function open(url: string) {
  await renderRouter(APP_ROUTES, { initialUrl: url });
}

async function type(label: string, value: string) {
  await fireEvent.changeText(await screen.findByLabelText(label), value);
}

async function press(name: string | RegExp, role: 'button' | 'link' | 'checkbox' = 'button') {
  await fireEvent.press(await screen.findByRole(role, { name }));
}

describe('welcome', () => {
  it('offers Create account and Sign in', async () => {
    await open('/');
    expect(await screen.findByRole('header', { name: 'Grow365' })).toBeOnTheScreen();
    expect(screen.getByText('Following Jesus Every Day')).toBeOnTheScreen();
    // The app logo sits above the name; decorative, so it's hidden from screen readers.
    expect(screen.getByTestId('welcome-logo', { includeHiddenElements: true })).toBeOnTheScreen();

    await press('Create account');
    expect(await screen.findByRole('header', { name: 'Create your account' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/sign-up');
  });

  it('goes to sign in', async () => {
    await open('/welcome');
    await press('Sign in');
    expect(await screen.findByRole('header', { name: 'Sign in' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/sign-in');
  });
});

describe('sign up', () => {
  async function fillValidSignUp() {
    await type('Your name', '  Alice ');
    await type('Email', ' new.person@test.local ');
    await type('Password', 'grow365abc');
    await press(/I agree to the Terms of Use and Privacy Policy/, 'checkbox');
  }

  it('shows every field problem and doesn’t call the server', async () => {
    await open('/sign-up');
    await press('Create account');

    expect(await screen.findByText('Enter your name.')).toBeOnTheScreen();
    expect(screen.getByText('Enter your email address.')).toBeOnTheScreen();
    expect(screen.getByText('Use at least 8 characters.')).toBeOnTheScreen();
    expect(
      screen.getByText('Accept the Terms of Use and Privacy Policy to continue.'),
    ).toBeOnTheScreen();
    expect(fake.auth.signUp).not.toHaveBeenCalled();
  });

  it('checks the password rules before sending', async () => {
    await open('/sign-up');
    await type('Your name', 'Alice');
    await type('Email', 'alice@');
    await type('Password', 'lettersonly');
    await press('Create account');

    expect(await screen.findByText('Enter a valid email address.')).toBeOnTheScreen();
    expect(screen.getByText('Use letters and numbers.')).toBeOnTheScreen();
    expect(fake.auth.signUp).not.toHaveBeenCalled();
  });

  it('creates the account with the profile metadata, then asks for the code', async () => {
    await open('/sign-up');
    await fillValidSignUp();
    await press('Create account');

    await waitFor(() =>
      expect(fake.auth.signUp).toHaveBeenCalledWith({
        email: 'new.person@test.local',
        password: 'grow365abc',
        options: {
          data: {
            display_name: 'Alice',
            terms_accepted: true,
            timezone: expect.any(String),
          },
        },
      }),
    );
    expect(await screen.findByRole('header', { name: 'Check your email' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/verify-email');
    expect(screen.getByText(/new\.person@test\.local/)).toBeOnTheScreen();
  });

  it('lets the person see the password they typed', async () => {
    await open('/sign-up');
    await type('Password', 'grow365abc');
    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(true);
    await press('Show password');
    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(false);
    expect(await screen.findByRole('button', { name: 'Hide password' })).toBeOnTheScreen();
  });

  it('opens the Terms of Use and Privacy Policy', async () => {
    await open('/sign-up');
    await press('Terms of Use', 'link');
    // Built into the app (2026-12-17), so they open signed out, offline and in every build.
    expect(await screen.findByTestId('legal-page-terms')).toBeOnTheScreen();
    expect(screen).toHavePathname('/legal/terms');
    await act(async () => router.back());
    await press('Privacy Policy', 'link');
    expect(await screen.findByTestId('legal-page-privacy')).toBeOnTheScreen();
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
  });

  it.each([
    [
      fakeAuthError('user_already_exists', 422),
      'An account with this email already exists. Sign in instead.',
    ],
    [
      fakeAuthError('weak_password', 422, { name: 'AuthWeakPasswordError', reasons: ['pwned'] }),
      'That password has appeared in a data breach. Choose a different one.',
    ],
    [
      Object.assign(new Error('Database error saving new user'), {
        name: 'AuthRetryableFetchError',
        status: 500,
      }),
      'We couldn’t create your account. Check your name and try again.',
    ],
    [fakeNetworkError(), 'Can’t reach the server. Check your connection and try again.'],
  ])('shows a friendly message for %p and stays on the form', async (error, message) => {
    fake.auth.signUp.mockResolvedValueOnce({ data: { session: null, user: null }, error } as never);
    await open('/sign-up');
    await fillValidSignUp();
    await press('Create account');

    expect(await screen.findByText(message)).toBeOnTheScreen();
    expect(screen).toHavePathname('/sign-up');
    expect(screen.queryByText(/grow365abc/)).toBeNull();
  });

  it('links to sign in for people who already have an account', async () => {
    await open('/sign-up');
    await press('I already have an account', 'link');
    expect(await screen.findByRole('header', { name: 'Sign in' })).toBeOnTheScreen();
  });
});

describe('verify email', () => {
  const VERIFY_URL = '/verify-email?email=new.person%40test.local';

  it('verifies the 6-digit code and lands on home', async () => {
    await open(VERIFY_URL);
    expect(await screen.findByText(/new\.person@test\.local/)).toBeOnTheScreen();

    await type('6-digit code', ' 123456 ');
    await press('Verify');

    await waitFor(() =>
      expect(fake.auth.verifyOtp).toHaveBeenCalledWith({
        email: 'new.person@test.local',
        token: '123456',
        type: 'email',
      }),
    );
    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
  });

  it('checks the code format before sending', async () => {
    await open(VERIFY_URL);
    await type('6-digit code', '12345');
    await press('Verify');
    expect(await screen.findByText('Enter the 6-digit code from the email.')).toBeOnTheScreen();
    expect(fake.auth.verifyOtp).not.toHaveBeenCalled();
  });

  it('explains a wrong or expired code', async () => {
    fake.auth.verifyOtp.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: fakeAuthError('otp_expired', 403),
    } as never);
    await open(VERIFY_URL);
    await type('6-digit code', '000000');
    await press('Verify');

    expect(
      await screen.findByText('That code is wrong or has expired. Check it, or ask for a new one.'),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('home-screen')).toBeNull();
  });

  it('sends a new code, then waits 60 seconds before allowing another', async () => {
    await open(VERIFY_URL);
    await press('Send a new code');

    await waitFor(() =>
      expect(fake.auth.resend).toHaveBeenCalledWith({
        type: 'signup',
        email: 'new.person@test.local',
      }),
    );
    expect(await screen.findByText('We sent a new code.')).toBeOnTheScreen();
    const waiting = await screen.findByRole('button', { name: /Send a new code in \d+ seconds/ });
    expect(waiting).toBeDisabled();

    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(await screen.findByRole('button', { name: 'Send a new code' })).toBeEnabled();
  });

  it('explains when emails are being sent too often', async () => {
    fake.auth.resend.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: fakeAuthError('over_email_send_rate_limit', 429),
    } as never);
    await open(VERIFY_URL);
    await press('Send a new code');
    expect(
      await screen.findByText('We just sent an email. Wait a minute, then ask for a new code.'),
    ).toBeOnTheScreen();
  });

  it.each([['/verify-email'], ['/verify-email?email=not-an-email']])(
    'shows a way back when opened without a valid email (%s)',
    async (url) => {
      await open(url);
      expect(await screen.findByText('We couldn’t tell which email to check.')).toBeOnTheScreen();
      await press('Back to start');
      expect(await screen.findByRole('header', { name: 'Grow365' })).toBeOnTheScreen();
      expect(fake.auth.verifyOtp).not.toHaveBeenCalled();
    },
  );
});

describe('sign in', () => {
  it('signs in with the trimmed email and lands on home', async () => {
    await open('/sign-in');
    await type('Email', '  alice@test.local ');
    await type('Password', 'grow365-local-1');
    await press('Sign in');

    await waitFor(() =>
      expect(fake.auth.signInWithPassword).toHaveBeenCalledWith({
        email: 'alice@test.local',
        password: 'grow365-local-1',
      }),
    );
    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen();
  });

  it('asks for both fields before calling the server', async () => {
    await open('/sign-in');
    await press('Sign in');
    expect(await screen.findByText('Enter your email address.')).toBeOnTheScreen();
    expect(screen.getByText('Enter your password.')).toBeOnTheScreen();
    expect(fake.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it.each([
    [fakeAuthError('invalid_credentials'), 'That email and password don’t match an account.'],
    [
      fakeAuthError('over_request_rate_limit', 429),
      'Too many attempts. Wait a few minutes and try again.',
    ],
    [fakeNetworkError(), 'Can’t reach the server. Check your connection and try again.'],
  ])('shows a friendly message for %p and never echoes the password', async (error, message) => {
    fake.auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null, user: null },
      error,
    } as never);
    await open('/sign-in');
    await type('Email', 'alice@test.local');
    await type('Password', 'wrong-pass-9');
    await press('Sign in');

    expect(await screen.findByText(message)).toBeOnTheScreen();
    expect(screen.queryByText(/wrong-pass-9/)).toBeNull();
    expect(screen).toHavePathname('/sign-in');
  });

  it('sends an unconfirmed person to enter their code (and sends a fresh one)', async () => {
    fake.auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: fakeAuthError('email_not_confirmed'),
    } as never);
    await open('/sign-in');
    await type('Email', 'new.person@test.local');
    await type('Password', 'grow365abc');
    await press('Sign in');

    expect(
      await screen.findByText('Confirm your email address first. Enter the code we emailed you.'),
    ).toBeOnTheScreen();
    await press('Enter your code');

    expect(await screen.findByRole('header', { name: 'Check your email' })).toBeOnTheScreen();
    await waitFor(() =>
      expect(fake.auth.resend).toHaveBeenCalledWith({
        type: 'signup',
        email: 'new.person@test.local',
      }),
    );
  });

  it('links to forgot password with the email filled in', async () => {
    await open('/sign-in');
    await type('Email', 'alice@test.local');
    await press('Forgot password?', 'link');

    expect(await screen.findByRole('header', { name: 'Reset your password' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Email').props.value).toBe('alice@test.local');
  });
});

describe('forgot and reset password', () => {
  const RESET_URL = '/reset-password?email=alice%40test.local';

  async function fillReset(code = '654321', password = 'newpass99', confirm = password) {
    await type('6-digit code', code);
    await type('New password', password);
    await type('Confirm new password', confirm);
  }

  it('sends a reset code and moves on to entering it', async () => {
    await open('/forgot-password');
    await type('Email', ' alice@test.local ');
    await press('Send code');

    await waitFor(() =>
      expect(fake.auth.resetPasswordForEmail).toHaveBeenCalledWith('alice@test.local'),
    );
    expect(await screen.findByRole('header', { name: 'Enter your code' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/reset-password');
    // Same text whether or not the account exists, so the screen never reveals who has one.
    expect(
      screen.getByText(/If there’s an account for alice@test\.local, we’ve sent it a 6-digit code/),
    ).toBeOnTheScreen();
  });

  it('checks the email before sending', async () => {
    await open('/forgot-password');
    await press('Send code');
    expect(await screen.findByText('Enter your email address.')).toBeOnTheScreen();
    expect(fake.auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it('checks the code and the new password before sending', async () => {
    await open(RESET_URL);
    await fillReset('12', 'short1', 'short2');
    await press('Set new password');

    expect(await screen.findByText('Enter the 6-digit code from the email.')).toBeOnTheScreen();
    expect(screen.getByText('Use at least 8 characters.')).toBeOnTheScreen();
    expect(fake.auth.verifyOtp).not.toHaveBeenCalled();
  });

  it('rejects passwords that don’t match', async () => {
    await open(RESET_URL);
    await fillReset('654321', 'newpass99', 'newpass98');
    await press('Set new password');
    expect(await screen.findByText('The passwords don’t match.')).toBeOnTheScreen();
    expect(fake.auth.verifyOtp).not.toHaveBeenCalled();
  });

  it('verifies the code, sets the new password, then lands on home', async () => {
    await open(RESET_URL);
    await fillReset();
    await press('Set new password');

    await waitFor(() =>
      expect(fake.auth.updateUser).toHaveBeenCalledWith({ password: 'newpass99' }),
    );
    expect(fake.auth.verifyOtp).toHaveBeenCalledWith({
      email: 'alice@test.local',
      token: '654321',
      type: 'recovery',
    });
    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen();
  });

  it('stays on the reset screen while signed in by the code, until the password is set', async () => {
    let finishUpdate: (value: unknown) => void = () => {};
    fake.auth.updateUser.mockImplementationOnce(
      () => new Promise((resolve) => (finishUpdate = resolve)) as never,
    );
    await open(RESET_URL);
    await fillReset();
    await press('Set new password');

    await waitFor(() => expect(fake.auth.updateUser).toHaveBeenCalled());
    // The recovery code created a session, but the guard keeps the person here.
    expect(screen.queryByTestId('home-screen')).toBeNull();
    expect(screen.getByRole('header', { name: 'Enter your code' })).toBeOnTheScreen();

    await act(async () => finishUpdate({ data: { user: fakeSession().user }, error: null }));
    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen();
  });

  it('keeps the verified code when only the new password is refused, and retries without it', async () => {
    fake.auth.updateUser.mockResolvedValueOnce({
      data: { user: null },
      error: fakeAuthError('same_password', 422),
    } as never);
    await open(RESET_URL);
    await fillReset();
    await press('Set new password');

    expect(
      await screen.findByText('Choose a password you haven’t used for this account before.'),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('home-screen')).toBeNull();

    await type('New password', 'another77');
    await type('Confirm new password', 'another77');
    await press('Set new password');

    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen();
    expect(fake.auth.verifyOtp).toHaveBeenCalledTimes(1);
    expect(fake.auth.updateUser).toHaveBeenLastCalledWith({ password: 'another77' });
  });

  it('explains a wrong or expired code and doesn’t change the password', async () => {
    fake.auth.verifyOtp.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: fakeAuthError('otp_expired', 403),
    } as never);
    await open(RESET_URL);
    await fillReset();
    await press('Set new password');

    expect(
      await screen.findByText('That code is wrong or has expired. Check it, or ask for a new one.'),
    ).toBeOnTheScreen();
    expect(fake.auth.updateUser).not.toHaveBeenCalled();
  });

  it('can send another reset code', async () => {
    await open(RESET_URL);
    await press('Send a new code');
    await waitFor(() =>
      expect(fake.auth.resetPasswordForEmail).toHaveBeenCalledWith('alice@test.local'),
    );
    expect(await screen.findByText('We sent a new code.')).toBeOnTheScreen();
  });

  it('can give up after the code was accepted, which signs out again', async () => {
    fake.auth.updateUser.mockResolvedValueOnce({
      data: { user: null },
      error: fakeAuthError('same_password', 422),
    } as never);
    await open(RESET_URL);
    await fillReset();
    await press('Set new password');
    await screen.findByText('Choose a password you haven’t used for this account before.');

    await press('Cancel', 'link');

    await waitFor(() => expect(fake.auth.signOut).toHaveBeenCalledWith({ scope: 'local' }));
    expect(await screen.findByRole('header', { name: 'Grow365' })).toBeOnTheScreen();
    expect(screen.queryByTestId('home-screen')).toBeNull();
  });
});
