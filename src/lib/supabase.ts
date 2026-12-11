import { createClient, type SupabaseClient, type SupportedStorage } from '@supabase/supabase-js';

import type { Database } from '@/types/database.types';

import { createDeviceSessionStorage } from './auth/deviceSessionStorage';
import { installWebCrypto } from './auth/webCrypto';
import { requireEnv, type AppEnv, type Env } from './env';

export type AppSupabaseClient = SupabaseClient<Database>;

/** One stored session per backend, so switching a dev build between local and cloud is clean. */
export function sessionStorageKey(appEnv: AppEnv): string {
  return `grow365-auth-${appEnv}`;
}

/**
 * The session is persisted through `storage` (encrypted on devices, see
 * `src/lib/auth/encryptedStorage.ts`). Token refresh is started and stopped with the app state
 * by the auth provider (`src/lib/auth/autoRefresh.ts`).
 */
export function createSupabaseClient(env: Env, storage: SupportedStorage): AppSupabaseClient {
  return createClient<Database>(env.supabaseUrl, env.supabasePublishableKey, {
    auth: {
      storage,
      storageKey: sessionStorageKey(env.appEnv),
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      // Task 6.1: Facebook sign-in returns to the app with a one-time code that only this app
      // can exchange (it holds the verifier), never with tokens in the URL. Email codes and
      // Google/Apple ID tokens don't use it.
      flowType: 'pkce',
    },
  });
}

let client: AppSupabaseClient | null = null;

/** The shared client. Only call it after the root layout has checked getEnv(). */
export function getSupabase(): AppSupabaseClient {
  // Before the client exists: browser sign-ins then use PKCE S256 (6.1e follow-up).
  installWebCrypto();
  client ??= createSupabaseClient(requireEnv(), createDeviceSessionStorage());
  return client;
}
