import { createClient, type SupabaseClient, type SupportedStorage } from '@supabase/supabase-js';

import type { Database } from '@/types/database.types';

import { createDeviceSessionStorage } from './auth/deviceSessionStorage';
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
    },
  });
}

let client: AppSupabaseClient | null = null;

/** The shared client. Only call it after the root layout has checked getEnv(). */
export function getSupabase(): AppSupabaseClient {
  client ??= createSupabaseClient(requireEnv(), createDeviceSessionStorage());
  return client;
}
