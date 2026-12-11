import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { useRequestPasswordReset } from '@/features/auth/api/authMutations';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import { forgotPasswordSchema, type ForgotPasswordValues } from '@/features/auth/schemas';
import { authErrorMessage } from '@/lib/errors';

/** Forgot password, step 1 (task 1.3): send a reset code to the email. */
export function ForgotPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const request = useRequestPasswordReset();
  const { control, handleSubmit } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    // Only a prefill: the schema validates it on submit like anything typed.
    defaultValues: { email: typeof params.email === 'string' ? params.email : '' },
  });

  const submit = handleSubmit((values) => {
    const { email } = forgotPasswordSchema.parse(values);
    request.mutate(email, {
      onSuccess: () => router.push({ pathname: '/reset-password', params: { email } }),
    });
  });

  return (
    <AuthScreenLayout
      testID="forgot-password-screen"
      title="Reset your password"
      subtitle="Enter your email and we’ll send you a 6-digit code."
      hero
    >
      <FormTextField
        control={control}
        name="email"
        label="Email"
        testID="forgot-email"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="send"
        onSubmitEditing={() => void submit()}
        editable={!request.isPending}
      />
      <FormMessage
        testID="forgot-error"
        message={request.isError ? authErrorMessage(request.error) : null}
      />
      <Button
        testID="forgot-submit"
        label="Send code"
        busy={request.isPending}
        onPress={() => void submit()}
      />
    </AuthScreenLayout>
  );
}
