import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemePicker } from '@/features/settings/components/ThemePicker';
import { useTheme } from '@/theme';

/**
 * Placeholder until the real home screen (task 2.4). Shows the brand type and
 * colours in the current theme, and the theme options so each theme can be
 * checked on a device and by Maestro.
 */
export function HomePlaceholder() {
  const { colors, spacing, typography } = useTheme();

  return (
    <SafeAreaView
      testID="home-placeholder"
      style={[styles.container, { backgroundColor: colors.background, padding: spacing.xl }]}
    >
      <View style={[styles.header, { gap: spacing.sm, marginBottom: spacing.xxl }]}>
        <Text accessibilityRole="header" style={[typography.display, { color: colors.heading }]}>
          Grow365
        </Text>
        <Text style={[typography.body, styles.centered, { color: colors.textMuted }]}>
          Following Jesus Every Day
        </Text>
        <View
          style={[styles.accentBar, { backgroundColor: colors.accent, marginTop: spacing.sm }]}
        />
      </View>
      <ThemePicker />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
  },
  centered: {
    textAlign: 'center',
  },
  // Decorative brand accent under the tagline.
  accentBar: {
    width: 48,
    height: 4,
    borderRadius: 2,
  },
});
