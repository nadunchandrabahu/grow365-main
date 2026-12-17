import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { InfoCard, InfoRow, SectionHeading, type RowIcon } from '@/components/InfoList';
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
import {
  newDecisionCount,
  reportsRowValue,
  useBlockedPeople,
  useMyReports,
} from '@/features/safety/api/safety';
import { useMyProfile } from '@/features/profile/api/profile';
import { UnreadBadge } from '@/features/groups/components/UnreadBadge';
import { ProfileHeader } from '@/features/profile/components/ProfileHeader';
import { THEME_LABELS } from '@/features/settings/components/AppearanceScreen';
import { useStreak } from '@/features/streak/api/streak';
import { formatClockTime } from '@/lib/dates';
import { requireEnv } from '@/lib/env';
import { legalPath } from '@/features/legal/lib/pages';
import { useTheme } from '@/theme';

/**
 * Profile (SPEC §2). The header (task 5.1) shows the photo, name, email, both streaks, when the
 * account started and its timezone, with its own loading, error and offline states; pull down to
 * refresh it. Below it, titled cards of rows with icons (redesign, 2026-12-03): the account (Edit profile, Change
 * password), Safety (6.1ab: Your reports, Blocked people, and Moderation for moderators), Appearance (task 5.2), information pages (opened in the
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
  const profile = useMyProfile();
  const streak = useStreak();
  const refreshing = (profile.isRefetching || streak.isRefetching) && !profile.isLoading;
  const version = Constants.expoConfig?.version;

  return (
    <SafeAreaView
      testID="profile-screen"
      edges={['left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.xl, gap: spacing.xl }}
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
        {/* Pulling down past the top shows more of the hero, not a white gap (iOS). */}
        <View
          pointerEvents="none"
          style={[styles.overscroll, { backgroundColor: colors.brandPanel }]}
        />
        <ProfileHeader />
        <View style={{ paddingHorizontal: spacing.xl, gap: spacing.xl }}>
          <Section title="Account">
            <InfoCard>
              <ProfileRow
                testID="profile-edit"
                icon={PROFILE_ICONS.edit}
                label="Edit profile"
                kind="screen"
                onPress={() => router.push('/profile/edit')}
              />
              {/* Accounts made with Google, Apple or Facebook have no password (task 6.1). */}
              {hasPassword(session) ? (
                <ProfileRow
                  testID="profile-change-password"
                  icon={PROFILE_ICONS.password}
                  label="Change password"
                  kind="screen"
                  onPress={() => router.push('/profile/change-password')}
                />
              ) : null}
            </InfoCard>
          </Section>

          {/* 6.1ab: for everyone, what they reported and who they blocked; moderators' queue too. */}
          <Section title="Safety">
            <InfoCard>
              <ReportsRow onPress={() => router.push('/profile/reports')} />
              <BlockedRow onPress={() => router.push('/profile/blocked')} />
              <ModerationRow onPress={() => router.push('/moderation')} />
            </InfoCard>
          </Section>

          <Section title="Settings">
            <InfoCard>
              <ProfileRow
                testID="profile-appearance"
                icon={PROFILE_ICONS.appearance}
                label="Appearance"
                value={THEME_LABELS[preference]}
                kind="screen"
                onPress={() => router.push('/profile/appearance')}
              />
              <NotificationsRow onPress={() => router.push('/profile/notifications')} />
            </InfoCard>
          </Section>

          <Section title="About">
            <InfoCard>
              <ProfileRow
                testID="profile-privacy"
                icon={PROFILE_ICONS.privacy}
                label="Privacy Policy"
                kind="screen"
                onPress={() => router.push(legalPath('privacy'))}
              />
              <ProfileRow
                testID="profile-terms"
                icon={PROFILE_ICONS.terms}
                label="Terms of Use"
                kind="screen"
                onPress={() => router.push(legalPath('terms'))}
              />
              <ProfileRow
                testID="profile-faq"
                icon={PROFILE_ICONS.faq}
                label="Frequently asked questions"
                kind="screen"
                onPress={() => router.push(legalPath('faq'))}
              />
              <ProfileRow
                testID="profile-help"
                icon={PROFILE_ICONS.help}
                label="Help and contact"
                kind="screen"
                onPress={() => router.push(legalPath('support'))}
              />
            </InfoCard>
          </Section>

          <View style={{ gap: spacing.sm }}>
            <InfoCard>
              <ProfileRow
                testID="profile-sign-out"
                icon={PROFILE_ICONS.signOut}
                label="Sign out"
                kind="action"
                busy={signOut.isPending}
                onPress={() => signOut.mutate()}
              />
            </InfoCard>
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
            // Developer tools (not in production builds): which server this build talks to.
            <Section title="Developer">
              <ServerStatus client={client} appEnv={appEnv} />
            </Section>
          ) : null}

          {/* Kept apart from everything else: the one destructive action (task 1.5). */}
          <InfoCard>
            <ProfileRow
              testID="profile-delete-account"
              icon={PROFILE_ICONS.deleteAccount}
              label="Delete account"
              kind="screen"
              danger
              onPress={() => router.push('/profile/delete-account')}
            />
          </InfoCard>

          {version ? (
            <Text
              testID="profile-version"
              style={[typography.caption, styles.version, { color: colors.textMuted }]}
            >
              Grow365 version {version}
            </Text>
          ) : null}
        </View>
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
      icon={PROFILE_ICONS.notifications}
      label="Notifications"
      value={value}
      kind="screen"
      onPress={onPress}
    />
  );
}

/**
 * Your reports (6.1ab): "1 update" with a red count while a decision hasn't been seen, otherwise
 * how many are under review.
 */
function ReportsRow({ onPress }: { onPress: () => void }) {
  const reports = useMyReports();
  const fresh = newDecisionCount(reports.data);
  return (
    <ProfileRow
      testID="profile-reports"
      icon={PROFILE_ICONS.reports}
      label="Your reports"
      value={reportsRowValue(reports.data)}
      badge={fresh}
      kind="screen"
      onPress={onPress}
    />
  );
}

/** Blocked people (6.1ab), with how many. */
function BlockedRow({ onPress }: { onPress: () => void }) {
  const people = useBlockedPeople();
  const count = people.data?.length;
  return (
    <ProfileRow
      testID="profile-blocked"
      icon={PROFILE_ICONS.blocked}
      label="Blocked people"
      value={count === undefined || count === 0 ? undefined : String(count)}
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
      icon={PROFILE_ICONS.moderation}
      label="Moderation"
      value={count === undefined ? undefined : openReportsLabel(count)}
      kind="screen"
      onPress={onPress}
    />
  );
}

/** Each row's icon: an SF Symbol on iOS, a Material Symbol on Android. */
const PROFILE_ICONS = {
  edit: { ios: 'person.crop.circle', android: 'account_circle' },
  password: { ios: 'key', android: 'key' },
  moderation: { ios: 'shield', android: 'shield' },
  reports: { ios: 'flag', android: 'flag' },
  blocked: { ios: 'nosign', android: 'block' },
  appearance: { ios: 'paintpalette', android: 'palette' },
  notifications: { ios: 'bell', android: 'notifications' },
  privacy: { ios: 'hand.raised', android: 'privacy_tip' },
  terms: { ios: 'doc.text', android: 'description' },
  faq: { ios: 'text.bubble', android: 'quiz' },
  help: { ios: 'questionmark.circle', android: 'help' },
  signOut: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout' },
  deleteAccount: { ios: 'person.crop.circle.badge.xmark', android: 'person_remove' },
} as const satisfies Record<string, RowIcon>;

/** A titled group of rows (redesign, 2026-12-03): Account, Safety, Settings, About. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <SectionHeading title={title} />
      {children}
    </View>
  );
}

type RowProps = {
  testID: string;
  icon: RowIcon;
  label: string;
  /** The current setting, shown on the right and read as "Label: value". */
  value?: string;
  /** `screen` opens an app screen (chevron; the legal pages too, built in since 2026-12-17), `action` acts here. */
  kind: 'screen' | 'action';
  onPress: () => void;
  danger?: boolean;
  busy?: boolean;
  /** A red count before the chevron (6.1ab: report decisions not yet seen). */
  badge?: number;
};

/**
 * One row in a Profile card (redesign, 2026-12-03: settings-style cards with icons, as in Group
 * info). Screen readers hear "Label: value", a link for screens and pages, a button for actions.
 */
function ProfileRow({
  testID,
  icon,
  label,
  value,
  kind,
  onPress,
  danger = false,
  busy = false,
  badge = 0,
}: RowProps) {
  return (
    <InfoRow
      testID={testID}
      icon={icon}
      label={label}
      value={value}
      onPress={onPress}
      tone={danger ? 'danger' : 'default'}
      chevron={kind === 'screen'}
      busy={busy}
      trailing={badge > 0 ? <UnreadBadge total={badge} testID={`${testID}-badge`} /> : undefined}
      accessibilityRole={kind === 'action' ? 'button' : 'link'}
      accessibilityLabel={value ? `${label}: ${value}` : label}
    />
  );
}

const styles = StyleSheet.create({
  overscroll: { position: 'absolute', top: -1000, left: 0, right: 0, height: 1000 },
  fill: {
    flex: 1,
  },
  version: {
    textAlign: 'center',
  },
});
