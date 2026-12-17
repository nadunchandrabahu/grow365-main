import { StyleSheet, Text, View } from 'react-native';

import { useTheme, withAlpha } from '@/theme';

/** The bead's size: small enough to read as a beat, not a bullet. */
export const BEAD = 6;

/**
 * The seam between two things in a list (2026-12-15, the human's request for a purely visual way
 * to tell successive posts and journal entries apart): a small orange bead, the brand's warm
 * accent, then a fine line that fades out to the right, so nothing ends in a hard edge.
 *
 * Always the bead and line, between every two things (2026-12-16: the bead-alone variant for the
 * same person again was dropped at the human's request).
 * - `label`: words after the bead (the day of the posts below it); a heading for screen readers.
 *
 * `quiet` draws the bead in the line's own colour instead of orange (group feeds, 2026-12-16, the
 * human: "change the color of the dot to the same color as the seperator"). The journal keeps the
 * orange bead, which sits on its orange margin rule. Since 6.1y a group feed passes `quiet` only
 * for posts the person has seen: a new post's dot is orange.
 *
 * `accentLine` draws the fading line in orange too (6.1ap, the human, 2026-12-18: a new post's line is
 * orange like its dot, still fading out); group feeds pass it with the orange dot. The journal's
 * line stays grey.
 *
 * `roomy` gives it more air above and below, for feeds of big posts (Lou's updates' videos and
 * cards, 2026-12-16).
 *
 * `beadX` is where the bead's centre sits from the left, so it lines up with what it belongs to
 * (an avatar's centre, the journal's margin rule). Decorative unless it has a label.
 */
export function Seam({
  accentLine = false,
  beadX,
  label = null,
  quiet = false,
  roomy = false,
  testID,
}: {
  accentLine?: boolean;
  beadX: number;
  label?: string | null;
  quiet?: boolean;
  roomy?: boolean;
  testID?: string;
}) {
  const { colors, spacing, typography } = useTheme();
  const tone = accentLine ? colors.accent : colors.border;
  const fade = `linear-gradient(90deg, ${tone} 0%, ${withAlpha(tone, 0)} 100%)`;
  return (
    <View
      testID={testID}
      accessible={label !== null}
      accessibilityRole={label !== null ? 'header' : undefined}
      accessibilityLabel={label ?? undefined}
      importantForAccessibility={label !== null ? 'yes' : 'no-hide-descendants'}
      accessibilityElementsHidden={label === null}
      style={[styles.row, { paddingVertical: roomy ? spacing.md : spacing.xs }]}
    >
      <View style={{ width: Math.max(0, beadX - BEAD / 2) }} />
      <View
        testID={testID !== undefined ? `${testID}-bead` : undefined}
        style={[styles.bead, { backgroundColor: quiet ? colors.border : colors.accent }]}
      />
      {label !== null ? (
        <Text
          numberOfLines={1}
          style={[
            typography.caption,
            styles.label,
            { color: colors.textMuted, marginLeft: spacing.sm },
          ]}
        >
          {label}
        </Text>
      ) : null}
      <View
        testID={testID !== undefined ? `${testID}-line` : undefined}
        style={[styles.line, { marginLeft: spacing.sm, experimental_backgroundImage: fade }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  bead: { width: BEAD, height: BEAD, borderRadius: BEAD / 2 },
  label: { flexShrink: 1 },
  line: { flex: 1, height: StyleSheet.hairlineWidth * 2 },
});
