import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSignOut } from '@/features/auth/api/useSignOut';
import { useAuth } from '@/features/auth/components/AuthProvider';
import { ServerStatus } from '@/features/home/components/ServerStatus';
import {
  openReportsLabel,
  useIsModerator,
  useOpenReports,
} from '@/features/moderation/api/moderation';
import { ThemePicker } from '@/features/settings/components/ThemePicker';
import { requireEnv } from '@/lib/env';
import { LEGAL_URLS } from '@/lib/links';
import { useTheme } from '@/theme';

/**
 * Profile, first version (tasks 1.4–1.6): the signed-in email, then groups of rows separated by
 * space alone: account (Change password), information (Privacy Policy, Terms of Use, Help and
 * contact, opened in the browser), Sign out, and Delete account kept apart as the one destructive
 * action. The full profile from SPEC §2 (avatar, name, streaks, Appearance, Notifications, app
 * version) comes in 5.1–5.3. Everything here comes from the stored session, so there's no loading
 * or offline state; sign-out has its own error, and the browser shows its own offline page.
 */
export function ProfileScreen() {
  const { colors, spacing, typography } = useTheme();
  const { session, client } = useAuth();
  const signOut = useSignOut();
  const router = useRouter();
  const { appEnv } = requireEnv();
  const openPage = (url: string) => void WebBrowser.openBrowserAsync(url);

  return (
    <SafeAreaView
      testID="profile-screen"
      edges={['top', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <ScrollView contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <View style={{ gap: spacing.xs }}>
          <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
            Profile
          </Text>
          {session?.user.email ? (
            <Text style={[typography.body, { color: colors.textMuted }]}>{session.user.email}</Text>
          ) : null}
        </View>

        <ProfileRow
          testID="profile-change-password"
          label="Change password"
          kind="screen"
          onPress={() => router.push('/profile/change-password')}
        />

        <ModerationRow onPress={() => router.push('/moderation')} />

        {/* Moved from the placeholder home in task 2.4; refined in 5.2 (Appearance). */}
        <View style={{ gap: spacing.sm }}>
          <Text accessibilityRole="header" style={[typography.heading, { color: colors.heading }]}>
            Appearance
          </Text>
          <ThemePicker />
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
      </ScrollView>
    </SafeAreaView>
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
function ProfileRow({ testID, label, kind, onPress, danger = false, busy = false }: RowProps) {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  const mark = kind === 'screen' ? '›' : kind === 'web' ? '↗' : null;
  return (
    <Pressable
      testID={testID}
      accessibilityRole={kind === 'action' ? 'button' : 'link'}
      accessibilityLabel={label}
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
});
