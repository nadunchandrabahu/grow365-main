import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/types/database.types';

import { requireEnv, type Env } from './env';

export type AppSupabaseClient = SupabaseClient<Database>;

/**
 * A plain client: no session is stored yet. Task 1.2 adds encrypted session storage
 * (key in SecureStore) and auto-refresh tied to app state.
 */
export function createSupabaseClient(env: Env): AppSupabaseClient {
  return createClient<Database>(env.supabaseUrl, env.supabasePublishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

let client: AppSupabaseClient | null = null;

/** The shared client. Only call it after the root layout has checked getEnv(). */
export function getSupabase(): AppSupabaseClient {
  client ??= createSupabaseClient(requireEnv());
  return client;
}
