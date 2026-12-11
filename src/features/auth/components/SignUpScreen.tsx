import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/form/Button';
import { Checkbox } from '@/components/form/Checkbox';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { useSignUp } from '@/features/auth/api/authMutations';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import { signUpSchema, type SignUpValues } from '@/features/auth/schemas';
import { authErrorMessage } from '@/lib/errors';
import { LEGAL_URLS } from '@/lib/links';
import { useTheme } from '@/theme';

/** Create an account (task 1.3): name, email, password and the Terms; then the email code. */
export function SignUpScreen() {
  const { spacing } = useTheme();
  const router = useRouter();
  const signUp = useSignUp();
  const { control, handleSubmit } = useForm<SignUpValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { displayName: '', email: '', password: '', acceptTerms: false },
  });

  const submit = handleSubmit((values) => {
    const { displayName, email, password } = signUpSchema.parse(values);
    signUp.mutate(
      { displayName, email, password },
      {
        onSuccess: () => router.push({ pathname: '/verify-email', params: { email } }),
      },
    );
  });

  return (
    <AuthScreenLayout
      testID="sign-up-screen"
      title="Create your account"
      subtitle="We’ll email you a 6-digit code to confirm it’s you."
      hero
    >
      <FormTextField
        control={control}
        name="displayName"
        label="Your name"
        testID="sign-up-name"
        hint="Shown to people in your groups."
        autoComplete="name"
        textContentType="name"
        autoCapitalize="words"
        maxLength={60}
        returnKeyType="next"
        editable={!signUp.isPending}
      />
      <FormTextField
        control={control}
        name="email"
        label="Email"
        testID="sign-up-email"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
        editable={!signUp.isPending}
      />
      <FormTextField
        control={control}
        name="password"
        label="Password"
        testID="sign-up-password"
        hint="At least 8 characters, with letters and numbers."
        password
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="done"
        editable={!signUp.isPending}
      />
      <View style={{ gap: spacing.xs }}>
        <Controller
          control={control}
          name="acceptTerms"
          render={({ field, fieldState }) => (
            <Checkbox
              testID="sign-up-terms"
              label="I agree to the Terms of Use and Privacy Policy"
              checked={field.value}
              onChange={field.onChange}
              error={fieldState.error?.message}
            />
          )}
        />
        <View style={[styles.links, { gap: spacing.sm }]}>
          <Button
            testID="sign-up-terms-link"
            variant="link"
            label="Terms of Use"
            onPress={() => void WebBrowser.openBrowserAsync(LEGAL_URLS.terms)}
          />
          <Button
            testID="sign-up-privacy-link"
            variant="link"
            label="Privacy Policy"
            onPress={() => void WebBrowser.openBrowserAsync(LEGAL_URLS.privacy)}
          />
        </View>
      </View>
      <FormMessage
        testID="sign-up-error"
        message={signUp.isError ? authErrorMessage(signUp.error) : null}
      />
      <Button
        testID="sign-up-submit"
        label="Create account"
        busy={signUp.isPending}
        onPress={() => void submit()}
      />
      <Button
        testID="sign-up-sign-in"
        variant="link"
        label="I already have an account"
        onPress={() => router.replace('/sign-in')}
      />
    </AuthScreenLayout>
  );
}

const styles = StyleSheet.create({
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});
