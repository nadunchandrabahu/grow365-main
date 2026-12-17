import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { brandHeroBackground, HeroStatusBar } from '@/components/BrandHero';
import { Button } from '@/components/form/Button';
import { Icon } from '@/components/Icon';
import { useAuth } from '@/features/auth/components/AuthProvider';
import { MemberAvatar } from '@/features/groups/components/MemberAvatar';
import { JOURNAL_HREF, useJournalView } from '@/features/journal/lib/journalView';
import { usePracticeCount } from '@/features/practice/api/practice';
import { PracticeMark } from '@/features/practice/components/PracticeMark';
import { useMyProfile } from '@/features/profile/api/profile';
import { useStreak } from '@/features/streak/api/streak';
import { CHEVRON, RECORD_SYMBOL } from '@/features/streak/components/StreakParts';
import { LONGEST_STREAK_HREF, STREAK_HREF } from '@/features/streak/routes';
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

type StatKey = 'streak-current' | 'streak-longest' | 'practice';

/**
 * The three numbers under the name (6.1f, R13), each a way in (6.1aj, the human's request,
 * 2026-12-17): the current streak opens the streak page, the longest streak the longest-streak
 * page, and "Put into practice" the journal at its "Did it"s. Each has its mark, as on Home's
 * bar and the journal: the leaf (orange once today is read), the trophy, the bolt on its disc.
 */
function StreakStats() {
  const { colors, scheme, radii } = useTheme();
  const router = useRouter();
  const streak = useStreak();
  const practice = usePracticeCount();
  const showDidIts = useJournalView((view) => view.showDidIts);
  const days = (count: number | undefined) => (count === undefined ? null : daysLabel(count));
  const todayLit = (streak.data?.todayCompleted ?? false) && (streak.data?.current ?? 0) > 0;
  // Three columns split "Longest streak" mid-word at large text sizes: stack them as rows there.
  const stacked = useWindowDimensions().fontScale >= STACK_AT_FONT_SCALE;
  const stats: {
    key: StatKey;
    label: string;
    value: string | null;
    hint: string;
    onPress: () => void;
  }[] = [
    {
      key: 'streak-current',
      label: 'Current streak',
      value: days(streak.data?.current),
      hint: 'Opens your streak',
      onPress: () => router.push(STREAK_HREF),
    },
    {
      key: 'streak-longest',
      label: 'Longest streak',
      value: days(streak.data?.longest),
      hint: 'Opens your longest streak',
      onPress: () => router.push(LONGEST_STREAK_HREF),
    },
    {
      // The "I did it" count sits with the streak numbers (6.1f, R13).
      key: 'practice',
      label: 'Put into practice',
      value: practice.data === undefined ? null : timesLabel(practice.data),
      hint: 'Opens your “Did it”s in your journal',
      onPress: () => {
        showDidIts();
        router.navigate(JOURNAL_HREF);
      },
    },
  ];

  return (
    <View
      style={[
        styles.stats,
        stacked && styles.statsStacked,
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
      {stats.map((stat, index) => (
        <Stat
          key={stat.key}
          stat={stat.key}
          label={stat.label}
          value={stat.value}
          hint={stat.hint}
          onPress={stat.onPress}
          first={index === 0}
          lit={todayLit}
          stacked={stacked}
        />
      ))}
    </View>
  );
}

function Stat({
  stat,
  label,
  value,
  hint,
  onPress,
  first,
  lit,
  stacked,
}: {
  stat: StatKey;
  label: string;
  value: string | null;
  hint: string;
  onPress: () => void;
  first: boolean;
  lit: boolean;
  stacked: boolean;
}) {
  const { colors, spacing, typography } = useTheme();
  const valueText = (
    <Text maxFontSizeMultiplier={1.4} style={[typography.title, { color: colors.heading }]}>
      {value ?? '–'}
    </Text>
  );
  const labelText = <Text style={[typography.caption, { color: colors.textMuted }]}>{label}</Text>;
  const chevron = <Icon name={CHEVRON} size={14} tintColor={colors.icon} fallback={null} />;
  if (stacked) {
    // One row a number: the mark, the label over the number, the chevron.
    return (
      <Pressable
        testID={`profile-${stat}`}
        accessibilityRole="link"
        accessibilityLabel={value === null ? `${label}, not loaded` : `${label}, ${value}`}
        accessibilityHint={hint}
        onPress={onPress}
        style={({ pressed }) => [
          styles.statRow,
          {
            gap: spacing.md,
            padding: spacing.lg,
            borderTopWidth: first ? 0 : StyleSheet.hairlineWidth,
            borderColor: colors.border,
            backgroundColor: pressed ? withAlpha(colors.primary, 0.08) : 'transparent',
          },
        ]}
      >
        <StatMark stat={stat} lit={lit} />
        <View style={styles.statRowText}>
          {labelText}
          {valueText}
        </View>
        {chevron}
      </Pressable>
    );
  }
  return (
    <Pressable
      testID={`profile-${stat}`}
      accessibilityRole="link"
      accessibilityLabel={value === null ? `${label}, not loaded` : `${label}, ${value}`}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [
        styles.stat,
        {
          gap: spacing.xs,
          padding: spacing.lg,
          borderLeftWidth: first ? 0 : StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: pressed ? withAlpha(colors.primary, 0.08) : 'transparent',
        },
      ]}
    >
      <View style={[styles.statTop, { marginBottom: spacing.xxs }]}>
        <StatMark stat={stat} lit={lit} />
        {chevron}
      </View>
      {valueText}
      {labelText}
    </Pressable>
  );
}

/** Each number's mark, on a 28 pt disc: the leaf, the trophy, the bolt. */
function StatMark({ stat, lit }: { stat: StatKey; lit: boolean }) {
  const { colors } = useTheme();
  const pale = withAlpha(colors.accent, 0.18);
  if (stat === 'practice') {
    return (
      <View style={[styles.statDisc, { backgroundColor: colors.accent }]}>
        <PracticeMark testID="profile-practice-bolt" size={14} color={colors.onAccent} />
      </View>
    );
  }
  if (stat === 'streak-longest') {
    return (
      <View style={[styles.statDisc, { backgroundColor: pale }]}>
        <Icon name={RECORD_SYMBOL} size={15} tintColor={colors.iconAccent} fallback={null} />
      </View>
    );
  }
  return (
    <View
      testID={lit ? 'profile-streak-leaf-lit' : 'profile-streak-leaf'}
      style={[styles.statDisc, { backgroundColor: lit ? colors.accent : pale }]}
    >
      <View
        style={[styles.statLeaf, { backgroundColor: lit ? colors.onAccent : colors.iconAccent }]}
      />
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

const STAT_DISC = 28;
/** From this text size (Android "Font size" large and up, iOS accessibility sizes) the numbers stack. */
const STACK_AT_FONT_SCALE = 1.3;
const STAT_LEAF = 12;
const styles = StyleSheet.create({
  identity: { alignItems: 'center' },
  ring: { borderWidth: 2 },
  centre: { textAlign: 'center' },
  namePlaceholder: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  statsStacked: { flexDirection: 'column' },
  stat: { flex: 1 },
  statRow: { flexDirection: 'row', alignItems: 'center' },
  statRowText: { flex: 1 },
  statTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statDisc: {
    width: STAT_DISC,
    height: STAT_DISC,
    borderRadius: STAT_DISC / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The app's leaf: two opposite corners rounded.
  statLeaf: {
    width: STAT_LEAF,
    height: STAT_LEAF,
    borderTopLeftRadius: STAT_LEAF,
    borderBottomRightRadius: STAT_LEAF,
  },
  detail: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' },
  detailValue: { flexShrink: 1, textAlign: 'right' },
});
