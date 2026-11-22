import { useMutation } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/components/AuthProvider';

/**
 * Signs out on this phone only (scope `local`): the session is revoked on the server and
 * removed from storage. Other devices stay signed in; task 1.4 signs them out on a password
 * change. The cache is cleared by AuthProvider when SIGNED_OUT arrives.
 */
export function useSignOut() {
  const { client } = useAuth();
  return useMutation({
    mutationFn: async () => {
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
    },
  });
}
