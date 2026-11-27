import { useMutation } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { deviceTimeZone } from '@/lib/dates';

/**
 * Auth calls for the sign-up, verification and password-reset screens (task 1.3).
 * Each throws the raw AuthError; screens show it through `authErrorMessage`, never directly.
 * Inputs arrive already validated and trimmed by the zod schemas in `../schemas.ts`.
 */

export type SignUpInput = { displayName: string; email: string; password: string };

/** Creates the account. Email confirmation is on, so there's no session until the code. */
export function useSignUp() {
  const { client } = useAuth();
  return useMutation({
    mutationFn: async ({ displayName, email, password }: SignUpInput) => {
      const { error } = await client.auth.signUp({
        email,
        password,
        options: {
          // Read by the sign-up trigger (SPEC §6): name, Terms, optional timezone.
          data: { display_name: displayName, terms_accepted: true, timezone: deviceTimeZone() },
        },
      });
      if (error) throw error;
    },
  });
}

/** Confirms the email with the 6-digit code. Success signs in (SIGNED_IN). */
export function useVerifySignUp() {
  const { client } = useAuth();
  return useMutation({
    mutationFn: async ({ email, code }: { email: string; code: string }) => {
      const { error } = await client.auth.verifyOtp({ email, token: code, type: 'email' });
      if (error) throw error;
    },
  });
}

/** Sends a new sign-up code. */
export function useResendSignUpCode() {
  const { client } = useAuth();
  return useMutation({
    mutationFn: async (email: string) => {
      const { error } = await client.auth.resend({ type: 'signup', email });
      if (error) throw error;
    },
  });
}

/**
 * Sends a password-reset code. Supabase answers the same way whether or not the account
 * exists, so the app never learns (or shows) who has an account.
 */
export function useRequestPasswordReset() {
  const { client } = useAuth();
  return useMutation({
    mutationFn: async (email: string) => {
      const { error } = await client.auth.resetPasswordForEmail(email);
      if (error) throw error;
    },
  });
}

export type ResetPasswordInput = { email: string; code: string; password: string };

/**
 * Checks the reset code (which signs in, as PASSWORD_RECOVERY), then saves the new password,
 * then lets the guards open the app. If the code was already accepted (an earlier attempt
 * failed only on the password), it isn't sent again: codes work once.
 */
export function useResetPassword() {
  const { client, recovering, finishRecovery } = useAuth();
  return useMutation({
    mutationFn: async ({ email, code, password }: ResetPasswordInput) => {
      if (!recovering) {
        const verified = await client.auth.verifyOtp({ email, token: code, type: 'recovery' });
        if (verified.error) throw verified.error;
      }
      const { error } = await client.auth.updateUser({ password });
      if (error) throw error;
    },
    onSuccess: finishRecovery,
  });
}
