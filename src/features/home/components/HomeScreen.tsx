import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { useAuth } from '@/features/auth/components/AuthProvider';
import { useHomeSpecials } from '@/features/home/api/homeSpecials';
import { useHomePages } from '@/features/home/api/homeStudies';
import { StudyCarousel } from '@/features/home/components/StudyCarousel';
import { ReminderOffer } from '@/features/notifications/components/ReminderOffer';
import { useMyProfile } from '@/features/profile/api/profile';
import { PROFILE_HREF } from '@/features/profile/routes';
import { useStreak } from '@/features/streak/api/streak';
import { PracticeChip } from '@/features/practice/components/PracticeChip';
import { StreakChip } from '@/features/streak/components/StreakChip';
import { deviceTimeZone, greetingFor, now } from '@/lib/dates';
import { isOfflineError } from '@/lib/errors';
import { useTheme, withAlpha } from '@/theme';

// Skeleton → content: one 200 ms fade, so the swap isn't a jump (instant with Reduce Motion).
const CONTENT_ENTERING = FadeIn.duration(200).reduceMotion(ReduceMotion.System);
/** How long a chip's tip stays after a tap (the human's request, 2026-12-15). */
export const CHIP_TIP_MS = 3000;

/**
 * Home (task 2.4, SPEC §2): a greeting, then Yesterday / Today / Tomorrow. Handles loading,
 * a missing study, errors, and offline (keeping studies already loaded). Pull down to refresh.
 * The header's streak chip (task 2.6) refreshes with the page.
 */
export function HomeScreen() {
  const { colors, spacing } = useTheme();
  const home = useHomePages();
  // The special cards (6.1g) load beside the days; Home never waits for them.
  const specials = useHomeSpecials();
  const streak = useStreak();
  const [refreshing, setRefreshing] = useState(false);
  // A tap on the "Did it" count or the streak says what it means, under the pair, for a moment;
  // one at a time (the human's request, 2026-12-15). `n` restarts it on another tap. It's a layer
  // over the screen, not inside the header: drawn outside its parent, Android reports it to screen
  // readers and tests as an empty box (seen on the emulator).
  const [tip, setTip] = useState<{ text: string; n: number } | null>(null);
  const [headerBottom, setHeaderBottom] = useState(0);
  useEffect(() => {
    if (tip === null) return;
    const timer = setTimeout(() => setTip(null), CHIP_TIP_MS);
    return () => clearTimeout(timer);
  }, [tip]);
  const showTip = (text: string) => setTip((last) => ({ text, n: (last?.n ?? 0) + 1 }));
  const offline = home.isError && isOfflineError(home.error);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([home.refetch(), specials.refetch(), streak.refetch()]);
    setRefreshing(false);
  };

  return (
    <SafeAreaView
      testID="home-screen"
      edges={['top', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <View style={styles.fill}>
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
          <HomeHeader
            onTip={showTip}
            onLayout={(e) => setHeaderBottom(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}
          />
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
                <StudyCarousel pages={home.data} specials={specials.data} />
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
        {tip ? (
          // Just under the chips: into the header's bottom padding (spacing.lg).
          <ChipTip
            key={tip.n}
            text={tip.text}
            top={headerBottom - spacing.lg + spacing.sm}
            right={spacing.xl}
          />
        ) : null}
      </View>
    </SafeAreaView>
  );
}

function HomeHeader({
  onTip,
  onLayout,
}: {
  onTip: (text: string) => void;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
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
  // The greeting sits small above the name, and the name keeps to one line: a long name shrinks a
  // little, then ends in "…", instead of breaking mid-name. Read out as one line.
  return (
    <View
      testID="home-header"
      onLayout={onLayout}
      style={[
        styles.header,
        {
          paddingHorizontal: spacing.xl,
          paddingTop: spacing.lg,
          paddingBottom: spacing.lg,
          gap: spacing.md,
        },
      ]}
    >
      <View
        style={styles.fill}
        accessible
        accessibilityRole="header"
        accessibilityLabel={
          name ? `${greeting}, ${name}` : loadingName ? `${greeting}, loading your name` : greeting
        }
      >
        {name || loadingName ? (
          <>
            <Text
              style={[typography.body, { color: colors.textMuted }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.6}
            >
              {greeting}
            </Text>
            {loadingName ? (
              <NamePlaceholder />
            ) : (
              <Text
                testID="home-name"
                style={[typography.title, { color: colors.heading }]}
                numberOfLines={1}
                ellipsizeMode="tail"
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                maxFontSizeMultiplier={1.6}
              >
                {name}
              </Text>
            )}
          </>
        ) : (
          <Text
            style={[typography.title, { color: colors.heading }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            maxFontSizeMultiplier={1.6}
          >
            {greeting}
          </Text>
        )}
      </View>
      {/* The "I did it" count (6.1f), then the streak: a pair, closer together than the rest. */}
      <View style={[styles.chips, { gap: spacing.xs }]}>
        <PracticeChip onTip={onTip} />
        <StreakChip onTip={onTip} />
      </View>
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

/** The card row's shape while the studies load: the centre card and the edges of its neighbours. */
function HomeSkeleton() {
  const { colors, spacing, radii } = useTheme();
  const card = { backgroundColor: colors.surface, borderRadius: radii.xl };
  return (
    <View
      accessible
      accessibilityLabel="Loading today’s study"
      style={[
        styles.fill,
        styles.skeletonRow,
        { gap: spacing.md, paddingBottom: spacing.xxxl + spacing.lg },
      ]}
    >
      <View style={[card, styles.skeletonSide, { marginVertical: spacing.lg }]} />
      <View style={[card, styles.skeletonCentre]} />
      <View style={[card, styles.skeletonSide, { marginVertical: spacing.lg }]} />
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

/** Under the header's chips, right-aligned: what the tapped chip means. */
function ChipTip({ text, top, right }: { text: string; top: number; right: number }) {
  const { colors, spacing, radii, typography } = useTheme();
  return (
    <Animated.View
      testID="home-chip-tip"
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)}
      exiting={FadeOut.duration(150)}
      style={[
        styles.tip,
        {
          top,
          right,
          borderRadius: radii.lg,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          backgroundColor: withAlpha(colors.scrim, 0.92),
        },
      ]}
    >
      <Text style={[typography.caption, { color: colors.onScrim }]} maxFontSizeMultiplier={1.4}>
        {text}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  chips: { flexDirection: 'row', alignItems: 'center' },
  grow: { flexGrow: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  centeredText: { textAlign: 'center' },
  header: { flexDirection: 'row', alignItems: 'center' },
  tip: { position: 'absolute', maxWidth: 260 },
  skeletonRow: { flexDirection: 'row', justifyContent: 'center' },
  skeletonCentre: { width: '72%' },
  skeletonSide: { width: '10%' },
  photo: {
    width: '100%',
    height: '100%',
  },
  avatar: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, overflow: 'hidden' },
});
