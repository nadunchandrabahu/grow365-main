import { createClient } from '@supabase/supabase-js';

import type { Env } from '@/lib/env';
import { createSupabaseClient, sessionStorageKey } from '@/lib/supabase';

// Only the options handed to supabase-js are checked here; supabase-js itself isn't under test.
jest.mock('@supabase/supabase-js', () => ({
  ...jest.requireActual('@supabase/supabase-js'),
  createClient: jest.fn(() => ({})),
}));

const ENV: Env = {
  supabaseUrl: 'http://10.0.2.2:54321',
  supabasePublishableKey: 'sb_publishable_test',
  appEnv: 'local',
  googleWebClientId: null,
  googleIosClientId: null,
  sentryDsn: null,
};

describe('createSupabaseClient', () => {
  it('persists the session in the given (encrypted) storage and refreshes it', () => {
    const storage = { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() };
    createSupabaseClient(ENV, storage);

    expect(createClient).toHaveBeenCalledWith(ENV.supabaseUrl, ENV.supabasePublishableKey, {
      auth: {
        storage,
        storageKey: 'grow365-auth-local',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        flowType: 'pkce',
      },
    });
  });

  it('keeps a separate session per backend, so local and cloud never mix', () => {
    expect(sessionStorageKey('local')).toBe('grow365-auth-local');
    expect(sessionStorageKey('dev')).toBe('grow365-auth-dev');
    expect(sessionStorageKey('prod')).toBe('grow365-auth-prod');
  });
});
