import { StyleSheet, Text, View } from 'react-native';

import { usePracticeCount } from '@/features/practice/api/practice';
import { PracticeMark } from '@/features/practice/components/PracticeMark';
import { useTheme } from '@/theme';

/** "You’ve put 1 study into practice", "… 3 studies …": the chip's spoken label. */
export function practiceCountLabel(count: number): string {
  return `You’ve put ${count === 1 ? '1 study' : `${count} studies`} into practice`;
}

/**
 * Home's "I did it" count (6.1f, R13), left of the streak: the head, heart and hands mark and how
 * many times the person has put a study into practice. The same pill as the streak, outlined,
 * so the two read as a pair and the streak stays the one that fills with orange. Shown from the
 * first share; hidden while loading, on an error and at 0, since it's a nicety, not the screen.
 */
export function PracticeChip() {
  const count = usePracticeCount();
  const { colors, spacing, radii, typography } = useTheme();
  if (count.data === undefined || count.data < 1) return null;
  return (
    <View
      testID="practice-chip"
      accessible
      accessibilityRole="text"
      accessibilityLabel={practiceCountLabel(count.data)}
      style={[
        styles.chip,
        {
          gap: spacing.xs,
          paddingHorizontal: spacing.md,
          borderRadius: radii.pill,
          backgroundColor: colors.surface,
          borderColor: colors.outline,
        },
      ]}
    >
      <PracticeMark size={12} gap={0} color={colors.iconAccent} />
      <Text maxFontSizeMultiplier={1.6} style={[typography.label, { color: colors.heading }]}>
        {count.data}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // As the streak chip.
  chip: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});
