import * as Haptics from 'expo-haptics';
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { useStreak } from '@/features/streak/api/streak';
import {
  type GrowthState,
  nextGrowth,
  streakAccessibilityLabel,
  streakGrewAnnouncement,
} from '@/features/streak/lib/streakGrowth';
import { readSeenStreak, writeSeenStreak } from '@/features/streak/lib/seenStreakStore';
import { useTheme, withAlpha } from '@/theme';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

/**
 * Home counts as focused as soon as Back is tapped, while the reader is still sliding away, so a
 * celebration started then would play under the closing reader (seen on the Pixel, 2026-11-29).
 * Wait for the back transition (about 350 ms on Android and iOS) to finish first.
 */
export const CELEBRATE_AFTER_MS = 450;

/** The leaves that burst out of the chip when the streak grows. */
const BURST_ANGLES = [-90, -30, 30, 90, 150, 210];
const BURST_FROM = 14;
const BURST_DISTANCE = 30;

/** The last streak this account was shown on this device (loaded once; null if never). */
function useStoredSeen(userId: string | null) {
  const [stored, setStored] = useState<{ loaded: boolean; value: number | null }>({
    loaded: userId === null,
    value: null,
  });
  useEffect(() => {
    if (userId === null) return;
    let live = true;
    void readSeenStreak(userId).then((value) => {
      if (live) setStored({ loaded: true, value });
    });
    return () => {
      live = false;
    };
  }, [userId]);
  return stored;
}

/**
 * The Home header's streak (task 2.6, R4), the middle part of the header's bar (6.1ai): a leaf on
 * a disc and the current streak. The disc fills orange once today's study is read; it's a pale
 * tint while today is still to do. A tap opens the streak page; a long press says what the number
 * means. While it loads a placeholder holds the number's place; if it can't load, a dash.
 *
 * When the streak has grown since this account last saw it on this device (in this session, or
 * before the app was closed), it celebrates once the screen has settled: the mark bounces, the leaf
 * wiggles, the number pops in, two soft rings spread out and a few leaves burst from the disc
 * (about 1.2 s; only a fade with Reduce Motion), with one success haptic and a screen-reader
 * announcement.
 */
export function StreakChip({
  onPress,
  onTip,
}: {
  onPress: () => void;
  onTip?: (text: string) => void;
}) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  // A different account starts from its own last-seen streak.
  return (
    <StreakChipView key={userId ?? 'signed-out'} userId={userId} onPress={onPress} onTip={onTip} />
  );
}

function StreakChipView({
  userId,
  onPress,
  onTip,
}: {
  userId: string | null;
  /** Opens the streak page (6.1ai). */
  onPress: () => void;
  /** A long press says what the streak means: the words a screen reader hears. */
  onTip?: (text: string) => void;
}) {
  const streak = useStreak();
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const stored = useStoredSeen(userId);
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();

  const growth = useRef<GrowthState | null>(null);
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  const leafScale = useSharedValue(1);
  const leafTurn = useSharedValue(0);
  const numberIn = useSharedValue(1);
  const ringA = useSharedValue(0);
  const ringB = useSharedValue(0);
  const burst = useSharedValue(0);
  const celebration = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A pending celebration is dropped only if Home goes away entirely.
  useEffect(
    () => () => {
      if (celebration.current) clearTimeout(celebration.current);
    },
    [],
  );

  const current = streak.data?.current ?? null;
  useEffect(() => {
    if (!stored.loaded) return;
    growth.current ??= { seen: stored.value };
    const before = growth.current.seen;
    const next = nextGrowth(growth.current, current, focused);
    growth.current = next.state;
    if (userId !== null && next.state.seen !== null && next.state.seen !== before) {
      void writeSeenStreak(userId, next.state.seen);
    }
    if (!next.grew || current === null) return;
    const grownTo = current;
    if (celebration.current) clearTimeout(celebration.current);
    celebration.current = setTimeout(() => {
      celebration.current = null;
      if (reduceMotion) {
        opacity.set(
          withSequence(withTiming(0.3, { duration: 0 }), withTiming(1, { duration: 300 })),
        );
      } else {
        // A bounce that settles: up, a little under, a little over, rest (~0.8 s).
        scale.set(
          withSequence(
            withTiming(1.25, { duration: 220, easing: EASE_OUT }),
            withTiming(0.95, { duration: 200, easing: EASE_IN_OUT }),
            withTiming(1.05, { duration: 180, easing: EASE_IN_OUT }),
            withTiming(1, { duration: 200, easing: EASE_IN_OUT }),
          ),
        );
        leafScale.set(
          withSequence(
            withTiming(0.4, { duration: 0 }),
            withTiming(1.4, { duration: 300, easing: EASE_OUT }),
            withTiming(1, { duration: 300, easing: EASE_IN_OUT }),
          ),
        );
        leafTurn.set(
          withSequence(
            withTiming(-18, { duration: 150, easing: EASE_OUT }),
            withTiming(14, { duration: 150, easing: EASE_IN_OUT }),
            withTiming(-8, { duration: 150, easing: EASE_IN_OUT }),
            withTiming(0, { duration: 150, easing: EASE_IN_OUT }),
          ),
        );
        numberIn.set(
          withSequence(
            withTiming(0, { duration: 0 }),
            withDelay(120, withTiming(1, { duration: 360, easing: EASE_OUT })),
          ),
        );
        ringA.set(
          withSequence(
            withTiming(0, { duration: 0 }),
            withTiming(1, { duration: 900, easing: EASE_OUT }),
          ),
        );
        ringB.set(
          withSequence(
            withTiming(0, { duration: 0 }),
            withDelay(250, withTiming(1, { duration: 900, easing: EASE_OUT })),
          ),
        );
        burst.set(
          withSequence(
            withTiming(0, { duration: 0 }),
            withDelay(80, withTiming(1, { duration: 800, easing: EASE_OUT })),
          ),
        );
      }
      // Same moment as the bounce starts.
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      AccessibilityInfo.announceForAccessibility(streakGrewAnnouncement(grownTo));
    }, CELEBRATE_AFTER_MS);
  }, [
    stored,
    userId,
    current,
    focused,
    reduceMotion,
    scale,
    opacity,
    leafScale,
    leafTurn,
    numberIn,
    ringA,
    ringB,
    burst,
  ]);

  const chipStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ scale: scale.get() }],
  }));
  const leafStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${leafTurn.get()}deg` }, { scale: leafScale.get() }],
  }));
  const numberStyle = useAnimatedStyle(() => ({
    opacity: numberIn.get(),
    transform: [{ translateY: (1 - numberIn.get()) * 8 }],
  }));

  const data = streak.data;
  const done = data !== undefined && data.todayCompleted && data.current > 0;
  const label = data
    ? streakAccessibilityLabel(data.current, data.todayCompleted)
    : streak.isPending
      ? 'Loading your streak'
      : 'Your streak';
  return (
    <Pressable
      testID="streak-chip"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens your streak"
      onPress={onPress}
      onLongPress={() => onTip?.(label)}
      style={({ pressed }) => [
        styles.segment,
        {
          minWidth: minTouchTarget,
          paddingHorizontal: spacing.md,
          backgroundColor: pressed ? withAlpha(colors.primary, 0.08) : 'transparent',
        },
      ]}
    >
      <Animated.View style={[styles.content, { gap: spacing.sm }, chipStyle]}>
        <View
          testID={done ? 'streak-disc-filled' : 'streak-disc'}
          style={[
            styles.disc,
            { backgroundColor: done ? colors.accent : withAlpha(colors.accent, 0.18) },
          ]}
        >
          <Ring progress={ringA} color={colors.accent} />
          <Ring progress={ringB} color={colors.accent} />
          <View pointerEvents="none" style={styles.burst}>
            {BURST_ANGLES.map((angle) => (
              <BurstLeaf key={angle} angle={angle} progress={burst} color={colors.accent} />
            ))}
          </View>
          <Animated.View
            testID={done ? 'streak-leaf-filled' : 'streak-leaf'}
            style={[
              styles.leaf,
              { backgroundColor: done ? colors.onAccent : colors.iconAccent },
              leafStyle,
            ]}
          />
        </View>
        {data ? (
          <Animated.Text
            maxFontSizeMultiplier={1.4}
            style={[typography.label, { color: colors.heading }, numberStyle]}
          >
            {data.current}
          </Animated.Text>
        ) : streak.isPending ? (
          <View
            testID="streak-chip-loading"
            style={[styles.placeholder, { backgroundColor: colors.border, borderRadius: radii.sm }]}
          />
        ) : (
          <Text maxFontSizeMultiplier={1.4} style={[typography.label, { color: colors.textMuted }]}>
            –
          </Text>
        )}
      </Animated.View>
    </Pressable>
  );
}

/** A ring spreading out from the disc and fading (0 = resting and invisible, 1 = done, invisible). */
function Ring({ progress, color }: { progress: SharedValue<number>; color: string }) {
  const style = useAnimatedStyle(() => {
    const t = progress.get();
    return {
      opacity: t > 0 && t < 1 ? 0.7 * (1 - t) : 0,
      transform: [{ scale: 1 + 1.2 * t }],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.ring, { borderColor: color }, style]} />
  );
}

/** One small leaf flying out from the chip's centre at `angle` degrees, shrinking as it fades. */
function BurstLeaf({
  angle,
  progress,
  color,
}: {
  angle: number;
  progress: SharedValue<number>;
  color: string;
}) {
  const radians = (angle * Math.PI) / 180;
  const style = useAnimatedStyle(() => {
    const t = progress.get();
    const distance = BURST_FROM + BURST_DISTANCE * t;
    const visible = t > 0 && t < 1;
    return {
      opacity: visible ? (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85) : 0,
      transform: [
        { translateX: Math.cos(radians) * distance * 1.4 },
        { translateY: Math.sin(radians) * distance },
        { rotate: `${angle + 45}deg` },
        { scale: 1 - 0.5 * t },
      ],
    };
  });
  return <Animated.View style={[styles.burstLeaf, { backgroundColor: color }, style]} />;
}

const DISC = 22;
const LEAF = 10;
const BURST_LEAF = 7;
const styles = StyleSheet.create({
  // One part of Home's bar (HomeActions): full height, content centred.
  segment: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  content: { flexDirection: 'row', alignItems: 'center' },
  disc: {
    width: DISC,
    height: DISC,
    borderRadius: DISC / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: { ...StyleSheet.absoluteFill, borderRadius: DISC / 2, borderWidth: 2 },
  // A leaf: a square with two opposite corners rounded, so it points up and to the right.
  leaf: {
    width: LEAF,
    height: LEAF,
    borderTopLeftRadius: LEAF,
    borderBottomRightRadius: LEAF,
  },
  burst: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  burstLeaf: {
    position: 'absolute',
    width: BURST_LEAF,
    height: BURST_LEAF,
    borderTopLeftRadius: BURST_LEAF,
    borderBottomRightRadius: BURST_LEAF,
  },
  placeholder: { width: 18, height: 12 },
});
