import { useMutation } from '@tanstack/react-query';

import { signOutOfGoogle } from '@/features/auth/api/socialSignIn';
import { useAuth } from '@/features/auth/components/AuthProvider';
import { unregisterThisPhone } from '@/features/notifications/lib/pushToken';

/**
 * Signs out on this phone only (scope `local`): the session is revoked on the server and
 * removed from storage. Other devices stay signed in; task 1.4 signs them out on a password
 * change. The cache is cleared by AuthProvider when SIGNED_OUT arrives.
 */
export function useSignOut() {
  const { client } = useAuth();
  return useMutation({
    mutationFn: async () => {
      // Task 5.4: this phone stops getting this account's group pushes (best effort, first, while
      // the session can still delete the account's own token row).
      await unregisterThisPhone(client);
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
      // Task 6.1: forget the Google account picked on this phone, so the next person chooses.
      await signOutOfGoogle();
    },
  });
}
