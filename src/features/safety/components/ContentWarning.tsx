import { StyleSheet, Text } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { Icon } from '@/components/Icon';
import {
  contentProblemMessage,
  type ContentProblem,
} from '@/features/safety/api/contentCheck';
import { useTheme } from '@/theme';

const APPEAR = FadeIn.duration(180).reduceMotion(ReduceMotion.System);
const LEAVE = FadeOut.duration(140).reduceMotion(ReduceMotion.System);

type Props = {
  testID: string;
  problem: ContentProblem | null;
};

/**
 * 6.1ac: the note under a text box when a draft has a word or link that isn't allowed. It says
 * what to change (the word masked, never spelled out) and is announced when it appears; the
 * screen keeps its Post or Save button off while it shows.
 */
export function ContentWarning({ testID, problem }: Props) {
  const { colors, spacing, radii, typography } = useTheme();
  if (!problem) return null;
  const message = contentProblemMessage(problem);
  return (
    <Animated.View
      testID={testID}
      entering={APPEAR}
      exiting={LEAVE}
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      accessibilityLabel={message}
      style={[
        styles.row,
        {
          gap: spacing.sm,
          paddingVertical: spacing.sm,
          paddingHorizontal: spacing.md,
          borderRadius: radii.md,
          borderColor: colors.textDanger,
          backgroundColor: colors.surface,
        },
      ]}
    >
      <Icon
        name={{ ios: 'exclamationmark.triangle', android: 'warning' }}
        size={18}
        tintColor={colors.textDanger}
        fallback={null}
      />
      <Text testID={`${testID}-text`} style={[typography.caption, styles.text, { color: colors.text }]}>
        {message}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', borderWidth: 1 },
  text: { flex: 1 },
});
