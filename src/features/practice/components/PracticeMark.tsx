import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, Keyframe, useReducedMotion } from 'react-native-reanimated';

import { Icon } from '@/components/Icon';

/**
 * "I did it"'s mark (task 6.1f): head, heart and hands, what a study's Practice asks of a person
 * (think it, mean it, do it). Three symbols in a row, so it reads at any size.
 */
export const PRACTICE_SYMBOLS = [
  { key: 'head', name: { ios: 'brain.head.profile', android: 'psychology' } },
  { key: 'heart', name: { ios: 'heart.fill', android: 'favorite' } },
  { key: 'hands', name: { ios: 'hand.raised.fill', android: 'front_hand' } },
] as const;

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
/** Each symbol lights up from slightly small, one after another: head, heart, hands. */
const LIGHT_UP = new Keyframe({
  0: { opacity: 0.35, transform: [{ scale: 0.72 }] },
  60: { opacity: 1, transform: [{ scale: 1.12 }], easing: EASE_OUT },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: EASE_OUT },
}).duration(300);
export const LIGHT_UP_STAGGER_MS = 90;

/**
 * The mark. Waking (`lit` turning true after it first showed dim) plays the light-up once, on the
 * UI thread; `celebrate` plays it on mount. A mark that shows lit from the start (Home's chip)
 * stays still. With Reduce Motion the colours change and nothing moves.
 */
export function PracticeMark({
  size,
  color,
  gap = 1,
  lit = true,
  celebrate = false,
  testID,
}: {
  size: number;
  color: string;
  gap?: number;
  /** Awake (full colour) or asleep (the caller passes a muted colour). */
  lit?: boolean;
  celebrate?: boolean;
  testID?: string;
}) {
  const reduceMotion = useReducedMotion();
  const [litAtFirst] = useState(lit);
  const play = !reduceMotion && (celebrate || (lit && !litAtFirst));
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.row, { gap }]}
    >
      {PRACTICE_SYMBOLS.map((symbol, index) => (
        <Animated.View
          // A new key when it wakes, so the keyframe plays each time it lights up.
          key={`${symbol.key}-${lit ? 'lit' : 'dim'}`}
          entering={play ? LIGHT_UP.delay(index * LIGHT_UP_STAGGER_MS) : undefined}
        >
          <Icon
            name={symbol.name}
            size={size}
            tintColor={color}
            weight="semibold"
            fallback={null}
          />
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
