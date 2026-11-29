import { useMutation } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { useAccountNotice } from '@/features/auth/store/accountNotice';
import { useDraftStore } from '@/features/journal/hooks/useDraftStore';

/**
 * Profile → Delete account (task 1.5, SPEC R10). The Edge Function deletes the account that owns
 * the session; nothing identifying is sent. Then this device signs out, and the route guards take
 * the person to Welcome, which shows the notice set here.
 *
 * Throws the raw supabase-js error; the screen shows it through `deleteAccountErrorMessage`.
 */
export function useDeleteAccount() {
  const { client } = useAuth();
  const showNotice = useAccountNotice((state) => state.show);
  const drafts = useDraftStore();
  return useMutation({
    mutationFn: async () => {
      const { error } = await client.functions.invoke('delete-account', { method: 'POST' });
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
