import { Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { useTheme } from '@/theme';

/**
 * A setting that's on or off (task 5.3): the whole row is one switch for touch and for screen
 * readers ("Daily reminder, switch, on"); the drawn Switch is decoration that follows it. A
 * settings toggle is used many times a day, so it changes at once with no animation of its own
 * beyond the platform switch.
 */
export function SwitchRow({
  testID,
  label,
  description,
  value,
  onValueChange,
  disabled = false,
}: {
  testID: string;
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  const { colors, spacing, typography, minTouchTarget } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={description}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={({ pressed }) => [
        styles.row,
        {
          minHeight: minTouchTarget,
          gap: spacing.md,
          paddingVertical: spacing.sm,
          opacity: disabled ? 0.6 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <View style={[styles.text, { gap: spacing.xxs }]}>
        <Text style={[typography.label, { color: colors.text }]}>{label}</Text>
        {description ? (
          <Text style={[typography.caption, { color: colors.textMuted }]}>{description}</Text>
        ) : null}
      </View>
      <View
        pointerEvents="none"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <Switch
          testID={`${testID}-switch`}
          value={value}
          disabled={disabled}
          trackColor={{ false: colors.outline, true: colors.primary }}
          ios_backgroundColor={colors.outline}
          // Android otherwise paints the thumb in the phone's own accent (teal on the emulator,
          // clashing with the brand); iOS keeps its standard white thumb.
          thumbColor={
            Platform.OS === 'android' ? (value ? colors.onPrimary : colors.background) : undefined
          }
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { flex: 1 },
});
