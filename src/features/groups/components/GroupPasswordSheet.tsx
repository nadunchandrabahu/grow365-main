import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useForm } from 'react-hook-form';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { useSetGroupPassword } from '@/features/groups/api/discussion';
import { useGroup } from '@/features/groups/api/groups';
import { GROUP_PASSWORD_INPUT } from '@/features/groups/components/groupPasswordInput';
import { groupIdParam } from '@/features/groups/components/GroupScreen';
import { setPasswordSchema, type SetPasswordValues } from '@/features/groups/schemas';
import { groupActionErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

/**
 * Owner tools (task 4.3, R5): set, change or remove the group's password, in a native form sheet.
 * People already in the group stay either way.
 */
export function GroupPasswordSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = groupIdParam(id);
  const group = useGroup(groupId ?? '');
  const router = useRouter();
  const { colors, spacing, typography } = useTheme();
  const save = useSetGroupPassword();
  const { control, handleSubmit } = useForm<SetPasswordValues>({
    resolver: zodResolver(setPasswordSchema),
    mode: 'onTouched',
    defaultValues: { password: '', confirmPassword: '' },
  });
  const close = () => (router.canGoBack() ? router.back() : router.replace('/groups'));
  const hasPassword = group.data?.hasPassword ?? false;

  const submit = handleSubmit(({ password }) => {
    if (!groupId) return;
    save.mutate({ groupId, password }, { onSuccess: close });
  });
  const confirmRemove = () =>
    Alert.alert(
      'Remove the password?',
      'Anyone will be able to join from Discover. People already in the group stay.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => groupId && save.mutate({ groupId, password: null }, { onSuccess: close }),
        },
      ],
    );

  return (
    <View
      testID="group-password-sheet"
      style={{ backgroundColor: colors.background, padding: spacing.xl, gap: spacing.lg }}
    >
      <View style={{ gap: spacing.xs }}>
        <Text accessibilityRole="header" style={[typography.heading, { color: colors.heading }]}>
          {hasPassword ? 'Change the password' : 'Ask for a password'}
        </Text>
        <Text style={[typography.body, { color: colors.textMuted }]}>
          New members will need it to join. People already in the group stay.
        </Text>
      </View>
      <FormTextField
        control={control}
        name="password"
        label={hasPassword ? 'New password' : 'Password'}
        testID="group-password-new"
        hint="At least 6 characters. Share it only with people you want in the group."
        {...GROUP_PASSWORD_INPUT}
        editable={!save.isPending}
      />
      <FormTextField
        control={control}
        name="confirmPassword"
        label="Type it again"
        testID="group-password-confirm"
        {...GROUP_PASSWORD_INPUT}
        editable={!save.isPending}
      />
      <FormMessage
        testID="group-password-error"
        message={save.isError ? groupActionErrorMessage(save.error) : null}
      />
      <View style={[styles.actions, { gap: spacing.md }]}>
        <Button
          testID="group-password-save"
          label="Save password"
          busy={save.isPending}
          disabled={groupId === null}
          onPress={() => void submit()}
        />
        <Button testID="group-password-cancel" variant="secondary" label="Cancel" onPress={close} />
      </View>
      {hasPassword ? (
        <View style={styles.start}>
          <Button
            testID="group-password-remove"
            variant="link"
            label="Remove the password"
            onPress={confirmRemove}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  start: { alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
});
