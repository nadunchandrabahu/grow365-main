import type { AuthChangeEvent, Session } from '@supabase/supabase-js';

import type { AppSupabaseClient } from '@/lib/supabase';

type Listener = (event: AuthChangeEvent, session: Session | null) => void;

/** A session with made-up values, for tests only. */
export function fakeSession(email = 'alice@test.local'): Session {
  return {
    access_token: 'test-access-token',
    refresh_token: 'test-refresh-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: 4_000_000_000,
    user: {
      id: '00000000-0000-4000-8000-00000000a11c',
      aud: 'authenticated',
      email,
      app_metadata: {},
      user_metadata: {},
      created_at: '2026-11-01T00:00:00Z',
    },
  };
}

/**
 * Stands in for the Supabase client at the network boundary: auth events are emitted by the
 * test, RPCs and auth calls are jest mocks. `initialSession` undefined means the stored session
 * hasn't been read yet (no INITIAL_SESSION event).
 */
export function createFakeSupabase(initialSession: Session | null | undefined) {
  const listeners = new Set<Listener>();
  let current: Session | null = initialSession ?? null;

  const emit = (event: AuthChangeEvent, session: Session | null) => {
    current = session;
    listeners.forEach((listener) => listener(event, session));
  };

  const auth = {
    onAuthStateChange: jest.fn((listener: Listener) => {
      listeners.add(listener);
      if (initialSession !== undefined) {
        // supabase-js reports the stored session asynchronously after it has loaded it.
        void Promise.resolve().then(() => listener('INITIAL_SESSION', current));
      }
      return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
    }),
    startAutoRefresh: jest.fn(async () => {}),
    stopAutoRefresh: jest.fn(async () => {}),
    signInWithPassword: jest.fn(async () => ({
      data: { session: fakeSession(), user: fakeSession().user },
      error: null,
    })),
    signOut: jest.fn(async () => {
      emit('SIGNED_OUT', null);
      return { error: null };
    }),
  };

  const rpc = jest.fn(async () => ({ data: 'ok', error: null }));

  return {
    client: { auth, rpc } as unknown as AppSupabaseClient,
    auth,
    rpc,
    emit,
    listenerCount: () => listeners.size,
  };
}
