import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import { useMyProfile } from '@/features/profile/api/profile';
import { useKeepClosed, useRestoreAccount } from '@/features/profile/api/useDeleteAccount';
import { formatLongDate } from '@/lib/dates';
import { restoreAccountErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

/**
 * Signing in to a closed account (6.1aa, R10). The route guard in `(app)/_layout.tsx` shows only
 * this while the profile says the account is closed. It says when the account will be deleted
 * (in the person's own time zone, as the email does) and offers the three ways on:
 * - Restore my account: their journal, groups, posts and replies come back. A group they owned
 *   that passed to someone else takes them back as a member.
 * - Keep it closed: signs out; nothing changes.
 * - Delete everything now: the same screen as Profile → Delete account, without the close option.
 */
export function AccountClosedScreen() {
  const router = useRouter();
  const { colors, spacing, typography } = useTheme();
  const profile = useMyProfile();
  const restore = useRestoreAccount();
  const keepClosed = useKeepClosed();
  const closedUntil = profile.data?.closedUntil ?? null;
  const day =
    closedUntil === null ? '' : formatLongDate(closedUntil, undefined, profile.data?.timezone);
  const busy = restore.isPending || keepClosed.isPending;

  return (
    <AuthScreenLayout
      testID="account-closed-screen"
      title="Your account is closed"
      subtitle={day ? `It will be deleted, with everything in it, on ${day}.` : undefined}
      topInset
      hero
    >
      <View style={{ gap: spacing.sm }}>
        <Text style={[typography.body, { color: colors.text }]}>
          Restore it to pick up where you left off. Your journal, groups, posts and replies come
          back as you left them.
        </Text>
        <Text style={[typography.body, { color: colors.textMuted }]}>
          If a group you started passed to someone else while you were away, you’ll be back in it as
          a member.
        </Text>
      </View>
      <FormMessage
        testID="account-closed-error"
        message={restore.isError ? restoreAccountErrorMessage(restore.error) : null}
      />
      <View style={{ gap: spacing.md }}>
        <Button
          testID="account-closed-restore"
          label="Restore my account"
          disabled={keepClosed.isPending}
          busy={restore.isPending}
          onPress={() => restore.mutate()}
        />
        <Button
          testID="account-closed-keep"
          variant="secondary"
          label="Keep it closed"
          disabled={restore.isPending}
          busy={keepClosed.isPending}
          onPress={() => keepClosed.mutate()}
        />
      </View>
      <View style={styles.links}>
        <Button
          testID="account-closed-delete"
          variant="link"
          label="Delete everything now"
          disabled={busy}
          onPress={() => router.push('/profile/delete-account')}
        />
      </View>
    </AuthScreenLayout>
  );
}

const styles = StyleSheet.create({
  links: { flexDirection: 'row', flexWrap: 'wrap' },
});
