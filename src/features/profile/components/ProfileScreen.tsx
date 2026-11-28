import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSignOut } from '@/features/auth/api/useSignOut';
import { useAuth } from '@/features/auth/components/AuthProvider';
import { useTheme } from '@/theme';

/**
 * Profile, first version (tasks 1.4, 1.5): the signed-in email, Change password, Sign out and
 * Delete account.
 * The full profile from SPEC §2 (avatar, name, streaks, Appearance, Notifications, legal links,
 * Delete account, app version) is built in tasks 1.5, 1.6 and 5.1–5.3. Everything here comes from
 * the stored session, so there's no loading or offline state to show; sign-out has its own error.
 */
export function ProfileScreen() {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  const { session } = useAuth();
  const signOut = useSignOut();
  const router = useRouter();

  const rowStyle = {
    minHeight: minTouchTarget,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  };

  return (
    <SafeAreaView
      testID="profile-screen"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <ScrollView contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg }}>
        <View style={{ gap: spacing.xs }}>
          <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
            Profile
          </Text>
          {session?.user.email ? (
            <Text style={[typography.body, { color: colors.textMuted }]}>{session.user.email}</Text>
          ) : null}
        </View>

        {/* A plain Pressable, not <Link asChild>: Link drops Pressable's style function. */}
        <Pressable
          testID="profile-change-password"
          accessibilityRole="link"
          accessibilityLabel="Change password"
          onPress={() => router.push('/profile/change-password')}
          style={({ pressed }) => [styles.row, rowStyle, { opacity: pressed ? 0.7 : 1 }]}
        >
          <Text style={[typography.label, styles.rowLabel, { color: colors.text }]}>
            Change password
          </Text>
          <Text
            importantForAccessibility="no"
            accessibilityElementsHidden
            style={[typography.label, { color: colors.icon }]}
          >
            ›
          </Text>
        </Pressable>

        <Pressable
          testID="profile-sign-out"
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          accessibilityState={{ disabled: signOut.isPending, busy: signOut.isPending }}
          disabled={signOut.isPending}
          onPress={() => signOut.mutate()}
          style={({ pressed }) => [
            styles.row,
            rowStyle,
            { opacity: pressed || signOut.isPending ? 0.7 : 1 },
          ]}
        >
          <Text style={[typography.label, styles.rowLabel, { color: colors.text }]}>Sign out</Text>
        </Pressable>
        {signOut.isError ? (
          <Text
            testID="profile-sign-out-error"
            accessibilityRole="alert"
            style={[typography.caption, { color: colors.textDanger }]}
          >
            Couldn’t sign out. Check your connection and try again.
          </Text>
        ) : null}

        {/* Separated from the everyday rows: the one destructive action (task 1.5). */}
        <Pressable
          testID="profile-delete-account"
          accessibilityRole="link"
          accessibilityLabel="Delete account"
          onPress={() => router.push('/profile/delete-account')}
          style={({ pressed }) => [
            styles.row,
            rowStyle,
            { marginTop: spacing.xl, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <Text style={[typography.label, styles.rowLabel, { color: colors.textDanger }]}>
            Delete account
          </Text>
          <Text
            importantForAccessibility="no"
            accessibilityElementsHidden
            style={[typography.label, { color: colors.icon }]}
          >
            ›
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowLabel: {
    flex: 1,
  },
});
