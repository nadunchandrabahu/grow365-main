import * as Haptics from 'expo-haptics';
import { useIsFocused } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { useStreak } from '@/features/streak/api/streak';
import {
  type GrowthState,
  nextGrowth,
  streakAccessibilityLabel,
  streakGrewAnnouncement,
} from '@/features/streak/lib/streakGrowth';
import { useTheme } from '@/theme';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

/**
 * Home counts as focused as soon as Back is tapped, while the reader is still sliding away, so a
 * celebration started then would play under the closing reader (seen on the Pixel, 2026-11-29).
 * Wait for the back transition (about 350 ms on Android and iOS) to finish first.
 */
export const CELEBRATE_AFTER_MS = 450;

/**
 * The Home header's streak chip (task 2.6, R4): a leaf and the current streak. Filled orange once
 * today's study is read; outlined while today is still to do. When the streak grows, and once the
 * screen has settled, it plays one short celebration: the chip swells, the leaf unfurls and one soft
 * ring spreads from the chip (about 0.6 s; only a fade with Reduce Motion), with one success haptic
 * and a screen-reader announcement. Hidden when the streak can't load and
 * nothing is cached: it's a nicety, not the screen.
 */
export function StreakChip() {
  const streak = useStreak();
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const { colors, spacing, radii, typography } = useTheme();

  const growth = useRef<GrowthState>({ seen: null });
  const scale = useSharedValue(1);
  const leaf = useSharedValue(1);
  const opacity = useSharedValue(1);
  const ring = useSharedValue(0);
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
    const next = nextGrowth(growth.current, current, focused);
    growth.current = next.state;
    if (!next.grew || current === null) return;
    const grownTo = current;
    if (celebration.current) clearTimeout(celebration.current);
    celebration.current = setTimeout(() => {
      celebration.current = null;
      if (reduceMotion) {
        opacity.set(
          withSequence(withTiming(0.4, { duration: 0 }), withTiming(1, { duration: 200 })),
        );
      } else {
        scale.set(
          withSequence(
            withTiming(1.15, { duration: 180, easing: EASE_OUT }),
            withTiming(1, { duration: 260, easing: EASE_IN_OUT }),
          ),
        );
        leaf.set(
          withSequence(
            withTiming(0.5, { duration: 0 }),
            withTiming(1, { duration: 360, easing: EASE_OUT }),
          ),
        );
        ring.set(
          withSequence(
            withTiming(0, { duration: 0 }),
            withTiming(1, { duration: 600, easing: EASE_OUT }),
          ),
        );
      }
      // Same moment as the swell starts.
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      AccessibilityInfo.announceForAccessibility(streakGrewAnnouncement(grownTo));
    }, CELEBRATE_AFTER_MS);
  }, [current, focused, reduceMotion, scale, leaf, opacity, ring]);

  const chipStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ scale: scale.get() }],
  }));
  const leafStyle = useAnimatedStyle(() => ({
    transform: [{ scale: leaf.get() }],
  }));
  // One ring spreading out and fading (0 = resting and invisible, 1 = finished and invisible).
  const ringStyle = useAnimatedStyle(() => {
    const t = ring.get();
    return {
      opacity: t > 0 && t < 1 ? 0.6 * (1 - t) : 0,
      transform: [{ scale: 1 + 0.45 * t }],
    };
  });

  if (!streak.data) {
    if (!streak.isPending) return null;
    return (
      <View
        testID="streak-chip-loading"
        accessible
        accessibilityLabel="Loading your streak"
        style={[
          styles.chip,
          {
            backgroundColor: colors.surface,
            borderColor: colors.surface,
            borderRadius: radii.pill,
            paddingHorizontal: spacing.md,
          },
        ]}
      >
        <View
          style={[styles.placeholder, { backgroundColor: colors.border, borderRadius: radii.sm }]}
        />
      </View>
    );
  }

  const { todayCompleted } = streak.data;
  const done = todayCompleted && streak.data.current > 0;
  const foreground = done ? colors.onAccent : colors.heading;
  return (
    <View>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { borderRadius: radii.pill, borderWidth: 2, borderColor: colors.accent },
          ringStyle,
        ]}
      />
      <Animated.View
        testID="streak-chip"
        accessible
        accessibilityRole="text"
        accessibilityLabel={streakAccessibilityLabel(streak.data.current, todayCompleted)}
        style={[
          styles.chip,
          {
            gap: spacing.xs + spacing.xxs,
            paddingHorizontal: spacing.md,
            borderRadius: radii.pill,
            backgroundColor: done ? colors.accent : colors.surface,
            borderColor: done ? colors.accent : colors.outline,
          },
          chipStyle,
        ]}
      >
        <Animated.View
          testID={done ? 'streak-leaf-filled' : 'streak-leaf'}
          style={[
            styles.leaf,
            { backgroundColor: done ? colors.onAccent : colors.iconAccent },
            leafStyle,
          ]}
        />
        <Text maxFontSizeMultiplier={1.6} style={[typography.label, { color: foreground }]}>
          {streak.data.current}
        </Text>
      </Animated.View>
    </View>
  );
}

const LEAF = 12;
const styles = StyleSheet.create({
  chip: {
    minHeight: 32,
    minWidth: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  // A leaf: a square with two opposite corners rounded, so it points up and to the right.
  leaf: {
    width: LEAF,
    height: LEAF,
    borderTopLeftRadius: LEAF,
    borderBottomRightRadius: LEAF,
  },
  placeholder: { width: 28, height: 12 },
});
