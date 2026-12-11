import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useForm } from 'react-hook-form';
import { View } from 'react-native';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { useSignIn } from '@/features/auth/api/useSignIn';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import { OrDivider } from '@/features/auth/components/OrDivider';
import { SocialSignInButtons } from '@/features/auth/components/SocialSignInButtons';
import { signInSchema, type SignInValues } from '@/features/auth/schemas';
import { authErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

function errorCode(error: unknown): unknown {
  return typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : null;
}

/**
 * Email + password sign-in (task 1.3), with Continue with Apple / Google / Facebook below
 * (task 6.1). Success: the guards open the app.
 */
export function SignInScreen() {
  const { spacing } = useTheme();
  const router = useRouter();
  const signIn = useSignIn();
  const { control, handleSubmit, getValues } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });

  const submit = handleSubmit((values) => signIn.mutate(signInSchema.parse(values)));
  const unconfirmed = signIn.isError && errorCode(signIn.error) === 'email_not_confirmed';

  return (
    <AuthScreenLayout
      testID="sign-in-screen"
      title="Sign in"
      subtitle="Welcome back. Pick up the daily study where you left off."
      hero
    >
      <FormTextField
        control={control}
        name="email"
        label="Email"
        testID="sign-in-email"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        returnKeyType="next"
        editable={!signIn.isPending}
      />
      <FormTextField
        control={control}
        name="password"
        label="Password"
        testID="sign-in-password"
        password
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
        editable={!signIn.isPending}
      />
      <FormMessage
        testID="sign-in-error"
        message={signIn.isError ? authErrorMessage(signIn.error) : null}
      />
      {unconfirmed ? (
        <Button
          testID="sign-in-verify"
          variant="secondary"
          label="Enter your code"
          onPress={() =>
            router.push({
              pathname: '/verify-email',
              params: { email: getValues('email').trim(), resend: '1' },
            })
          }
        />
      ) : null}
      <Button
        testID="sign-in-submit"
        label="Sign in"
        busy={signIn.isPending}
        onPress={() => void submit()}
      />
      <View style={{ gap: spacing.xs }}>
        <Button
          testID="sign-in-forgot"
          variant="link"
          label="Forgot password?"
          onPress={() =>
            router.push({
              pathname: '/forgot-password',
              params: { email: getValues('email').trim() },
            })
          }
        />
        <Button
          testID="sign-in-create-account"
          variant="link"
          label="Create an account"
          onPress={() => router.replace('/sign-up')}
        />
      </View>
      <OrDivider />
      <SocialSignInButtons testID="sign-in-social" />
    </AuthScreenLayout>
  );
}
