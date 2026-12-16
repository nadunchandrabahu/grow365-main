import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { useAccountNotice } from '@/features/auth/store/accountNotice';
import { useDraftStore } from '@/features/journal/hooks/useDraftStore';
import { isNotClosedError } from '@/lib/errors';

/**
 * Profile → Delete account → Delete everything now (task 1.5, SPEC R10). The Edge Function deletes
 * the account that owns the session; nothing identifying is sent. Then this device signs out, and
 * the route guards take the person to Welcome, which shows the notice set here.
 *
 * Throws the raw supabase-js error; the screen shows it through `deleteAccountErrorMessage`.
 */
export function useDeleteAccount() {
  const { client } = useAuth();
  const showNotice = useAccountNotice((state) => state.show);
  const drafts = useDraftStore();
  return useMutation({
    mutationFn: async () => {
      const { error } = await client.functions.invoke('delete-account', {
        method: 'POST',
        body: { mode: 'now' },
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      showNotice('accountDeleted');
      // Unsaved journal writing kept on this phone goes with the account (R10). Best effort.
      await drafts?.clear().catch(() => undefined);
      // The account is gone on the server; this clears the stored session (and emits
      // SIGNED_OUT, which also clears the query cache). Its own errors don't change anything.
      await client.auth.signOut({ scope: 'local' });
    },
  });
}

/**
 * Profile → Delete account → Close my account (6.1aa, R10). The Edge Function closes the account
 * that owns the session (deleted after 30 days, restorable until then), emails the date and signs
 * it out everywhere. Then this device clears its own session; Welcome says how to restore.
 * Journal drafts on this phone stay, as on any sign-out: the account may come back.
 *
 * Throws the raw supabase-js error; the screen shows it through `closeAccountErrorMessage`.
 */
export function useCloseAccount() {
  const { client } = useAuth();
  const showNotice = useAccountNotice((state) => state.show);
  return useMutation({
    mutationFn: async () => {
      const { error } = await client.functions.invoke('delete-account', {
        method: 'POST',
        body: { mode: 'close' },
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      showNotice('accountClosed');
      // The server has already ended every session; this clears the one stored here.
      await client.auth.signOut({ scope: 'local' });
    },
  });
}

/**
 * The account-closed screen → Restore my account (6.1aa). restore_account puts back the person's
 * groups, posts and replies; then every query is asked again, and the profile (now open) lets the
 * route guard show the app. Restored on another phone meanwhile (NOT_CLOSED) counts as done.
 */
export function useRestoreAccount() {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await client.rpc('restore_account');
      if (error && !isNotClosedError(error)) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

/** The account-closed screen → Keep it closed: just signs out here; Welcome says how to restore. */
export function useKeepClosed() {
  const { client } = useAuth();
  const showNotice = useAccountNotice((state) => state.show);
  return useMutation({
    mutationFn: async () => {
      showNotice('accountClosed');
      await client.auth.signOut({ scope: 'local' });
    },
  });
}
