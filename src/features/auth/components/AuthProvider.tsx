import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { bindAutoRefreshToAppState, type AppStateLike } from '@/lib/auth/autoRefresh';
import type { AppSupabaseClient } from '@/lib/supabase';

export type AuthStatus = 'loading' | 'signedIn' | 'signedOut';

export type AuthContextValue = {
  /** `loading` until supabase-js has read the stored session. */
  status: AuthStatus;
  session: Session | null;
  client: AppSupabaseClient;
};

const AuthContext = createContext<AuthContextValue | null>(null);

type Props = {
  client: AppSupabaseClient;
  /** Injected in tests; the real AppState otherwise. */
  appState?: AppStateLike;
  children: ReactNode;
};

type State = { status: AuthStatus; session: Session | null };

/**
 * Tracks whether someone is signed in (task 1.2). The route guards in the root layout read
 * `status`; this provider never decides access to data, which stays with RLS in Postgres.
 */
export function AuthProvider({ client, appState = AppState, children }: Props) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<State>({ status: 'loading', session: null });

  useEffect(() => {
    // INITIAL_SESSION arrives once the stored session has been read (and refreshed if needed),
    // then SIGNED_IN, TOKEN_REFRESHED, USER_UPDATED and SIGNED_OUT as they happen.
    // Never call other supabase-js methods inside this callback (it holds the auth lock).
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      setState(session ? { status: 'signedIn', session } : { status: 'signedOut', session: null });
    });
    return () => data.subscription.unsubscribe();
  }, [client]);

  useEffect(() => bindAutoRefreshToAppState(client.auth, appState), [client, appState]);

  useEffect(() => {
    // Nothing cached for one person may be shown to the next. This runs after the signed-in
    // screens have unmounted, so no query is re-created behind it.
    if (state.status === 'signedOut') queryClient.clear();
  }, [state.status, queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({ status: state.status, session: state.session, client }),
    [state, client],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (value === null) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
