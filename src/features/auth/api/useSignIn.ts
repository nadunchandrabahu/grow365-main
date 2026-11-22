import { useMutation } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/components/AuthProvider';

export type SignInInput = { email: string; password: string };

/**
 * Email + password sign-in. On success supabase-js stores the session (encrypted) and emits
 * SIGNED_IN; the route guards then move to the app. The error is the raw AuthError: show it
 * through `authErrorMessage`, never directly.
 */
export function useSignIn() {
  const { client } = useAuth();
  return useMutation({
    mutationFn: async ({ email, password }: SignInInput) => {
      const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
    },
  });
}
