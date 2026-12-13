import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { brandHeroBackground, HeroStatusBar } from '@/components/BrandHero';
import { Button } from '@/components/form/Button';
import { useAuth } from '@/features/auth/components/AuthProvider';
import { MemberAvatar } from '@/features/groups/components/MemberAvatar';
import { usePracticeCount } from '@/features/practice/api/practice';
import { useMyProfile } from '@/features/profile/api/profile';
import { useStreak } from '@/features/streak/api/streak';
import { formatMemberSince } from '@/lib/dates';
import { isOfflineError } from '@/lib/errors';
import { useTheme, withAlpha } from '@/theme';

export const PROFILE_AVATAR_SIZE = 88;

/** How far the streak card reaches up over the hero. */
const STATS_OVERLAP = 44;

/** "1 day", "12 days". */
export function daysLabel(count: number): string {
  return count === 1 ? '1 day' : `${count} days`;
}

/** "1 time", "3 times": how often the person has put a study into practice (6.1f). */
export function timesLabel(count: number): string {
  return count === 1 ? '1 time' : `${count} times`;
}

/**
 * The top of Profile (SPEC §2; task 5.1): photo, name and email, then the two streak numbers, then
 * when the account started and which timezone its days follow (R1). Since the UI refresh
 * (2026-12-11) the photo, name and email sit on the brand hero, which runs up under the status
 * bar, and the streak numbers share one raised card over its lower edge.
 *
 * The email comes from the stored session, so it never waits on the network. The name comes from
 * the profile row: the sign-up name kept in the session can be out of date after a rename, so it
 * stands in only when the profile can't load, and a placeholder holds its place while it loads.
 */
export function ProfileHeader() {
  const { colors, spacing, radii, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const profile = useMyProfile();
  const loadingName = profile.data === undefined && !profile.isError;
  const metadata = session?.user.user_metadata as { display_name?: unknown } | undefined;
  const sessionName = typeof metadata?.display_name === 'string' ? metadata.display_name : '';
  const name = profile.data?.displayName ?? (profile.isError ? sessionName : '');
  const createdAt = profile.data?.createdAt ?? session?.user.created_at;

  return (
    <View style={{ gap: spacing.xl }}>
      <HeroStatusBar />
      <View
        testID="profile-header"
        style={[
          styles.identity,
          {
            gap: spacing.sm,
            paddingTop: insets.top + spacing.xl,
            paddingBottom: spacing.xl + STATS_OVERLAP,
            paddingHorizontal: spacing.xl,
            backgroundColor: colors.brandPanel,
            experimental_backgroundImage: brandHeroBackground(colors),
          },
        ]}
      >
        <View
          style={[
            styles.ring,
            {
              borderColor: colors.accent,
              padding: spacing.xxs,
              borderRadius: radii.pill,
              marginBottom: spacing.xs,
              boxShadow: `0px 12px 32px ${withAlpha(colors.scrim, 0.4)}`,
            },
          ]}
        >
          <MemberAvatar
            name={loadingName ? '' : name || '?'}
            url={profile.data?.avatarUrl ?? null}
            size={PROFILE_AVATAR_SIZE}
          />
        </View>
        {loadingName ? (
          <View
            testID="profile-name-loading"
            accessible
            accessibilityLabel="Loading your name"
            style={[styles.namePlaceholder, { height: typography.title.lineHeight }]}
          >
            <View
              style={{
                width: '45%',
                height: typography.title.fontSize,
                borderRadius: radii.sm,
                backgroundColor: withAlpha(colors.onScrim, 0.18),
              }}
            />
          </View>
        ) : (
          <Text
            testID="profile-name"
            accessibilityRole="header"
            style={[typography.title, styles.centre, { color: colors.onScrim }]}
          >
            {name || 'Profile'}
          </Text>
        )}
        {session?.user.email ? (
          <Text style={[typography.body, styles.centre, { color: withAlpha(colors.onScrim, 0.8) }]}>
            {session.user.email}
          </Text>
        ) : null}
      </View>

      <View
        style={{
          paddingHorizontal: spacing.xl,
          gap: spacing.xl,
          marginTop: -STATS_OVERLAP - spacing.xl,
        }}
      >
        <StreakStats />

        <View style={{ gap: spacing.sm }}>
          {createdAt ? (
            <Detail
              testID="profile-member-since"
              label="Member since"
              value={formatMemberSince(createdAt)}
            />
          ) : null}
          {profile.data ? (
            <Detail testID="profile-timezone" label="Timezone" value={profile.data.timezone} />
          ) : null}
        </View>

        {profile.isError ? (
          <View testID="profile-load-error" style={{ gap: spacing.sm }}>
            <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
              {isOfflineError(profile.error)
                ? 'You’re offline, so your profile details can’t load. Connect, then try again.'
                : 'Your profile details didn’t load.'}
            </Text>
            <Button
              testID="profile-retry"
              label="Try again"
              variant="secondary"
              busy={profile.isFetching}
              onPress={() => void profile.refetch()}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function StreakStats() {
  const { colors, spacing, radii, typography, scheme } = useTheme();
  const streak = useStreak();
  const practice = usePracticeCount();
  const days = (count: number | undefined) => (count === undefined ? null : daysLabel(count));
  // The "I did it" count sits with the streak numbers (6.1f, R13).
  const stats = [
    { key: 'streak-current', label: 'Current streak', value: days(streak.data?.current) },
    { key: 'streak-longest', label: 'Longest streak', value: days(streak.data?.longest) },
    {
      key: 'practice',
      label: 'Put into practice',
      value: practice.data === undefined ? null : timesLabel(practice.data),
    },
  ] as const;

  return (
    <View
      style={[
        styles.stats,
        {
          borderRadius: radii.lg,
          backgroundColor: colors.surface,
          borderColor: colors.border,
          boxShadow:
            scheme === 'dark'
              ? `0px 0px 0px ${withAlpha(colors.onScrim, 0)}`
              : `0px 10px 28px ${withAlpha(colors.scrim, 0.14)}`,
        },
      ]}
    >
      {stats.map((stat, index) => {
        const value = stat.value;
        return (
          <View
            key={stat.key}
            testID={`profile-${stat.key}`}
            accessible
            accessibilityLabel={
              value === null ? `${stat.label}, not loaded` : `${stat.label}, ${value}`
            }
            style={[
              styles.stat,
              {
                gap: spacing.xxs,
                padding: spacing.lg,
                borderLeftWidth: index > 0 ? StyleSheet.hairlineWidth : 0,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[typography.title, { color: colors.heading }]}>{value ?? '–'}</Text>
            <Text style={[typography.caption, { color: colors.textMuted }]}>{stat.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

function Detail({ testID, label, value }: { testID: string; label: string; value: string }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={[styles.detail, { gap: spacing.md }]}
    >
      <Text style={[typography.body, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[typography.body, styles.detailValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  identity: { alignItems: 'center' },
  ring: { borderWidth: 2 },
  centre: { textAlign: 'center' },
  namePlaceholder: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  stat: { flex: 1 },
  detail: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' },
  detailValue: { flexShrink: 1, textAlign: 'right' },
});
