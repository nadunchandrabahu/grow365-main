import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  Keyframe,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { Icon } from '@/components/Icon';

/**
 * "I did it"'s mark (6.1h; it replaced 6.1f's head, heart and hands): a thunder bolt, the spark of
 * a study put into practice. One filled symbol, so it reads at any size.
 */
export const PRACTICE_SYMBOL = { ios: 'bolt.fill', android: 'bolt' } as const;

/** While "I did it" is locked (6.1n): a padlock, as on locked groups. */
const LOCK_SYMBOL = { ios: 'lock.fill', android: 'lock' } as const;

/**
 * Android's Material Symbols font only has the outlined bolt, so there the filled one is drawn
 * from an SVG (Material Symbols' bolt, filled; Apache 2.0) in the caller's colour.
 */
const FILLED_BOLT = require('../../../../assets/images/icons/bolt-fill.svg') as number;

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

/** The bolt strikes: from slightly small and faint, past full size, then settles. */
const STRIKE = new Keyframe({
  0: { opacity: 0.35, transform: [{ scale: 0.7 }, { rotate: '-12deg' }] },
  55: { opacity: 1, transform: [{ scale: 1.2 }, { rotate: '6deg' }], easing: EASE_OUT },
  100: { opacity: 1, transform: [{ scale: 1 }, { rotate: '0deg' }], easing: EASE_OUT },
}).duration(320);

/** Unlocking (6.1n): the padlock swells a little, then bursts away. */
const LOCK_BURST = new Keyframe({
  0: { opacity: 1, transform: [{ scale: 1 }] },
  40: { opacity: 1, transform: [{ scale: 1.25 }], easing: EASE_OUT },
  100: { opacity: 0, transform: [{ scale: 0.5 }], easing: EASE_IN_OUT },
}).duration(220);

/** … and the bolt strikes in as it goes. */
const STRIKE_AFTER_BURST = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.6 }, { rotate: '-12deg' }] },
  55: { opacity: 1, transform: [{ scale: 1.2 }, { rotate: '6deg' }], easing: EASE_OUT },
  100: { opacity: 1, transform: [{ scale: 1 }, { rotate: '0deg' }], easing: EASE_OUT },
})
  .duration(320)
  .delay(120);

/** Six short sparks, all round, in the mark's own colour: a power-up, kept small. */
const SPARK_ANGLES = [-90, -30, 30, 90, 150, 210];
const SPARK_MS = 420;

/**
 * The mark. Waking (`lit` turning true after it first showed dim) strikes once, on the UI thread;
 * `celebrate` strikes on mount. A mark that shows lit from the start stays still.
 *
 * `locked` (6.1n, the human's request, 2026-12-15) shows a padlock while "I did it" waits for its
 * 20 seconds in Practice. When it unlocks, the padlock bursts into the bolt once, with a few
 * sparks. If that happens while the mark's screen is out of sight (`active` false: Home behind the
 * reader), the padlock stays until the screen is back, so the person sees it. With Reduce Motion
 * the padlock and the bolt just cross-fade.
 */
export function PracticeMark({
  size,
  color,
  lit = true,
  locked = false,
  active = true,
  celebrate = false,
  testID,
}: {
  size: number;
  color: string;
  /** Awake (full colour) or asleep (the caller passes a muted colour). */
  lit?: boolean;
  /** Waiting to be unlocked: a padlock instead of the bolt. */
  locked?: boolean;
  /** The mark's screen is in sight (default true): an unlock waits for it. */
  active?: boolean;
  celebrate?: boolean;
  testID?: string;
}) {
  const reduceMotion = useReducedMotion();
  const [litAtFirst] = useState(lit);
  // Unlocks seen here: `pending` holds the padlock until the screen is in sight, `burst` counts
  // the unlocks played (a new key replays the strike and the sparks).
  const [seenLocked, setSeenLocked] = useState(locked);
  const [pending, setPending] = useState(false);
  const [burst, setBurst] = useState(0);
  if (seenLocked !== locked) {
    setSeenLocked(locked);
    setPending(!locked && lit);
  }
  if (pending && active) {
    setPending(false);
    setBurst((n) => n + 1);
  }

  const showLock = locked || pending;
  const bursting = burst > 0 && !reduceMotion;
  const strike = !reduceMotion && (celebrate || (lit && !litAtFirst));
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
    >
      {showLock ? (
        <Animated.View
          key="lock"
          testID="practice-mark-lock"
          exiting={reduceMotion ? FadeOut.duration(150) : LOCK_BURST}
          style={styles.layer}
        >
          <Icon name={LOCK_SYMBOL} size={size} tintColor={color} fallback={null} />
        </Animated.View>
      ) : (
        <Animated.View
          // A new key when it wakes or unlocks, so the keyframe plays each time.
          key={`${lit ? 'lit' : 'dim'}-${burst}`}
          testID="practice-mark-bolt"
          entering={
            burst > 0
              ? reduceMotion
                ? FadeIn.duration(150)
                : STRIKE_AFTER_BURST
              : strike
                ? STRIKE
                : undefined
          }
          style={styles.layer}
        >
          {Platform.OS === 'android' ? (
            <Image
              testID="practice-mark-filled"
              source={FILLED_BOLT}
              tintColor={color}
              style={{ width: size, height: size }}
              contentFit="contain"
              accessible={false}
            />
          ) : (
            <Icon
              name={PRACTICE_SYMBOL}
              size={size}
              tintColor={color}
              weight="semibold"
              fallback={null}
            />
          )}
        </Animated.View>
      )}
      {bursting && !showLock ? <Sparks key={burst} size={size} color={color} /> : null}
    </View>
  );
}

/** The sparks of one unlock: they fly out from the mark and fade, once, on the UI thread. */
function Sparks({ size, color }: { size: number; color: string }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(withDelay(60, withTiming(1, { duration: SPARK_MS, easing: EASE_OUT })));
  }, [progress]);
  return (
    <View testID="practice-mark-sparks" pointerEvents="none" style={styles.sparks}>
      {SPARK_ANGLES.map((angle) => (
        <Spark key={angle} angle={angle} size={size} progress={progress} color={color} />
      ))}
    </View>
  );
}

/** One spark at `angle` degrees: a short streak that moves out, thins and fades. */
function Spark({
  angle,
  size,
  progress,
  color,
}: {
  angle: number;
  size: number;
  progress: SharedValue<number>;
  color: string;
}) {
  const radians = (angle * Math.PI) / 180;
  const from = size * 0.55;
  const travel = size * 0.6;
  const style = useAnimatedStyle(() => {
    const t = progress.get();
    const distance = from + travel * t;
    const visible = t > 0 && t < 1;
    return {
      opacity: visible ? (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85) : 0,
      transform: [
        { translateX: Math.cos(radians) * distance },
        { translateY: Math.sin(radians) * distance },
        { rotate: `${angle + 90}deg` },
        { scaleY: 1 - 0.6 * t },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        styles.spark,
        { height: Math.max(4, Math.round(size * 0.35)), backgroundColor: color },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  sparks: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  spark: { position: 'absolute', width: 2, borderRadius: 1 },
});
