import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme';

/** "or" between two ways to do the same thing (social sign-in and email, task 6.1). */
export function OrDivider({ label = 'or' }: { label?: string }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View
      style={[styles.row, { gap: spacing.md }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.line, { backgroundColor: colors.border }]} />
      <Text style={[typography.caption, { color: colors.textMuted }]}>{label}</Text>
      <View style={[styles.line, { backgroundColor: colors.border }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
});
