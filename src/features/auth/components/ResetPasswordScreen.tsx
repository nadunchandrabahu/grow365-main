import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { useRequestPasswordReset, useResetPassword } from '@/features/auth/api/authMutations';
import { useSignOut } from '@/features/auth/api/useSignOut';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import { useAuth } from '@/features/auth/components/AuthProvider';
import { MissingEmail } from '@/features/auth/components/MissingEmail';
import { ResendCodeButton } from '@/features/auth/components/ResendCodeButton';
import { useEmailParam } from '@/features/auth/hooks/useEmailParam';
import { resetPasswordSchema, type ResetPasswordValues } from '@/features/auth/schemas';
import { authErrorMessage } from '@/lib/errors';

/**
 * Forgot password, step 2 (task 1.3): the code from the email and a new password. The code
 * signs the person in for recovery; the guards keep them here until the password is saved.
 */
export function ResetPasswordScreen() {
  const email = useEmailParam();
  if (email === null) return <MissingEmail testID="reset-password-screen" />;
  return <ResetPasswordForm email={email} />;
}

function ResetPasswordForm({ email }: { email: string }) {
  const router = useRouter();
  const { recovering } = useAuth();
  const reset = useResetPassword();
  const resendCode = useRequestPasswordReset();
  const signOut = useSignOut();
  const { control, handleSubmit } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { code: '', password: '', confirmPassword: '' },
  });

  const submit = handleSubmit((values) => {
    const { code, password } = resetPasswordSchema.parse(values);
    reset.mutate({ email, code, password });
  });

  const cancel = () => {
    // If the code was already accepted there's a recovery session: end it before leaving.
    if (recovering) {
      signOut.mutate(undefined, { onSettled: () => router.replace('/welcome') });
    } else {
      router.replace('/welcome');
    }
  };

  return (
    <AuthScreenLayout
      testID="reset-password-screen"
      title="Enter your code"
      subtitle={`If there’s an account for ${email}, we’ve sent it a 6-digit code. Enter it below with your new password.`}
      hero
    >
      <FormTextField
        control={control}
        name="code"
        label="6-digit code"
        testID="reset-code"
        keyboardType="number-pad"
        inputMode="numeric"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={8}
        returnKeyType="next"
        editable={!reset.isPending && !recovering}
      />
      <FormTextField
        control={control}
        name="password"
        label="New password"
        testID="reset-password"
        hint="At least 8 characters, with letters and numbers."
        password
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        editable={!reset.isPending}
      />
      <FormTextField
        control={control}
        name="confirmPassword"
        label="Confirm new password"
        testID="reset-confirm"
        password
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="done"
        onSubmitEditing={() => void submit()}
        editable={!reset.isPending}
      />
      <FormMessage
        testID="reset-error"
        message={reset.isError ? authErrorMessage(reset.error) : null}
      />
      <Button
        testID="reset-submit"
        label="Set new password"
        busy={reset.isPending}
        onPress={() => void submit()}
      />
      {recovering ? null : (
        <ResendCodeButton
          testID="reset-resend"
          send={() => resendCode.mutateAsync(email)}
          pending={resendCode.isPending}
          error={resendCode.error}
          sent={resendCode.isSuccess}
        />
      )}
      <Button
        testID="reset-cancel"
        variant="link"
        label="Cancel"
        busy={signOut.isPending}
        onPress={cancel}
      />
    </AuthScreenLayout>
  );
}
