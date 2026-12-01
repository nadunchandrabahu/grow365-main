import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSignOut } from '@/features/auth/api/useSignOut';
import { useAuth } from '@/features/auth/components/AuthProvider';
import { hasPassword } from '@/features/auth/lib/accountMethods';
import { ServerStatus } from '@/features/home/components/ServerStatus';
import {
  openReportsLabel,
  useIsModerator,
  useOpenReports,
} from '@/features/moderation/api/moderation';
import { useNotificationPrefs } from '@/features/notifications/api/prefs';
import { useMyProfile } from '@/features/profile/api/profile';
import { ProfileHeader } from '@/features/profile/components/ProfileHeader';
import { THEME_LABELS } from '@/features/settings/components/AppearanceScreen';
import { useStreak } from '@/features/streak/api/streak';
import { formatClockTime } from '@/lib/dates';
import { requireEnv } from '@/lib/env';
import { LEGAL_URLS } from '@/lib/links';
import { useTheme } from '@/theme';

/**
 * Profile (SPEC §2). The header (task 5.1) shows the photo, name, email, both streaks, when the
 * account started and its timezone, with its own loading, error and offline states; pull down to
 * refresh it. Below it, groups of rows separated by space alone: the account (Edit profile, Change
 * password, Moderation for moderators), Appearance (task 5.2), information pages (opened in the
 * browser), Sign out, developer tools outside production, and Delete account kept apart as the
 * one destructive action. The app version closes the page. Appearance (5.2) and Notifications
 * (5.3) sit together.
 */
export function ProfileScreen() {
  const { colors, spacing, typography, preference } = useTheme();
  const { client, session } = useAuth();
  const signOut = useSignOut();
  const router = useRouter();
  const { appEnv } = requireEnv();
  const openPage = (url: string) => void WebBrowser.openBrowserAsync(url);
  const profile = useMyProfile();
  const streak = useStreak();
  const refreshing = (profile.isRefetching || streak.isRefetching) && !profile.isLoading;
  const version = Constants.expoConfig?.version;

  return (
    <SafeAreaView
      testID="profile-screen"
      edges={['top', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void profile.refetch();
              void streak.refetch();
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <ProfileHeader />

        <View style={{ gap: spacing.sm }}>
          <ProfileRow
            testID="profile-edit"
            label="Edit profile"
            kind="screen"
            onPress={() => router.push('/profile/edit')}
          />
          {/* Accounts made with Google, Apple or Facebook have no password (task 6.1). */}
          {hasPassword(session) ? (
            <ProfileRow
              testID="profile-change-password"
              label="Change password"
              kind="screen"
              onPress={() => router.push('/profile/change-password')}
            />
          ) : null}
          <ModerationRow onPress={() => router.push('/moderation')} />
        </View>

        <View style={{ gap: spacing.sm }}>
          <ProfileRow
            testID="profile-appearance"
            label="Appearance"
            value={THEME_LABELS[preference]}
            kind="screen"
            onPress={() => router.push('/profile/appearance')}
          />
          <NotificationsRow onPress={() => router.push('/profile/notifications')} />
        </View>

        <View style={{ gap: spacing.sm }}>
          <ProfileRow
            testID="profile-privacy"
            label="Privacy Policy"
            kind="web"
            onPress={() => openPage(LEGAL_URLS.privacy)}
          />
          <ProfileRow
            testID="profile-terms"
            label="Terms of Use"
            kind="web"
            onPress={() => openPage(LEGAL_URLS.terms)}
          />
          <ProfileRow
            testID="profile-help"
            label="Help and contact"
            kind="web"
            onPress={() => openPage(LEGAL_URLS.support)}
          />
        </View>

        <View style={{ gap: spacing.sm }}>
          <ProfileRow
            testID="profile-sign-out"
            label="Sign out"
            kind="action"
            busy={signOut.isPending}
            onPress={() => signOut.mutate()}
          />
          {signOut.isError ? (
            <Text
              testID="profile-sign-out-error"
              accessibilityRole="alert"
              style={[typography.caption, { color: colors.textDanger }]}
            >
              Couldn’t sign out. Check your connection and try again.
            </Text>
          ) : null}
        </View>

        {appEnv !== 'prod' ? (
          // Developer tools (not in production builds): which server this build talks to, and
          // the reader spike until 2.5 replaces it.
          <View style={{ gap: spacing.sm }}>
            <Text
              accessibilityRole="header"
              style={[typography.heading, { color: colors.heading }]}
            >
              Developer
            </Text>
            <ServerStatus client={client} appEnv={appEnv} />
            <ProfileRow
              testID="profile-spike-reader-link"
              label="Open the reader spike"
              kind="screen"
              onPress={() => router.push('/spike-reader')}
            />
          </View>
        ) : null}

        {/* Kept apart from everything else: the one destructive action (task 1.5). */}
        <ProfileRow
          testID="profile-delete-account"
          label="Delete account"
          kind="screen"
          danger
          onPress={() => router.push('/profile/delete-account')}
        />

        {version ? (
          <Text
            testID="profile-version"
            style={[typography.caption, styles.version, { color: colors.textMuted }]}
          >
            Grow365 version {version}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Notifications (task 5.3), showing whether the daily reminder is on and when. */
function NotificationsRow({ onPress }: { onPress: () => void }) {
  const prefs = useNotificationPrefs();
  const value = prefs.data
    ? prefs.data.reminderEnabled
      ? `Reminder ${formatClockTime(prefs.data.reminderTime)}`
      : 'Reminder off'
    : undefined;
  return (
    <ProfileRow
      testID="profile-notifications"
      label="Notifications"
      value={value}
      kind="screen"
      onPress={onPress}
    />
  );
}

/**
 * Moderators only (task 4.4): the way into the moderation queue, with how many reports are open.
 * Hidden for everyone else (the server refuses them anyway).
 */
function ModerationRow({ onPress }: { onPress: () => void }) {
  const moderator = useIsModerator();
  const reports = useOpenReports(moderator.data === true);
  if (moderator.data !== true) return null;
  const count = reports.data?.length;
  return (
    <ProfileRow
      testID="profile-moderation"
      label={count === undefined ? 'Moderation' : `Moderation: ${openReportsLabel(count)}`}
      kind="screen"
      onPress={onPress}
    />
  );
}

type RowProps = {
  testID: string;
  label: string;
  /** The current setting, shown before the mark and read as "Label: value". */
  value?: string;
  /** `screen` opens an app screen (›), `web` opens a page in the browser (↗), `action` acts here. */
  kind: 'screen' | 'web' | 'action';
  onPress: () => void;
  danger?: boolean;
  busy?: boolean;
};

/**
 * One tappable row. A plain Pressable rather than <Link asChild>, which drops Pressable's style
 * function (task 1.4). The trailing mark is decorative; the hint tells screen readers the same.
 */
function ProfileRow({
  testID,
  label,
  value,
  kind,
  onPress,
  danger = false,
  busy = false,
}: RowProps) {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  const mark = kind === 'screen' ? '›' : kind === 'web' ? '↗' : null;
  return (
    <Pressable
      testID={testID}
      accessibilityRole={kind === 'action' ? 'button' : 'link'}
      accessibilityLabel={value ? `${label}: ${value}` : label}
      accessibilityHint={kind === 'web' ? 'Opens in your browser' : undefined}
      accessibilityState={kind === 'action' ? { disabled: busy, busy } : undefined}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          minHeight: minTouchTarget,
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.md,
          borderRadius: radii.md,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          opacity: pressed || busy ? 0.7 : 1,
        },
      ]}
    >
      <Text
        style={[
          typography.label,
          styles.rowLabel,
          { color: danger ? colors.textDanger : colors.text },
        ]}
      >
        {label}
      </Text>
      {value ? (
        <Text style={[typography.body, { color: colors.textMuted, marginRight: spacing.sm }]}>
          {value}
        </Text>
      ) : null}
      {mark !== null ? (
        <Text
          importantForAccessibility="no"
          accessibilityElementsHidden
          style={[typography.label, { color: colors.icon }]}
        >
          {mark}
        </Text>
      ) : null}
    </Pressable>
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
  version: {
    textAlign: 'center',
  },
});
