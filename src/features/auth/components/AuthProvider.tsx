import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { useAccountNotice } from '@/features/auth/store/accountNotice';
import { useSuggestedName } from '@/features/auth/store/suggestedName';
import { useJournalView } from '@/features/journal/lib/journalView';
import { bindAutoRefreshToAppState, type AppStateLike } from '@/lib/auth/autoRefresh';
import type { AppSupabaseClient } from '@/lib/supabase';

export type AuthStatus = 'loading' | 'signedIn' | 'signedOut';

export type AuthContextValue = {
  /** `loading` until supabase-js has read the stored session. */
  status: AuthStatus;
  session: Session | null;
  /**
   * True after a password-reset code was accepted (PASSWORD_RECOVERY) and until the new
   * password is saved. The session is real, but the guards keep the person on the reset screen.
   */
  recovering: boolean;
  /** Call once the new password has been saved; the guards then open the app. */
  finishRecovery: () => void;
  client: AppSupabaseClient;
};

const AuthContext = createContext<AuthContextValue | null>(null);

type Props = {
  client: AppSupabaseClient;
  /** Injected in tests; the real AppState otherwise. */
  appState?: AppStateLike;
  children: ReactNode;
};

type State = { status: AuthStatus; session: Session | null; recovering: boolean };

/**
 * Tracks whether someone is signed in (tasks 1.2, 1.3). The route guards in the root layout
 * read `status` and `recovering`; this provider never decides access to data, which stays with
 * RLS in Postgres.
 */
export function AuthProvider({ client, appState = AppState, children }: Props) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<State>({
    status: 'loading',
    session: null,
    recovering: false,
  });

  useEffect(() => {
    // INITIAL_SESSION arrives once the stored session has been read (and refreshed if needed),
    // then SIGNED_IN, PASSWORD_RECOVERY, TOKEN_REFRESHED, USER_UPDATED and SIGNED_OUT.
    // Never call other supabase-js methods inside this callback (it holds the auth lock).
    const { data } = client.auth.onAuthStateChange((event, session) => {
      setState((previous) => {
        if (!session) return { status: 'signedOut', session: null, recovering: false };
        // Recovery starts with PASSWORD_RECOVERY and only ends through finishRecovery (or a
        // sign-out), so USER_UPDATED or TOKEN_REFRESHED in between can't open the app early.
        const recovering =
          event === 'PASSWORD_RECOVERY' || (previous.recovering && event !== 'SIGNED_IN');
        return { status: 'signedIn', session, recovering };
      });
    });
    return () => data.subscription.unsubscribe();
  }, [client]);

  useEffect(() => bindAutoRefreshToAppState(client.auth, appState), [client, appState]);

  useEffect(() => {
    // Nothing cached for one person may be shown to the next. This runs after the signed-in
    // screens have unmounted, so no query is re-created behind it.
    if (state.status === 'signedOut') queryClient.clear();
  }, [state.status, queryClient]);

  // One-off messages held in memory for the signed-out screens belong to one visit, never to the
  // next person (the human's report, 2026-12-17: after a deletion, a Google sign-in skipped
  // Welcome's buttons, so "Your account has been deleted." was still there at the next sign-out).
  // A sign-in drops Welcome's notice; a sign-out drops the name Apple shared and puts the
  // journal back at all entries (6.1aj).
  const previousStatus = useRef<AuthStatus>('loading');
  useEffect(() => {
    const previous = previousStatus.current;
    previousStatus.current = state.status;
    if (state.status === previous) return;
    if (state.status === 'signedIn') useAccountNotice.getState().clear();
    if (state.status === 'signedOut' && previous === 'signedIn') {
      useSuggestedName.getState().set(null);
      useJournalView.getState().reset();
    }
  }, [state.status]);

  const finishRecovery = useCallback(
    () => setState((previous) => ({ ...previous, recovering: false })),
    [],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status: state.status,
      session: state.session,
      recovering: state.recovering,
      finishRecovery,
      client,
    }),
    [state, finishRecovery, client],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (value === null) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
