import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cubicBezier,
  Easing,
  FadeInDown,
  FadeOut,
  ReduceMotion,
  useReducedMotion,
} from 'react-native-reanimated';

import { Icon } from '@/components/Icon';
import { PILL_HEIGHT } from '@/components/PillButton';
import { doneTodayFor, usePracticeStatus } from '@/features/practice/api/practice';
import { PracticeMark } from '@/features/practice/components/PracticeMark';
import { usePracticeRead } from '@/features/practice/hooks/usePracticeReads';
import { useTheme, withAlpha } from '@/theme';

/** The same strong ease-out, for CSS transitions and for layout animations. */
const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);
const EASE_OUT_CURVE = Easing.bezier(0.23, 1, 0.32, 1);
/** How long the bubble stays after a tap on a sleeping or greyed-out button. */
export const CARD_HINT_MS = 3000;

type State = 'asleep' | 'awake' | 'done' | 'used';

/** What a tap on a greyed-out button says (the human's request, 2026-12-15). */
export const PRACTICED_TODAY = 'You’ve already practiced today. Come back tomorrow.';

/** The tick on "Done today" (6.1k). */
const TICK = { ios: 'checkmark', android: 'check' } as const;

/**
 * "I did it" on a Home card (6.1h, R13), left of Read more: the same sheet as the reader's, so a
 * person can say how they put a study into practice, and share it with their groups, from Home.
 * Asleep (outlined, muted, a padlock for its mark: 6.1n) until the study's Practice section has had
 * its 20 seconds on this phone, with a thin fill showing time already spent; a tap then says how to
 * unlock it. Awake, the brand orange; the padlock bursts into the bolt, once Home is in sight. Once today's is done (one a day, the server's rule), the card of the study it was
 * for says "Done today" with a tick, and every other card keeps "I did it", greyed out (6.1k, the
 * human's choice); none can be used, and a tap on a greyed-out one says today's is done.
 */
export function CardDidItButton({
  testKey,
  studyId,
  forDate,
  name,
}: {
  /** The card's testID suffix (-1, 0, 1 or special-<n>). */
  testKey: string;
  studyId: string;
  /** The day the study is for this time: a study that comes round again starts locked (R1a). */
  forDate: string;
  /** What the card is, in a sentence: "today’s study", "the Christmas special". */
  name: string;
}) {
  const router = useRouter();
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  const status = usePracticeStatus();
  const { read, progress } = usePracticeRead(studyId, forDate);
  const [hint, setHint] = useState(0);
  useEffect(() => {
    if (hint === 0) return;
    const timer = setTimeout(() => setHint(0), CARD_HINT_MS);
    return () => clearTimeout(timer);
  }, [hint]);

  const state: State = doneTodayFor(status.data, studyId) ?? (read ? 'awake' : 'asleep');
  const awake = state === 'awake';
  const done = state === 'done';
  const used = state === 'used';
  // Waking or finishing makes the explanation moot ("adjust state when a prop changes").
  if ((awake || done) && hint !== 0) setHint(0);
  const finished = done || used;
  const ink = awake ? colors.onAccent : done ? colors.link : colors.textMuted;
  const slop = Math.ceil((minTouchTarget - PILL_HEIGHT) / 2);

  return (
    <View>
      {hint !== 0 ? (
        <Animated.View
          key={hint}
          testID={`home-did-it-hint-${testKey}`}
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          entering={FadeInDown.duration(220)
            .easing(EASE_OUT_CURVE)
            .reduceMotion(ReduceMotion.System)}
          exiting={FadeOut.duration(180)}
          style={[
            styles.hint,
            {
              marginBottom: spacing.sm,
              gap: spacing.sm,
              borderRadius: radii.lg,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm,
              backgroundColor: withAlpha(colors.scrim, 0.92),
            },
          ]}
        >
          <Text style={[typography.caption, { color: colors.onScrim }]} maxFontSizeMultiplier={1.4}>
            {used ? PRACTICED_TODAY : 'Open the study and stay with Practice for 20 seconds first'}
          </Text>
        </Animated.View>
      ) : null}
      <Pressable
        testID={`home-did-it-${testKey}`}
        accessibilityRole="button"
        accessibilityLabel={`${done ? 'Done today' : 'Did it'}: ${name}`}
        accessibilityHint={
          done
            ? 'You did it for this study today. You can share your next one tomorrow.'
            : used
              ? 'You’ve said you did it today for another study. You can share your next one tomorrow.'
              : awake
                ? 'Tell your groups how you put this study into practice'
                : 'Unlocks after 20 seconds in this study’s Practice section'
        }
        // Greyed out stays pressable, so a tap can say why (2026-12-15); its hint says it to a
        // screen reader, as asleep.
        accessibilityState={done ? { disabled: true } : undefined}
        disabled={done}
        onPress={() =>
          awake
            ? router.push({ pathname: '/study/did-it/[id]', params: { id: studyId } })
            : setHint((n) => n + 1)
        }
        hitSlop={{ top: slop, bottom: slop, left: spacing.xs, right: spacing.xs }}
        pressRetentionOffset={{ top: 16, bottom: 16, left: 16, right: 16 }}
      >
        {({ pressed }) => (
          <Animated.View
            style={[
              styles.pill,
              {
                height: PILL_HEIGHT,
                gap: spacing.xs,
                borderRadius: radii.pill,
                paddingLeft: spacing.sm + spacing.xxs,
                paddingRight: spacing.md,
                backgroundColor: awake ? colors.accent : 'transparent',
                borderColor: awake ? colors.accent : done ? colors.link : colors.outline,
                // Greyed out: today's went to another study.
                opacity: used ? 0.45 : 1,
                transform: [{ scale: pressed && !reduceMotion ? 0.95 : 1 }],
                transitionProperty: ['transform', 'backgroundColor', 'borderColor'],
                transitionDuration: 200,
                transitionTimingFunction: EASE_OUT,
              },
            ]}
          >
            {!awake && !finished && progress > 0 ? (
              // Time already spent in Practice: out of the flow and childless.
              <View
                testID={`home-did-it-progress-${testKey}`}
                pointerEvents="none"
                style={[
                  styles.progress,
                  {
                    width: `${Math.round(progress * 100)}%`,
                    backgroundColor: withAlpha(colors.accent, 0.22),
                  },
                ]}
              />
            ) : null}
            <View testID={`home-did-it-${state}-${testKey}`}>
              {done ? (
                <Icon
                  testID={`home-did-it-tick-${testKey}`}
                  name={TICK}
                  size={14}
                  tintColor={colors.link}
                  fallback={null}
                />
              ) : (
                <PracticeMark
                  size={14}
                  color={awake ? colors.onAccent : colors.textMuted}
                  lit={awake}
                  locked={state === 'asleep'}
                  active={focused}
                />
              )}
            </View>
            <Text
              style={[typography.label, { color: ink }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.4}
            >
              {done ? 'Done today' : 'Did it'}
            </Text>
          </Animated.View>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    borderWidth: 1,
  },
  progress: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  hint: { position: 'absolute', left: 0, bottom: '100%', width: 240 },
});
