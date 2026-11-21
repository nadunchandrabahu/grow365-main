import { Pressable, StyleSheet, Text, View } from 'react-native';

import { THEME_PREFERENCES, useTheme, type ThemePreference } from '@/theme';

const LABELS: Record<ThemePreference, string> = {
  system: 'System',
  light: 'Light',
  cream: 'Cream',
  dark: 'Dark',
};

/** Theme choice (R12). Shown on the placeholder home for now; moves to Settings. */
export function ThemePicker() {
  const { colors, radii, spacing, typography, minTouchTarget, preference, setPreference } =
    useTheme();

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Theme"
      style={[styles.row, { gap: spacing.sm }]}
    >
      {THEME_PREFERENCES.map((option) => {
        const selected = option === preference;
        return (
          <Pressable
            key={option}
            testID={`theme-option-${option}`}
            accessibilityRole="radio"
            accessibilityLabel={`${LABELS[option]} theme`}
            accessibilityState={{ checked: selected }}
            onPress={() => setPreference(option)}
            style={({ pressed }) => [
              styles.option,
              {
                minHeight: minTouchTarget,
                minWidth: minTouchTarget,
                paddingHorizontal: spacing.md,
                borderRadius: radii.pill,
                borderColor: selected ? colors.primary : colors.outline,
                backgroundColor: selected ? colors.primary : colors.surface,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text style={[typography.label, { color: selected ? colors.onPrimary : colors.text }]}>
              {LABELS[option]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  option: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
});
