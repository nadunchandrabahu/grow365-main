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
import { usePracticeCount } from '@/features/practice/api/practice';
import { PracticeMark } from '@/features/practice/components/PracticeMark';
import { readSeenPractice, writeSeenPractice } from '@/features/practice/lib/seenPracticeStore';
import { CELEBRATE_AFTER_MS } from '@/features/streak/components/StreakChip';
import { type GrowthState, nextGrowth } from '@/features/streak/lib/streakGrowth';
import { useTheme, withAlpha } from '@/theme';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

/** The sparks that fly out of the bolt when the count goes up: eight, all round. */
const SPARK_ANGLES = [-90, -45, 0, 45, 90, 135, 180, 225];
const SPARK_FROM = 14;
const SPARK_DISTANCE = 30;
const BURST_MS = 520;

/** "You’ve put 1 study into practice", "… 3 studies …": the chip's spoken label. */
export function practiceCountLabel(count: number): string {
  return `You’ve put ${count === 1 ? '1 study' : `${count} studies`} into practice`;
}

/** The last count this account was shown on this device (loaded once; null if never). */
function useStoredSeen(userId: string | null) {
  const [stored, setStored] = useState<{ loaded: boolean; value: number | null }>({
    loaded: userId === null,
    value: null,
  });
  useEffect(() => {
    if (userId === null) return;
    let live = true;
    void readSeenPractice(userId).then((value) => {
      if (live) setStored({ loaded: true, value });
    });
    return () => {
      live = false;
    };
  }, [userId]);
  return stored;
}

/**
 * Home's "I did it" count (R13), the first part of the header's bar (6.1ai): the journal's mark
 * for "Put into practice" (the bolt on an orange disc) and how many times the person has put a
 * study into practice. A tap opens the journal's "Did it"s (6.1al; Lou's updates before); a long press
 * says what the number counts. While the count loads, or if it can't, only the mark shows, so the
 * bar keeps its shape and still leads to the "Did it"s.
 *
 * When the count has gone up since this account last saw it on this device, it bursts once the
 * screen has settled (6.1h): the bolt strikes, the mark bounces with its number, sparks fly out
 * of the disc and fade (about 500 ms), with one success haptic and a screen-reader announcement.
 * With Reduce Motion the disc only flashes.
 */
export function PracticeChip({
  onPress,
  onTip,
}: {
  onPress: () => void;
  onTip?: (text: string) => void;
}) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  // A different account starts from its own last-seen count.
  return (
    <PracticeChipView
      key={userId ?? 'signed-out'}
      userId={userId}
      onPress={onPress}
      onTip={onTip}
    />
  );
}

function PracticeChipView({
  userId,
  onPress,
  onTip,
}: {
  userId: string | null;
  onPress: () => void;
  /** A long press says what the count means: the words a screen reader hears. */
  onTip?: (text: string) => void;
}) {
  const count = usePracticeCount();
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const stored = useStoredSeen(userId);
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();

  const growth = useRef<GrowthState | null>(null);
  const chipScale = useSharedValue(1);
  const boltScale = useSharedValue(1);
  const boltTurn = useSharedValue(0);
  const flash = useSharedValue(0);
  const sparks = useSharedValue(0);
  const burst = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (burst.current) clearTimeout(burst.current);
    },
    [],
  );

  const current = count.data ?? null;
  useEffect(() => {
    if (!stored.loaded) return;
    growth.current ??= { seen: stored.value };
    const before = growth.current.seen;
    const next = nextGrowth(growth.current, current, focused);
    growth.current = next.state;
    if (userId !== null && next.state.seen !== null && next.state.seen !== before) {
      void writeSeenPractice(userId, next.state.seen);
    }
    if (!next.grew || current === null) return;
    const grownTo = current;
    if (burst.current) clearTimeout(burst.current);
    burst.current = setTimeout(() => {
      burst.current = null;
      // A flash of light over the disc: a colour change, so it stays with Reduce Motion.
      flash.set(
        withSequence(
          withTiming(1, { duration: 120, easing: EASE_OUT }),
          withTiming(0, { duration: 380, easing: EASE_IN_OUT }),
        ),
      );
      if (!reduceMotion) {
        chipScale.set(
          withSequence(
            withTiming(1.18, { duration: 160, easing: EASE_OUT }),
            withTiming(0.97, { duration: 160, easing: EASE_IN_OUT }),
            withTiming(1, { duration: 180, easing: EASE_IN_OUT }),
          ),
        );
        boltScale.set(
          withSequence(
            withTiming(0.5, { duration: 0 }),
            withTiming(1.6, { duration: 200, easing: EASE_OUT }),
            withTiming(1, { duration: 260, easing: EASE_IN_OUT }),
          ),
        );
        boltTurn.set(
          withSequence(
            withTiming(-16, { duration: 110, easing: EASE_OUT }),
            withTiming(10, { duration: 120, easing: EASE_IN_OUT }),
            withTiming(0, { duration: 150, easing: EASE_IN_OUT }),
          ),
        );
        sparks.set(
          withSequence(
            withTiming(0, { duration: 0 }),
            withDelay(60, withTiming(1, { duration: BURST_MS, easing: EASE_OUT })),
          ),
        );
      }
      // Same moment as the strike.
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      AccessibilityInfo.announceForAccessibility(`${practiceCountLabel(grownTo)}.`);
    }, CELEBRATE_AFTER_MS);
  }, [
    stored,
    userId,
    current,
    focused,
    reduceMotion,
    chipScale,
    boltScale,
    boltTurn,
    flash,
    sparks,
  ]);

  const chipStyle = useAnimatedStyle(() => ({ transform: [{ scale: chipScale.get() }] }));
  const boltStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${boltTurn.get()}deg` }, { scale: boltScale.get() }],
  }));
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.get() * 0.5 }));

  const label = current === null ? 'Put into practice' : practiceCountLabel(current);
  return (
    <Pressable
      testID="practice-chip"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens your “Did it”s in your journal"
      onPress={onPress}
      onLongPress={() => onTip?.(`${label}.`)}
      style={({ pressed }) => [
        styles.segment,
        {
          minWidth: minTouchTarget,
          paddingLeft: spacing.sm + spacing.xxs,
          paddingRight: spacing.md,
          // The bar's round start, so the press highlight follows it.
          borderTopLeftRadius: radii.pill,
          borderBottomLeftRadius: radii.pill,
          backgroundColor: pressed ? withAlpha(colors.primary, 0.08) : 'transparent',
        },
      ]}
    >
      <Animated.View style={[styles.content, { gap: spacing.sm }, chipStyle]}>
        <View style={[styles.disc, { backgroundColor: colors.accent }]}>
          <View pointerEvents="none" style={styles.burst}>
            {SPARK_ANGLES.map((angle) => (
              <Spark key={angle} angle={angle} progress={sparks} color={colors.accent} />
            ))}
          </View>
          <Animated.View
            pointerEvents="none"
            style={[styles.flash, { backgroundColor: colors.onScrim }, flashStyle]}
          />
          <Animated.View style={boltStyle}>
            <PracticeMark testID="practice-chip-bolt" size={MARK} color={colors.onAccent} />
          </Animated.View>
        </View>
        {current !== null ? (
          <Text maxFontSizeMultiplier={1.4} style={[typography.label, { color: colors.heading }]}>
            {current}
          </Text>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

/** One spark flying out from the bolt at `angle` degrees: a short streak that thins as it fades. */
function Spark({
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
    const distance = SPARK_FROM + SPARK_DISTANCE * t;
    const visible = t > 0 && t < 1;
    return {
      opacity: visible ? (t < 0.12 ? t / 0.12 : 1 - (t - 0.12) / 0.88) : 0,
      transform: [
        { translateX: Math.cos(radians) * distance * 1.3 },
        { translateY: Math.sin(radians) * distance },
        { rotate: `${angle + 90}deg` },
        { scaleY: 1 - 0.6 * t },
      ],
    };
  });
  return <Animated.View style={[styles.spark, { backgroundColor: color }, style]} />;
}

/** The journal's "Put into practice" mark: a 22 pt orange disc with a 12 pt bolt. */
const DISC = 22;
const MARK = 12;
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
  flash: { ...StyleSheet.absoluteFill, borderRadius: DISC / 2 },
  burst: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spark: { position: 'absolute', width: 3, height: 9, borderRadius: 2 },
});
