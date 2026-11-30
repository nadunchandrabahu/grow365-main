import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { useGroup, useJoinGroup, type JoinResult } from '@/features/groups/api/groups';
import { GROUP_PASSWORD_INPUT } from '@/features/groups/components/groupPasswordInput';
import { groupIdParam } from '@/features/groups/components/GroupScreen';
import { joinPasswordSchema, type JoinPasswordValues } from '@/features/groups/schemas';
import { joinGroupErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

export const WRONG_PASSWORD_MESSAGE =
  'That password isn’t right. Check it with the person who started the group.';
export const RATE_LIMITED_MESSAGE = 'Too many wrong passwords. Wait 15 minutes, then try again.';

/** What the sheet says after an attempt that didn't join. */
export function joinResultMessage(result: JoinResult | null): string | null {
  if (result === 'WRONG_PASSWORD') return WRONG_PASSWORD_MESSAGE;
  if (result === 'RATE_LIMITED') return RATE_LIMITED_MESSAGE;
  return null;
}

/**
 * The password sheet for a locked group (task 4.2, R5). A native form sheet over the group
 * screen; it closes when the person joins, and the group screen then shows them as a member.
 * A wrong password and the 15-minute block (five wrong tries) are said plainly in the sheet.
 */
export function JoinGroupSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = groupIdParam(id) ?? '';
  const router = useRouter();
  const { colors, spacing, typography } = useTheme();
  const group = useGroup(groupId);
  const join = useJoinGroup();
  const [result, setResult] = useState<JoinResult | null>(null);
  const { control, handleSubmit } = useForm<JoinPasswordValues>({
    resolver: zodResolver(joinPasswordSchema),
    defaultValues: { password: '' },
  });

  const close = () => (router.canGoBack() ? router.back() : router.replace('/groups'));
  const submit = handleSubmit(({ password }) => {
    setResult(null);
    join.mutate(
      { groupId, password },
      {
        onSuccess: (outcome) => {
          if (outcome === 'JOINED') close();
          else setResult(outcome);
        },
      },
    );
  });
  const message = join.isError ? joinGroupErrorMessage(join.error) : joinResultMessage(result);

  return (
    <View
      testID="join-sheet"
      style={[{ backgroundColor: colors.background, padding: spacing.xl, gap: spacing.lg }]}
    >
      <View style={{ gap: spacing.xs }}>
        <Text accessibilityRole="header" style={[typography.heading, { color: colors.heading }]}>
          {group.data ? `Join ${group.data.name}` : 'Join this group'}
        </Text>
        <Text style={[typography.body, { color: colors.textMuted }]}>
          This group asks for a password. Ask the person who started it.
        </Text>
      </View>
      <FormTextField
        control={control}
        name="password"
        label="Group password"
        testID="join-password"
        {...GROUP_PASSWORD_INPUT}
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
        editable={!join.isPending}
        autoFocus
      />
      <FormMessage testID="join-error" message={message} />
      <View style={[styles.actions, { gap: spacing.md }]}>
        <Button
          testID="join-submit"
          label="Join group"
          busy={join.isPending}
          onPress={() => void submit()}
        />
        <Button testID="join-cancel" variant="secondary" label="Cancel" onPress={close} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
});
