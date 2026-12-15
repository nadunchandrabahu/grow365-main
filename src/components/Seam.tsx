import { StyleSheet, Text, View } from 'react-native';

import { useTheme, withAlpha } from '@/theme';

/** The bead's size: small enough to read as a beat, not a bullet. */
export const BEAD = 6;

export type SeamKind = 'line' | 'bead';

/**
 * The seam between two things in a list (2026-12-15, the human's request for a purely visual way
 * to tell successive posts and journal entries apart): a small orange bead, the brand's warm
 * accent, then a fine line that fades out to the right, so nothing ends in a hard edge.
 *
 * - `line`: bead and line, between two separate things (a new person, a new day).
 * - `bead`: the bead alone, a lighter beat (the same person again).
 * - `label`: words after the bead (the day of the posts below it); a heading for screen readers.
 *
 * `beadX` is where the bead's centre sits from the left, so it lines up with what it belongs to
 * (an avatar's centre, the journal's margin rule). Decorative unless it has a label.
 */
export function Seam({
  beadX,
  kind = 'line',
  label = null,
  testID,
}: {
  beadX: number;
  kind?: SeamKind;
  label?: string | null;
  testID?: string;
}) {
  const { colors, spacing, typography } = useTheme();
  const fade = `linear-gradient(90deg, ${colors.border} 0%, ${withAlpha(colors.border, 0)} 100%)`;
  return (
    <View
      testID={testID}
      accessible={label !== null}
      accessibilityRole={label !== null ? 'header' : undefined}
      accessibilityLabel={label ?? undefined}
      importantForAccessibility={label !== null ? 'yes' : 'no-hide-descendants'}
      accessibilityElementsHidden={label === null}
      style={[styles.row, { paddingVertical: spacing.xs }]}
    >
      <View style={{ width: Math.max(0, beadX - BEAD / 2) }} />
      <View style={[styles.bead, { backgroundColor: colors.accent }]} />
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
      {kind === 'line' ? (
        <View
          style={[styles.line, { marginLeft: spacing.sm, experimental_backgroundImage: fade }]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  bead: { width: BEAD, height: BEAD, borderRadius: BEAD / 2 },
  label: { flexShrink: 1 },
  line: { flex: 1, height: StyleSheet.hairlineWidth * 2 },
});
