import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useForm } from 'react-hook-form';
import { Text } from 'react-native';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { useChangePassword } from '@/features/auth/api/authMutations';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import { changePasswordSchema, type ChangePasswordValues } from '@/features/auth/schemas';
import { PROFILE_HREF } from '@/features/profile/routes';
import { changePasswordErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

/**
 * Profile → Change password (task 1.4): the current password (to re-authenticate), then the new
 * one twice. On success this device stays signed in and every other session is signed out.
 */
export function ChangePasswordScreen() {
  const changePassword = useChangePassword();
  const { control, handleSubmit } = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  if (changePassword.isSuccess) return <PasswordChanged />;

  const submit = handleSubmit((values) => {
    const { currentPassword, newPassword } = changePasswordSchema.parse(values);
    changePassword.mutate({ currentPassword, newPassword });
  });

  return (
    <AuthScreenLayout
      testID="change-password-screen"
      title="Change password"
      subtitle="Enter your current password, then choose a new one. Other devices will be signed out."
    >
      <FormTextField
        control={control}
        name="currentPassword"
        label="Current password"
        testID="change-password-current"
        password
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="next"
        editable={!changePassword.isPending}
      />
      <FormTextField
        control={control}
        name="newPassword"
        label="New password"
        testID="change-password-new"
        hint="At least 8 characters, with letters and numbers."
        password
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        editable={!changePassword.isPending}
      />
      <FormTextField
        control={control}
        name="confirmPassword"
        label="Confirm new password"
        testID="change-password-confirm"
        password
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="done"
        onSubmitEditing={() => void submit()}
        editable={!changePassword.isPending}
      />
      <FormMessage
        testID="change-password-error"
        message={changePassword.isError ? changePasswordErrorMessage(changePassword.error) : null}
      />
      <Button
        testID="change-password-submit"
        label="Change password"
        busy={changePassword.isPending}
        onPress={() => void submit()}
      />
    </AuthScreenLayout>
  );
}

function PasswordChanged() {
  const router = useRouter();
  const { colors, typography } = useTheme();
  return (
    <AuthScreenLayout testID="change-password-success" title="Password changed">
      <Text style={[typography.body, { color: colors.text }]}>
        You’re still signed in on this device. Any other devices have been signed out.
      </Text>
      <Button
        testID="change-password-done"
        label="Done"
        // Back to Profile; replace if the screen was opened without it underneath (a link).
        onPress={() => (router.canGoBack() ? router.back() : router.replace(PROFILE_HREF))}
      />
    </AuthScreenLayout>
  );
}
