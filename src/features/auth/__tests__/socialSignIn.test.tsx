import * as AppleAuthentication from 'expo-apple-authentication';
import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { GoogleOneTapSignIn, GoogleSignInError } from 'react-native-nitro-google-signin';

import {
  SocialSignInCancelled,
  signInWithApple,
  useSuggestedName,
} from '@/features/auth/api/socialSignIn';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import {
  createFakeSupabase,
  fakeAuthError,
  fakeNetworkError,
  fakeSocialSession,
} from '@/test/fakeSupabase';

// Task 6.1. Env, the Supabase client and the providers' native modules (Google's Nitro module,
// Apple's sheet, the browser sheet) are the boundaries; the buttons, sign-in logic, error
// messages, the Terms step and the route guards are real.
jest.mock('@/lib/env', () => ({
  ...jest.requireActual('@/lib/env'),
  getEnv: jest.fn(),
  requireEnv: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({
  ...jest.requireActual('@/lib/supabase'),
  getSupabase: jest.fn(),
}));
jest.mock('expo-web-browser', () => ({
  openBrowserAsync: jest.fn(async () => ({})),
  openAuthSessionAsync: jest.fn(),
}));
// The app config as built (scheme for Facebook's return link, bundle ID for apple-token).
jest.mock('expo-constants', () => {
  const actual = jest.requireActual('expo-constants');
  const constants = actual.default ?? actual;
  return {
    __esModule: true,
    ...actual,
    default: {
      ...constants,
      expoConfig: {
        ...constants.expoConfig,
        scheme: 'grow365-dev',
        ios: { bundleIdentifier: 'net.grow365.app.dev' },
      },
    },
  };
});
// expo-crypto is native: random UUIDs from a counter, and Node's real SHA-256 (hex, like Expo's).
jest.mock('expo-crypto', () => {
  let n = 0;
  return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    randomUUID: () => `00000000-0000-4000-8000-${String((n += 1)).padStart(12, '0')}`,
    digestStringAsync: async (_algorithm: string, value: string) =>
      jest
        .requireActual<typeof import('crypto')>('crypto')
        .createHash('sha256')
        .update(value)
        .digest('hex'),
  };
});
jest.mock('expo-apple-authentication', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    isAvailableAsync: jest.fn(async () => false),
    signInAsync: jest.fn(),
    AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
    AppleAuthenticationButtonType: { SIGN_IN: 0, CONTINUE: 1 },
    AppleAuthenticationButtonStyle: { WHITE: 0, WHITE_OUTLINE: 1, BLACK: 2 },
    AppleAuthenticationButton: View,
  };
});

const WEB_CLIENT = '123456-web.apps.googleusercontent.com';
const IOS_CLIENT = '123456-ios.apps.googleusercontent.com';

function envWith(googleWebClientId: string | null): EnvResult {
  return {
    ok: true,
    env: {
      supabaseUrl: 'http://10.0.2.2:54321',
      supabasePublishableKey: 'sb_publishable_test',
      appEnv: 'local',
      googleWebClientId,
      // jest-expo renders as iOS, where Google also needs the iOS client ID.
      googleIosClientId: googleWebClientId === null ? null : IOS_CLIENT,
      sentryDsn: null,
    },
  };
}

let fake: ReturnType<typeof createFakeSupabase>;

function sha256(value: string | undefined): string {
  return jest
    .requireActual<typeof import('crypto')>('crypto')
    .createHash('sha256')
    .update(String(value))
    .digest('hex');
}

/** GoTrue's public `/auth/v1/settings`, answering which providers the backend has switched on. */
function authSettings(external: Record<string, boolean>, status = 200) {
  return jest.spyOn(global, 'fetch').mockResolvedValue(
    new Response(JSON.stringify({ external }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

function useEnv(env: EnvResult) {
  jest.mocked(getEnv).mockReturnValue(env);
  if (env.ok) jest.mocked(requireEnv).mockReturnValue(env.env);
}

beforeEach(() => {
  useEnv(envWith(WEB_CLIENT));
  fake = createFakeSupabase(null);
  // A brand-new social account: the trigger made the profile, the Terms aren't accepted yet.
  fake.profileRow.terms_accepted_at = null;
  fake.profileRow.display_name = 'Alice Social';
  jest.mocked(getSupabase).mockReturnValue(fake.client);
  useSuggestedName.getState().set(null);
  // Native stand-ins keep their calls across tests; each test counts its own.
  jest.mocked(WebBrowser.openAuthSessionAsync).mockReset();
  jest.mocked(AppleAuthentication.signInAsync).mockReset();
  jest.mocked(AppleAuthentication.isAvailableAsync).mockClear();
  for (const fn of Object.values(GoogleOneTapSignIn)) jest.mocked(fn).mockClear();
  authSettings({ apple: true, facebook: true, google: true });
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function open(url: string) {
  await renderRouter(APP_ROUTES, { initialUrl: url });
}

async function press(name: string | RegExp, role: 'button' | 'link' | 'checkbox' = 'button') {
  await fireEvent.press(await screen.findByRole(role, { name }));
}

describe('the sign-in buttons', () => {
  it('Welcome offers Google and Facebook above the email options', async () => {
    await open('/welcome');
    expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Continue with Facebook' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Create account' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeOnTheScreen();
    // Apple's button only where Apple says sign-in is available (iPhones).
    expect(screen.queryByLabelText('Continue with Apple')).toBeNull();
  });

  it('shows Apple’s own button on an iPhone where Sign in with Apple is available', async () => {
    jest.mocked(AppleAuthentication.isAvailableAsync).mockResolvedValue(true);
    try {
      await open('/welcome');
      expect(await screen.findByLabelText('Continue with Apple')).toBeOnTheScreen();
    } finally {
      jest.mocked(AppleAuthentication.isAvailableAsync).mockResolvedValue(false);
    }
  });

  it('Sign in offers them too, below the email form', async () => {
    await open('/sign-in');
    expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Continue with Facebook' })).toBeOnTheScreen();
  });

  it('hides Google on a build without its client ID', async () => {
    useEnv(envWith(null));
    await open('/welcome');
    expect(await screen.findByRole('button', { name: 'Continue with Facebook' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull();
  });
});

describe('Continue with Google', () => {
  it('signs in with Google’s ID token and a nonce, then asks for the Terms', async () => {
    await open('/welcome');
    await press('Continue with Google');

    await waitFor(() => expect(fake.auth.signInWithIdToken).toHaveBeenCalledTimes(1));
    const [{ provider, token, nonce }] = jest.mocked(fake.auth.signInWithIdToken).mock.calls[0];
    expect(provider).toBe('google');
    expect(token).toBe('google-id-token');
    // Google gets the hash of the nonce; Supabase gets the nonce itself to compare.
    const configured = jest.mocked(GoogleOneTapSignIn.configure).mock.calls.at(-1)?.[0];
    expect(configured?.webClientId).toBe(WEB_CLIENT);
    expect(configured?.nonce).toBe(sha256(nonce));

    expect(await screen.findByRole('header', { name: 'Welcome to Grow365' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/finish-sign-up');
  });

  it('lists every Google account on the phone, not only the one used before', async () => {
    await open('/welcome');
    await press('Continue with Google');

    await waitFor(() => expect(fake.auth.signInWithIdToken).toHaveBeenCalledTimes(1));
    // `createAccount` is the unfiltered account sheet; `signIn` would show only accounts already
    // used with Grow365, which hid the person's other accounts after signing out.
    expect(GoogleOneTapSignIn.createAccount).toHaveBeenCalledTimes(1);
    expect(GoogleOneTapSignIn.signIn).not.toHaveBeenCalled();
    expect(GoogleOneTapSignIn.presentExplicitSignIn).not.toHaveBeenCalled();
  });

  it('opens Google’s own dialog when the phone has no Google account yet', async () => {
    jest
      .mocked(GoogleOneTapSignIn.createAccount)
      .mockResolvedValueOnce({ type: 'noSavedCredentialFound', data: null });
    await open('/welcome');
    await press('Continue with Google');

    await waitFor(() => expect(fake.auth.signInWithIdToken).toHaveBeenCalledTimes(1));
    expect(GoogleOneTapSignIn.presentExplicitSignIn).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the person closes Google’s sheet', async () => {
    jest
      .mocked(GoogleOneTapSignIn.createAccount)
      .mockResolvedValueOnce({ type: 'cancelled', data: null });
    await open('/welcome');
    await press('Continue with Google');

    await waitFor(() => expect(GoogleOneTapSignIn.createAccount).toHaveBeenCalled());
    expect(GoogleOneTapSignIn.presentExplicitSignIn).not.toHaveBeenCalled();
    expect(fake.auth.signInWithIdToken).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeEnabled();
  });

  it.each([
    [
      new GoogleSignInError('PLAY_SERVICES_NOT_AVAILABLE', 'native failure'),
      'Update Google Play services on this phone, then try again.',
    ],
    [
      new GoogleSignInError('DEVELOPER_ERROR', 'native failure'),
      'Signing in with Google isn’t available right now. Sign in another way.',
    ],
    [
      new GoogleSignInError('ONE_TAP_START_FAILED', 'native failure'),
      'We couldn’t sign you in with Google. Try again.',
    ],
  ])('explains a Google failure (%s)', async (error, message) => {
    jest.mocked(GoogleOneTapSignIn.checkPlayServices).mockRejectedValueOnce(error);
    await open('/welcome');
    await press('Continue with Google');
    expect(await screen.findByText(message)).toBeOnTheScreen();
    expect(fake.auth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it('explains a Supabase refusal without showing server text', async () => {
    fake.auth.signInWithIdToken.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: fakeAuthError('user_banned', 403),
    } as never);
    await open('/welcome');
    await press('Continue with Google');
    expect(
      await screen.findByText('This account can’t sign in. Contact support for help.'),
    ).toBeOnTheScreen();
  });

  it('says so when offline', async () => {
    fake.auth.signInWithIdToken.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: fakeNetworkError(),
    } as never);
    await open('/welcome');
    await press('Continue with Google');
    expect(
      await screen.findByText('Can’t reach the server. Check your connection and try again.'),
    ).toBeOnTheScreen();
  });
});

describe('Continue with Facebook', () => {
  const RETURN = 'grow365-dev://auth/callback';

  it('opens Facebook in the browser sheet and exchanges the returned code', async () => {
    jest
      .mocked(WebBrowser.openAuthSessionAsync)
      .mockResolvedValueOnce({ type: 'success', url: `${RETURN}?code=pkce-code-123` });
    await open('/welcome');
    await press('Continue with Facebook');

    await waitFor(() =>
      expect(fake.auth.exchangeCodeForSession).toHaveBeenCalledWith('pkce-code-123'),
    );
    expect(fake.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'facebook',
      options: { redirectTo: RETURN, skipBrowserRedirect: true, scopes: 'email public_profile' },
    });
    expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledWith(
      'https://project.supabase.test/auth/v1/authorize?provider=facebook',
      RETURN,
    );
    // It first asked the backend (with the public key only) whether Facebook is switched on.
    expect(global.fetch).toHaveBeenCalledWith('http://10.0.2.2:54321/auth/v1/settings', {
      headers: { apikey: 'sb_publishable_test' },
    });
    expect(await screen.findByRole('header', { name: 'Welcome to Grow365' })).toBeOnTheScreen();
  });

  it('doesn’t open the browser when the backend has Facebook switched off', async () => {
    // Otherwise the sheet would show only Supabase's raw "provider is not enabled" error.
    authSettings({ apple: true, facebook: false });
    await open('/welcome');
    await press('Continue with Facebook');
    expect(
      await screen.findByText(
        'Signing in with Facebook isn’t available right now. Sign in another way.',
      ),
    ).toBeOnTheScreen();
    expect(fake.auth.signInWithOAuth).not.toHaveBeenCalled();
    expect(WebBrowser.openAuthSessionAsync).not.toHaveBeenCalled();
  });

  it('lets the browser decide when the backend’s settings can’t be read', async () => {
    authSettings({}, 500);
    jest
      .mocked(WebBrowser.openAuthSessionAsync)
      .mockResolvedValueOnce({ type: 'success', url: `${RETURN}?code=pkce-code-123` });
    await open('/welcome');
    await press('Continue with Facebook');
    await waitFor(() =>
      expect(fake.auth.exchangeCodeForSession).toHaveBeenCalledWith('pkce-code-123'),
    );
  });

  it('says so when offline, without opening the browser', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('Network request failed'));
    await open('/welcome');
    await press('Continue with Facebook');
    expect(
      await screen.findByText('Can’t reach the server. Check your connection and try again.'),
    ).toBeOnTheScreen();
    expect(WebBrowser.openAuthSessionAsync).not.toHaveBeenCalled();
  });

  it('does nothing when the person closes the browser sheet', async () => {
    jest
      .mocked(WebBrowser.openAuthSessionAsync)
      .mockResolvedValueOnce({ type: 'dismiss' } as never);
    await open('/welcome');
    await press('Continue with Facebook');
    await waitFor(() => expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalled());
    expect(fake.auth.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('explains a Facebook account without an email', async () => {
    jest.mocked(WebBrowser.openAuthSessionAsync).mockResolvedValueOnce({
      type: 'success',
      url: `${RETURN}?error=server_error&error_description=Error+getting+user+email+from+external+provider`,
    });
    await open('/welcome');
    await press('Continue with Facebook');
    expect(
      await screen.findByText(
        'Your Facebook account doesn’t share an email address, so it can’t be used here. Sign in another way.',
      ),
    ).toBeOnTheScreen();
    expect(fake.auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('explains when Facebook isn’t switched on for this backend', async () => {
    fake.auth.signInWithOAuth.mockResolvedValueOnce({
      data: { provider: 'facebook', url: null },
      error: fakeAuthError('provider_disabled', 400),
    } as never);
    await open('/welcome');
    await press('Continue with Facebook');
    expect(
      await screen.findByText(
        'Signing in with Facebook isn’t available right now. Sign in another way.',
      ),
    ).toBeOnTheScreen();
    expect(WebBrowser.openAuthSessionAsync).not.toHaveBeenCalled();
  });

  it('refuses a return link without a usable code', async () => {
    jest
      .mocked(WebBrowser.openAuthSessionAsync)
      .mockResolvedValueOnce({ type: 'success', url: `${RETURN}?state=only` });
    await open('/welcome');
    await press('Continue with Facebook');
    expect(
      await screen.findByText('We couldn’t sign you in with Facebook. Try again.'),
    ).toBeOnTheScreen();
    expect(fake.auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });
});

describe('Continue with Apple (Android: Apple’s page in the browser sheet)', () => {
  const RETURN = 'grow365-dev://auth/callback';
  const os = Platform.OS;

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  });
  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
  });

  it('shows Apple first, then Google and Facebook', async () => {
    await open('/welcome');
    const apple = await screen.findByRole('button', { name: 'Continue with Apple' });
    const order = screen
      .getAllByRole('button', { name: /^Continue with / })
      .map((button) => button.props.accessibilityLabel as string);
    expect(order).toEqual([
      'Continue with Apple',
      'Continue with Google',
      'Continue with Facebook',
    ]);
    expect(apple).toBeEnabled();
    // Not Apple's native button, which exists only on iPhones.
    expect(AppleAuthentication.isAvailableAsync).not.toHaveBeenCalled();
  });

  it('opens Apple’s page and exchanges the returned code, then asks for the Terms', async () => {
    jest
      .mocked(WebBrowser.openAuthSessionAsync)
      .mockResolvedValueOnce({ type: 'success', url: `${RETURN}?code=apple-code-456` });
    await open('/welcome');
    await press('Continue with Apple');

    await waitFor(() =>
      expect(fake.auth.exchangeCodeForSession).toHaveBeenCalledWith('apple-code-456'),
    );
    expect(fake.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'apple',
      options: { redirectTo: RETURN, skipBrowserRedirect: true, scopes: 'name email' },
    });
    expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledWith(
      'https://project.supabase.test/auth/v1/authorize?provider=apple',
      RETURN,
    );
    expect(AppleAuthentication.signInAsync).not.toHaveBeenCalled();
    expect(await screen.findByRole('header', { name: 'Welcome to Grow365' })).toBeOnTheScreen();
  });

  // 6.1e (D7 gap): Supabase hands over Apple's refresh token after the browser sign-in; the
  // app passes it to apple-token so delete-account can revoke it like an iPhone one.
  function exchangeGives(provider: 'apple' | 'facebook', providerRefreshToken?: string) {
    fake.auth.exchangeCodeForSession.mockImplementationOnce(async () => {
      const session = {
        ...fakeSocialSession(provider),
        provider_refresh_token: providerRefreshToken,
      };
      fake.emitAuth('SIGNED_IN', session);
      return { data: { session, user: session.user }, error: null } as never;
    });
  }

  it('hands Apple’s refresh token to apple-token, so deleting the account can revoke it', async () => {
    exchangeGives('apple', 'apple-refresh-789');
    jest
      .mocked(WebBrowser.openAuthSessionAsync)
      .mockResolvedValueOnce({ type: 'success', url: `${RETURN}?code=apple-code-456` });
    await open('/welcome');
    await press('Continue with Apple');

    await waitFor(() =>
      expect(fake.functions.invoke).toHaveBeenCalledWith('apple-token', {
        method: 'POST',
        body: { refreshToken: 'apple-refresh-789' },
      }),
    );
    expect(fake.functions.invoke).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('header', { name: 'Welcome to Grow365' })).toBeOnTheScreen();
  });

  it('sends nothing when Supabase gave no Apple refresh token', async () => {
    exchangeGives('apple', undefined);
    jest
      .mocked(WebBrowser.openAuthSessionAsync)
      .mockResolvedValueOnce({ type: 'success', url: `${RETURN}?code=apple-code-456` });
    await open('/welcome');
    await press('Continue with Apple');
    await waitFor(() => expect(fake.auth.exchangeCodeForSession).toHaveBeenCalled());
    expect(await screen.findByRole('header', { name: 'Welcome to Grow365' })).toBeOnTheScreen();
    expect(fake.functions.invoke).not.toHaveBeenCalled();
  });

  it('never sends Facebook’s token to apple-token', async () => {
    exchangeGives('facebook', 'facebook-refresh-000');
    jest
      .mocked(WebBrowser.openAuthSessionAsync)
      .mockResolvedValueOnce({ type: 'success', url: `${RETURN}?code=pkce-code-123` });
    await open('/welcome');
    await press('Continue with Facebook');
    await waitFor(() => expect(fake.auth.exchangeCodeForSession).toHaveBeenCalled());
    expect(await screen.findByRole('header', { name: 'Welcome to Grow365' })).toBeOnTheScreen();
    expect(fake.functions.invoke).not.toHaveBeenCalled();
  });

  it('a failed apple-token call doesn’t stop the sign-in', async () => {
    exchangeGives('apple', 'apple-refresh-789');
    fake.functions.invoke.mockRejectedValueOnce(new Error('offline'));
    jest
      .mocked(WebBrowser.openAuthSessionAsync)
      .mockResolvedValueOnce({ type: 'success', url: `${RETURN}?code=apple-code-456` });
    await open('/welcome');
    await press('Continue with Apple');
    expect(await screen.findByRole('header', { name: 'Welcome to Grow365' })).toBeOnTheScreen();
    expect(fake.functions.invoke).toHaveBeenCalledWith('apple-token', expect.anything());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('explains that Apple isn’t available while the backend has it switched off', async () => {
    authSettings({ apple: false, facebook: true });
    await open('/welcome');
    await press('Continue with Apple');
    expect(
      await screen.findByText(
        'Signing in with Apple isn’t available right now. Sign in another way.',
      ),
    ).toBeOnTheScreen();
    expect(WebBrowser.openAuthSessionAsync).not.toHaveBeenCalled();
    // The other buttons still work.
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeEnabled();
  });

  it('does nothing when the person closes Apple’s page', async () => {
    jest
      .mocked(WebBrowser.openAuthSessionAsync)
      .mockResolvedValueOnce({ type: 'dismiss' } as never);
    await open('/welcome');
    await press('Continue with Apple');
    await waitFor(() => expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalled());
    expect(fake.auth.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Continue with Apple (iOS)', () => {
  it('forgets the name Apple shared when the sign-in fails, so no other account is offered it', async () => {
    jest.mocked(AppleAuthentication.signInAsync).mockResolvedValueOnce({
      user: 'apple-user',
      identityToken: 'apple-id-token',
      authorizationCode: null,
      fullName: { givenName: 'Ada', familyName: 'Lovelace' },
      email: null,
      realUserStatus: 1,
      state: null,
    } as never);
    jest.mocked(fake.auth.signInWithIdToken).mockResolvedValueOnce({
      data: { session: null, user: null },
      error: { message: 'Invalid token', status: 400, code: 'bad_jwt' },
    } as never);

    await expect(signInWithApple(fake.client)).rejects.toBeTruthy();
    expect(useSuggestedName.getState().name).toBeNull();
  });

  it('signs in with Apple’s ID token, keeps the first-time name and sends the code to apple-token', async () => {
    jest.mocked(AppleAuthentication.signInAsync).mockResolvedValueOnce({
      user: 'apple-user',
      identityToken: 'apple-id-token',
      authorizationCode: 'apple-auth-code',
      fullName: { givenName: 'Ada', familyName: 'Lovelace' },
      email: null,
      realUserStatus: 1,
      state: null,
    } as never);

    await signInWithApple(fake.client);

    const request = jest.mocked(AppleAuthentication.signInAsync).mock.calls[0][0];
    const [{ provider, token, nonce }] = jest.mocked(fake.auth.signInWithIdToken).mock.calls[0];
    expect(provider).toBe('apple');
    expect(token).toBe('apple-id-token');
    expect(request?.nonce).toBe(sha256(nonce));
    expect(useSuggestedName.getState().name).toBe('Ada Lovelace');
    expect(fake.functions.invoke).toHaveBeenCalledWith('apple-token', {
      method: 'POST',
      body: { authorizationCode: 'apple-auth-code', clientId: 'net.grow365.app.dev' },
    });
  });

  it('a failed apple-token call doesn’t stop the sign-in', async () => {
    jest.mocked(AppleAuthentication.signInAsync).mockResolvedValueOnce({
      identityToken: 'apple-id-token',
      authorizationCode: 'apple-auth-code',
      fullName: null,
    } as never);
    fake.functions.invoke.mockRejectedValueOnce(new Error('offline'));
    await expect(signInWithApple(fake.client)).resolves.toBeUndefined();
    expect(fake.auth.signInWithIdToken).toHaveBeenCalledTimes(1);
  });

  it('closing Apple’s sheet is a cancel, not an error', async () => {
    jest
      .mocked(AppleAuthentication.signInAsync)
      .mockRejectedValueOnce(
        Object.assign(new Error('canceled'), { code: 'ERR_REQUEST_CANCELED' }),
      );
    await expect(signInWithApple(fake.client)).rejects.toBeInstanceOf(SocialSignInCancelled);
    expect(fake.auth.signInWithIdToken).not.toHaveBeenCalled();
  });
});

describe('finishing a new social account (name and Terms)', () => {
  async function signInWithGoogle() {
    await open('/welcome');
    await press('Continue with Google');
    await screen.findByRole('header', { name: 'Welcome to Grow365' });
  }

  it('shows nothing else until the Terms are accepted', async () => {
    await signInWithGoogle();
    expect(screen.queryByTestId('home-screen')).toBeNull();
    expect(screen.getByLabelText('Your name')).toHaveDisplayValue('Alice Social');
  });

  it('opens the Terms and Privacy Policy built into the app before they’re accepted', async () => {
    await signInWithGoogle();
    jest.mocked(WebBrowser.openBrowserAsync).mockClear();
    await press('Terms of Use', 'link');
    expect(await screen.findByTestId('legal-page-terms')).toBeOnTheScreen();
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
  });

  it('needs the Terms box ticked', async () => {
    await signInWithGoogle();
    await press('Continue');
    expect(
      await screen.findByText('Accept the Terms of Use and Privacy Policy to continue.'),
    ).toBeOnTheScreen();
    expect(fake.rpc).not.toHaveBeenCalledWith('accept_terms', expect.anything());
  });

  it('records the Terms with the chosen name and this phone’s timezone, then opens Home', async () => {
    await signInWithGoogle();
    await fireEvent.changeText(screen.getByLabelText('Your name'), '  Alice G ');
    await press(/I agree to the Terms of Use and Privacy Policy/, 'checkbox');
    await press('Continue');

    await waitFor(() =>
      expect(fake.rpc).toHaveBeenCalledWith('accept_terms', {
        p_display_name: 'Alice G',
        p_timezone: expect.any(String),
      }),
    );
    expect(await screen.findByTestId('home-screen', {}, { timeout: 5000 })).toBeOnTheScreen();
  });

  it('suggests the name Apple shared when the provider gave none', async () => {
    fake.profileRow.display_name = 'Friend';
    useSuggestedName.getState().set('Ada Lovelace');
    await signInWithGoogle();
    expect(screen.getByLabelText('Your name')).toHaveDisplayValue('Ada Lovelace');
  });

  it('leaves the name empty rather than suggesting "Friend"', async () => {
    fake.profileRow.display_name = 'Friend';
    await signInWithGoogle();
    expect(screen.getByLabelText('Your name')).toHaveDisplayValue('');
  });

  it('explains a refused name', async () => {
    fake.rpcResults.accept_terms = {
      data: null,
      error: { message: 'INVALID_DISPLAY_NAME', code: 'P0001' },
    };
    await signInWithGoogle();
    await press(/I agree to the Terms of Use and Privacy Policy/, 'checkbox');
    await press('Continue');
    expect(
      await screen.findByText('Use 1 to 40 letters, numbers or punctuation for your name.'),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('home-screen')).toBeNull();
  });

  it('names a name that isn’t allowed and keeps Continue off (6.1ac)', async () => {
    fake.rpcResults.content_rules = { data: [{ term: 'shit', match: 'word' }], error: null };
    await signInWithGoogle();
    await fireEvent.changeText(screen.getByLabelText('Your name'), 'Sh1t Head');
    expect(
      await screen.findByText('Please change “s***”. Words like this aren’t allowed in Grow365.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Your name'), 'Alice G');
    await waitFor(() => expect(screen.queryByTestId('finish-sign-up-name-warning')).toBeNull());
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
  });

  it('explains a name the server refuses (6.1ac)', async () => {
    fake.rpcResults.accept_terms = {
      data: null,
      error: { message: 'BLOCKED_CONTENT', code: 'P0001' },
    };
    await signInWithGoogle();
    await press(/I agree to the Terms of Use and Privacy Policy/, 'checkbox');
    await press('Continue');
    expect(
      await screen.findByText(
        'Your name includes words this community doesn’t allow. Choose another name.',
      ),
    ).toBeOnTheScreen();
  });

  it('can sign out instead, which also forgets the Google account on this phone', async () => {
    await signInWithGoogle();
    await press('Not now, sign out', 'link');
    expect(await screen.findByRole('header', { name: 'Grow365' })).toBeOnTheScreen();
    expect(GoogleOneTapSignIn.signOut).toHaveBeenCalled();
  });

  it('can delete the account instead', async () => {
    await signInWithGoogle();
    await press('Delete this account', 'link');
    expect(await screen.findByRole('header', { name: 'Delete your account' })).toBeOnTheScreen();
  });

  it('a returning social account goes straight to Home', async () => {
    fake.profileRow.terms_accepted_at = '2026-11-30T00:00:00Z';
    await open('/welcome');
    await press('Continue with Google');
    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen();
    expect(screen.queryByTestId('finish-sign-up-screen')).toBeNull();
  });

  it('Profile has no Change password for an account without a password', async () => {
    fake = createFakeSupabase(fakeSocialSession('google'));
    fake.profileRow.terms_accepted_at = '2026-11-30T00:00:00Z';
    jest.mocked(getSupabase).mockReturnValue(fake.client);
    await open('/profile');
    const profile = await screen.findByTestId('profile-screen');
    expect(await within(profile).findByText('Edit profile')).toBeOnTheScreen();
    expect(within(profile).queryByText('Change password')).toBeNull();
  });
});
