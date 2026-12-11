import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { useResendSignUpCode, useVerifySignUp } from '@/features/auth/api/authMutations';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import { MissingEmail } from '@/features/auth/components/MissingEmail';
import { ResendCodeButton } from '@/features/auth/components/ResendCodeButton';
import { useEmailParam } from '@/features/auth/hooks/useEmailParam';
import { verifyEmailSchema, type VerifyEmailValues } from '@/features/auth/schemas';
import { authErrorMessage } from '@/lib/errors';

/**
 * Confirm the email with the 6-digit code (task 1.3). Success signs in, and the guards open the
 * app. `?resend=1` (from sign-in with an unconfirmed email) sends a fresh code on arrival.
 */
export function VerifyEmailScreen() {
  const email = useEmailParam();
  if (email === null) return <MissingEmail testID="verify-email-screen" />;
  return <VerifyEmailForm email={email} />;
}

function VerifyEmailForm({ email }: { email: string }) {
  const router = useRouter();
  const { resend } = useLocalSearchParams<{ resend?: string }>();
  const verify = useVerifySignUp();
  const resendCode = useResendSignUpCode();
  const { control, handleSubmit } = useForm<VerifyEmailValues>({
    resolver: zodResolver(verifyEmailSchema),
    defaultValues: { code: '' },
  });

  const sentOnArrival = useRef(false);
  const { mutate: sendCode } = resendCode;
  useEffect(() => {
    if (resend === '1' && !sentOnArrival.current) {
      sentOnArrival.current = true;
      sendCode(email);
    }
  }, [resend, email, sendCode]);

  const submit = handleSubmit((values) =>
    verify.mutate({ email, code: verifyEmailSchema.parse(values).code }),
  );

  return (
    <AuthScreenLayout
      testID="verify-email-screen"
      title="Check your email"
      subtitle={`We sent a 6-digit code to ${email}. It can take a minute to arrive; check your spam folder too.`}
      hero
    >
      <FormTextField
        control={control}
        name="code"
        label="6-digit code"
        testID="verify-code"
        keyboardType="number-pad"
        inputMode="numeric"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={8}
        returnKeyType="done"
        onSubmitEditing={() => void submit()}
        editable={!verify.isPending}
      />
      <FormMessage
        testID="verify-error"
        message={verify.isError ? authErrorMessage(verify.error) : null}
      />
      <Button
        testID="verify-submit"
        label="Verify"
        busy={verify.isPending}
        onPress={() => void submit()}
      />
      <ResendCodeButton
        testID="verify-resend"
        send={() => resendCode.mutateAsync(email)}
        pending={resendCode.isPending}
        error={resendCode.error}
        sent={resendCode.isSuccess}
      />
      <Button
        testID="verify-change-email"
        variant="link"
        label="Use a different email"
        onPress={() => router.replace('/sign-up')}
      />
    </AuthScreenLayout>
  );
}
