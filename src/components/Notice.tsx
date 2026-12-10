import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SymbolView } from 'expo-symbols';

import type { RowIcon } from '@/components/InfoList';
import { useTheme, withAlpha } from '@/theme';

const INFO_ICON: RowIcon = { ios: 'info.circle', android: 'info' };

/**
 * A quiet, announced line above a list: "You're offline. Showing what loaded earlier." A small
 * info mark and a faint tint of the primary colour set it apart from the content (UI refresh
 * 2026-12-10).
 */
export function Notice({ text, style }: { text: string; style?: StyleProp<ViewStyle> }) {
  const { colors, spacing, radii, typography, scheme } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.row,
        {
          gap: spacing.sm,
          paddingVertical: spacing.md,
          paddingHorizontal: spacing.md,
          borderRadius: radii.md,
          backgroundColor: withAlpha(colors.primary, scheme === 'dark' ? 0.14 : 0.06),
          borderColor: withAlpha(colors.primary, scheme === 'dark' ? 0.3 : 0.14),
          borderWidth: StyleSheet.hairlineWidth,
        },
        style,
      ]}
    >
      <SymbolView name={INFO_ICON} size={18} tintColor={colors.icon} style={styles.icon} />
      <Text style={[typography.caption, styles.text, { color: colors.text }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  icon: { width: 18, height: 18, marginTop: 1 },
  text: { flex: 1 },
});
