import { useMutation } from '@tanstack/react-query';
import * as AppleAuthentication from 'expo-apple-authentication';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import {
  GoogleOneTapSignIn,
  isCancelledResponse,
  isErrorWithCode,
  isNoSavedCredentialFoundResponse,
  isSuccessResponse,
  statusCodes,
  type OneTapResponse,
} from 'react-native-nitro-google-signin';
import { z } from 'zod';
import { create } from 'zustand';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { authCallbackUrl, parseAuthCallback } from '@/features/auth/lib/authCallback';
import { requireEnv, type Env } from '@/lib/env';
import type { AppSupabaseClient } from '@/lib/supabase';

/**
 * Sign in with Google, Apple and Facebook (task 6.1, DECISIONS D7).
 * - Google: the native account picker (Android Credential Manager) gives an ID token, which
 *   Supabase checks (`signInWithIdToken`).
 * - Apple on iPhones: Apple's native sheet gives an ID token the same way. Its one-time
 *   authorization code goes to the apple-token Edge Function, so the account's Apple access can be
 *   revoked when it is deleted (Apple 5.1.1(v)).
 * - Facebook, and Apple on Android (no native Apple sheet there): the provider's page in a
 *   browser sheet (no SDK in the app), returning to `<scheme>://auth/callback` with a one-time
 *   PKCE code that only this app can exchange. For Apple, Supabase also hands over Apple's refresh
 *   token, which goes to apple-token for the same revoke at deletion (task 6.1e).
 * A nonce ties each ID token to this sign-in, so a token can't be replayed.
 * Supabase emits SIGNED_IN on success and the route guards take over; a new account then sees
 * the Terms first (FinishSignUpScreen).
 */
export type SocialProvider = 'google' | 'apple' | 'facebook';

export type SocialSignInFailure =
  /** Facebook account without an email address (made with a phone number). */
  | 'NO_EMAIL'
  /** The provider isn't set up for this build or backend. */
  | 'NOT_SET_UP'
  /** Android without (up-to-date) Google Play services. */
  | 'PLAY_SERVICES'
  | 'FAILED';

export class SocialSignInError extends Error {
  constructor(readonly reason: SocialSignInFailure) {
    super(reason);
    this.name = 'SocialSignInError';
  }
}

/** The person closed the provider's sheet. Not an error: nothing is shown. */
export class SocialSignInCancelled extends Error {
  constructor() {
    super('CANCELLED');
    this.name = 'SocialSignInCancelled';
  }
}

/**
 * Apple shares the person's name only at their first sign-in, and never inside the ID token.
 * Held here (memory only) so the Terms screen can suggest it; cleared once used.
 */
type SuggestedNameState = { name: string | null; set: (name: string | null) => void };
export const useSuggestedName = create<SuggestedNameState>((set) => ({
  name: null,
  set: (name) => set({ name }),
}));

async function nonce(): Promise<{ raw: string; hashed: string }> {
  const raw = Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, raw);
  return { raw, hashed };
}

/** Supabase errors from the ID-token or code exchange step. */
function fromSupabase(error: unknown): never {
  const code =
    typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  if (code === 'provider_disabled' || code === 'bad_oauth_callback') {
    throw new SocialSignInError('NOT_SET_UP');
  }
  if (code === 'email_address_not_authorized' || code === 'provider_email_needs_verification') {
    throw new SocialSignInError('NO_EMAIL');
  }
  throw error;
}

// Google ----------------------------------------------------------------------------------------

export function isGoogleAvailable(env: Env, platform: string): boolean {
  if (env.googleWebClientId === null) return false;
  return platform !== 'ios' || env.googleIosClientId !== null;
}

async function pickGoogleAccount(): Promise<OneTapResponse> {
  // The person tapped the button, so show every Google account on the phone, not only the ones
  // already used with Grow365 (`signIn()` filters to those, which hid the other accounts after a
  // sign-out). With no Google account on the phone, Google's own dialog lets them add one.
  let response = await GoogleOneTapSignIn.createAccount();
  if (isNoSavedCredentialFoundResponse(response)) {
    response = await GoogleOneTapSignIn.presentExplicitSignIn();
  }
  return response;
}

export async function signInWithGoogle(client: AppSupabaseClient, env: Env): Promise<void> {
  if (env.googleWebClientId === null) throw new SocialSignInError('NOT_SET_UP');
  const { raw, hashed } = await nonce();
  let idToken: string | null;
  try {
    GoogleOneTapSignIn.configure({
      webClientId: env.googleWebClientId,
      iosClientId: env.googleIosClientId,
      nonce: hashed,
    });
    await GoogleOneTapSignIn.checkPlayServices();
    const response = await pickGoogleAccount();
    if (isCancelledResponse(response) || isNoSavedCredentialFoundResponse(response)) {
      throw new SocialSignInCancelled();
    }
    idToken = isSuccessResponse(response) ? response.data.idToken : null;
  } catch (error) {
    if (error instanceof SocialSignInCancelled) throw error;
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED) throw new SocialSignInCancelled();
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new SocialSignInError('PLAY_SERVICES');
      }
      if (error.code === statusCodes.DEVELOPER_ERROR) throw new SocialSignInError('NOT_SET_UP');
    }
    throw new SocialSignInError('FAILED');
  }
  if (!idToken) throw new SocialSignInError('FAILED');

  const { error } = await client.auth.signInWithIdToken({
    provider: 'google',
    token: idToken,
    nonce: raw,
  });
  if (error) fromSupabase(error);
}

/** Forgets the Google account choice on this phone (best effort), so the next person picks again. */
export async function signOutOfGoogle(): Promise<void> {
  try {
    await GoogleOneTapSignIn.signOut();
  } catch {
    // Nothing to do: the Supabase session is what matters, and it's already gone.
  }
}

// Apple -----------------------------------------------------------------------------------------

/**
 * How this phone signs in with Apple: Apple's own sheet and button on iPhones that support it,
 * Apple's web page in the browser sheet on Android (Apple has no Android sheet), else not at all.
 */
export async function appleSignInKind(platform: string): Promise<'native' | 'browser' | null> {
  if (platform === 'android') return 'browser';
  if (platform !== 'ios') return null;
  try {
    return (await AppleAuthentication.isAvailableAsync()) ? 'native' : null;
  } catch {
    return null;
  }
}

function appleName(
  fullName: AppleAuthentication.AppleAuthenticationFullName | null,
): string | null {
  if (!fullName) return null;
  const name = [fullName.givenName, fullName.familyName]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ')
    .trim();
  return name.length > 0 ? name : null;
}

export async function signInWithApple(client: AppSupabaseClient): Promise<void> {
  const { raw, hashed } = await nonce();
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashed,
    });
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
    if (code === 'ERR_REQUEST_CANCELED') throw new SocialSignInCancelled();
    throw new SocialSignInError('FAILED');
  }
  if (!credential.identityToken) throw new SocialSignInError('FAILED');

  useSuggestedName.getState().set(appleName(credential.fullName));
  const { error } = await client.auth.signInWithIdToken({
    provider: 'apple',
    token: credential.identityToken,
    nonce: raw,
  });
  if (error) fromSupabase(error);

  // Best effort: if this fails, the account still works; only the revoke at deletion is missed,
  // and the next Apple sign-in on this phone tries again.
  const clientId = Constants.expoConfig?.ios?.bundleIdentifier;
  if (credential.authorizationCode && clientId) {
    await client.functions
      .invoke('apple-token', {
        method: 'POST',
        body: { authorizationCode: credential.authorizationCode, clientId },
      })
      .catch(() => undefined);
  }
}

// Browser sign-in (Facebook; Apple on Android) ---------------------------------------------------

export type BrowserProvider = 'facebook' | 'apple';

const BROWSER_SCOPES: Record<BrowserProvider, string> = {
  facebook: 'email public_profile',
  apple: 'name email',
};

/** GoTrue's public settings: which providers this backend has switched on. */
const authSettingsSchema = z.object({ external: z.record(z.string(), z.unknown()) });

/**
 * Asks the backend whether the provider is switched on before opening the browser: a switched-off
 * provider's page is only a raw error inside the sheet, with no way back but closing it. If the
 * answer can't be read the browser decides (offline still fails here, as a network error).
 */
async function providerSwitchedOn(env: Env, provider: BrowserProvider): Promise<boolean> {
  const response = await fetch(`${env.supabaseUrl}/auth/v1/settings`, {
    headers: { apikey: env.supabasePublishableKey },
  });
  if (!response.ok) return true;
  const settings = authSettingsSchema.safeParse(await response.json().catch(() => null));
  return !settings.success || settings.data.external[provider] !== false;
}

function appScheme(): string {
  const scheme = Constants.expoConfig?.scheme;
  const first = Array.isArray(scheme) ? scheme[0] : scheme;
  if (typeof first !== 'string' || !/^[a-z][a-z0-9+.-]*$/.test(first)) {
    throw new SocialSignInError('NOT_SET_UP');
  }
  return first;
}

export async function signInInBrowser(
  client: AppSupabaseClient,
  env: Env,
  provider: BrowserProvider,
): Promise<void> {
  const redirectTo = authCallbackUrl(appScheme());
  if (!(await providerSwitchedOn(env, provider))) throw new SocialSignInError('NOT_SET_UP');
  const { data, error } = await client.auth.signInWithOAuth({
    provider,
    options: { redirectTo, skipBrowserRedirect: true, scopes: BROWSER_SCOPES[provider] },
  });
  if (error) fromSupabase(error);
  if (!data.url) throw new SocialSignInError('FAILED');

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') throw new SocialSignInCancelled();

  const callback = parseAuthCallback(result.url);
  if (callback.kind === 'error') {
    throw new SocialSignInError(callback.noEmail ? 'NO_EMAIL' : 'FAILED');
  }
  if (callback.kind === 'invalid') throw new SocialSignInError('FAILED');
  const exchanged = await client.auth.exchangeCodeForSession(callback.code);
  if (exchanged.error) fromSupabase(exchanged.error);

  // Apple on Android (task 6.1e): Supabase hands over Apple's refresh token. apple-token checks it
  // with Apple and stores it, so deleting the account can revoke it (Apple 5.1.1(v)), as for an
  // iPhone sign-in. Best effort: a failure doesn't stop the sign-in. Never logged.
  const refreshToken = exchanged.data.session?.provider_refresh_token;
  if (provider === 'apple' && typeof refreshToken === 'string' && refreshToken.length > 0) {
    await client.functions
      .invoke('apple-token', { method: 'POST', body: { refreshToken } })
      .catch(() => undefined);
  }
}

// Hook ------------------------------------------------------------------------------------------

/**
 * One sign-in at a time, whichever provider. `error` is a SocialSignInError or a Supabase error
 * (show it through `socialSignInMessage`); a cancel resolves quietly.
 */
export function useSocialSignIn() {
  const { client } = useAuth();
  return useMutation({
    mutationFn: async (provider: SocialProvider) => {
      try {
        if (provider === 'google') await signInWithGoogle(client, requireEnv());
        else if (provider === 'apple' && Platform.OS === 'ios') await signInWithApple(client);
        else await signInInBrowser(client, requireEnv(), provider);
        return 'signedIn' as const;
      } catch (error) {
        if (error instanceof SocialSignInCancelled) return 'cancelled' as const;
        throw error;
      }
    },
  });
}
