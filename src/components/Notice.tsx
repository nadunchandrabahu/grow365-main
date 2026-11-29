import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

/** A quiet, announced line above a list: "You're offline. Showing what loaded earlier." */
export function Notice({ text, style }: { text: string; style?: StyleProp<ViewStyle> }) {
  const { colors, spacing, radii, typography } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        {
          padding: spacing.md,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderWidth: StyleSheet.hairlineWidth,
        },
        style,
      ]}
    >
      <Text style={[typography.caption, { color: colors.text }]}>{text}</Text>
    </View>
  );
}
