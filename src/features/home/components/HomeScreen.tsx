import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { useAuth } from '@/features/auth/components/AuthProvider';
import { useHomePages } from '@/features/home/api/homeStudies';
import { ReminderOffer } from '@/features/notifications/components/ReminderOffer';
import { useMyProfile } from '@/features/profile/api/profile';
import { StudyPager } from '@/features/home/components/StudyPager';
import { PROFILE_HREF } from '@/features/profile/routes';
import { useStreak } from '@/features/streak/api/streak';
import { StreakChip } from '@/features/streak/components/StreakChip';
import { deviceTimeZone, greetingFor, now } from '@/lib/dates';
import { isOfflineError } from '@/lib/errors';
import { useTheme } from '@/theme';

// Skeleton → content: one 200 ms fade, so the swap isn't a jump (instant with Reduce Motion).
const CONTENT_ENTERING = FadeIn.duration(200).reduceMotion(ReduceMotion.System);

/**
 * Home (task 2.4, SPEC §2): a greeting, then Yesterday / Today / Tomorrow. Handles loading,
 * a missing study, errors, and offline (keeping studies already loaded). Pull down to refresh.
 * The header's streak chip (task 2.6) refreshes with the page.
 */
export function HomeScreen() {
  const { colors, spacing } = useTheme();
  const home = useHomePages();
  const streak = useStreak();
  const [refreshing, setRefreshing] = useState(false);
  const offline = home.isError && isOfflineError(home.error);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([home.refetch(), streak.refetch()]);
    setRefreshing(false);
  };

  return (
    <SafeAreaView
      testID="home-screen"
      edges={['top', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <ScrollView
        testID="home-scroll"
        contentContainerStyle={styles.grow}
        refreshControl={
          <RefreshControl
            testID="home-refresh"
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        }
      >
        <HomeHeader />
        {/* Once, after the first finished study (task 5.3, R9). */}
        <ReminderOffer />
        {home.data ? (
          <>
            {home.isError ? (
              <Notice
                text={
                  offline
                    ? 'You’re offline. Showing the studies loaded earlier.'
                    : 'We couldn’t refresh. Showing the studies loaded earlier.'
                }
              />
            ) : null}
            <Animated.View entering={CONTENT_ENTERING} style={styles.fill}>
              <StudyPager pages={home.data} />
            </Animated.View>
          </>
        ) : home.isPending ? (
          <HomeSkeleton />
        ) : (
          <View style={[styles.fill, styles.centered, { padding: spacing.xl, gap: spacing.lg }]}>
            <Message
              text={
                offline
                  ? 'You’re offline. Connect to the internet to see today’s study.'
                  : 'We couldn’t load today’s study.'
              }
            />
            <Button
              testID="home-retry"
              variant="secondary"
              label="Try again"
              onPress={() => void home.refetch()}
            />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function HomeHeader() {
  const { colors, spacing, typography, minTouchTarget } = useTheme();
  const { session } = useAuth();
  const router = useRouter();
  // The saved profile name (task 5.1), so a rename shows here. The sign-up name kept in the session
  // can be out of date after a rename, so it's only for when the profile can't load; while it
  // loads, a placeholder holds the name's place (seen on the Pixel, 2026-12-01).
  const profile = useMyProfile();
  const loadingName = profile.data === undefined && !profile.isError;
  const metadata = session?.user.user_metadata as { display_name?: unknown } | undefined;
  const signUpName = typeof metadata?.display_name === 'string' ? metadata.display_name : '';
  const name = (profile.data?.displayName ?? (profile.isError ? signUpName : '')).trim();
  const greeting = greetingFor(now(), deviceTimeZone());

  return (
    <View
      style={[
        styles.header,
        { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, gap: spacing.md },
      ]}
    >
      <View style={styles.fill}>
        <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
          {name ? `${greeting}, ${name}` : loadingName ? `${greeting},` : greeting}
        </Text>
        {loadingName ? <NamePlaceholder /> : null}
      </View>
      <StreakChip />
      <Pressable
        testID="home-profile-link"
        accessibilityRole="link"
        accessibilityLabel="Profile"
        onPress={() => router.push(PROFILE_HREF)}
        style={({ pressed }) => [
          styles.avatar,
          {
            width: minTouchTarget,
            height: minTouchTarget,
            borderRadius: minTouchTarget / 2,
            borderColor: colors.outline,
            backgroundColor: colors.surface,
            opacity: pressed ? 0.7 : 1,
          },
        ]}
      >
        {/* The person's photo once they've chosen one (task 5.1); their initial until then. */}
        {profile.data?.avatarUrl ? (
          <Image
            testID="home-profile-photo"
            source={{ uri: profile.data.avatarUrl }}
            style={styles.photo}
            contentFit="cover"
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
        ) : loadingName ? null : (
          <Text style={[typography.label, { color: colors.heading }]}>
            {(name[0] ?? 'G').toUpperCase()}
          </Text>
        )}
      </Pressable>
    </View>
  );
}

/** Holds the second line of the greeting while the saved name loads, so nothing jumps after. */
function NamePlaceholder() {
  const { colors, radii, typography } = useTheme();
  return (
    <View
      testID="home-name-loading"
      accessible
      accessibilityLabel="Loading your name"
      style={{ height: typography.title.lineHeight, justifyContent: 'center' }}
    >
      <View
        style={{
          width: '55%',
          height: typography.title.fontSize,
          borderRadius: radii.sm,
          backgroundColor: colors.surface,
        }}
      />
    </View>
  );
}

function HomeSkeleton() {
  const { colors, spacing, radii } = useTheme();
  const block = { backgroundColor: colors.surface, borderRadius: radii.sm };
  return (
    <View
      accessible
      accessibilityLabel="Loading today’s study"
      style={[styles.fill, { padding: spacing.xl, paddingTop: spacing.md, gap: spacing.sm }]}
    >
      <View style={[block, { width: 64, height: 16 }]} />
      <View style={[block, { width: 180, height: 18 }]} />
      <View style={[block, { width: '80%', height: 30, marginTop: spacing.sm }]} />
      <View style={[block, styles.fill, { borderRadius: radii.lg, marginTop: spacing.md }]} />
    </View>
  );
}

function Notice({ text }: { text: string }) {
  const { colors, spacing, radii, typography } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{
        marginHorizontal: spacing.xl,
        marginTop: spacing.md,
        padding: spacing.md,
        borderRadius: radii.md,
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderWidth: StyleSheet.hairlineWidth,
      }}
    >
      <Text style={[typography.caption, { color: colors.text }]}>{text}</Text>
    </View>
  );
}

function Message({ text }: { text: string }) {
  const { colors, typography } = useTheme();
  return (
    <Text
      accessibilityRole="alert"
      style={[typography.body, styles.centeredText, { color: colors.text }]}
    >
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  centeredText: { textAlign: 'center' },
  header: { flexDirection: 'row', alignItems: 'center' },
  photo: {
    width: '100%',
    height: '100%',
  },
  avatar: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, overflow: 'hidden' },
});
