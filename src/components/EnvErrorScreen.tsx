import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { EnvProblem } from '@/lib/env';
import { useTheme } from '@/theme';

/**
 * Shown instead of the app when the build's EXPO_PUBLIC_* settings are missing or invalid
 * (usually a variable missing from an EAS environment). Lists variable names and problems,
 * never values.
 */
export function EnvErrorScreen({ problems }: { problems: EnvProblem[] }) {
  const { colors, spacing, radii, typography } = useTheme();

  return (
    <SafeAreaView
      testID="env-error-screen"
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <ScrollView contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg }}>
        <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
          This build is missing its settings
        </Text>
        <Text style={[typography.body, { color: colors.text }]}>
          Grow365 can’t connect to its server because this copy of the app was built without the
          settings it needs. Nothing is wrong with your phone or your account. Please install the
          latest version, or contact support if this keeps happening.
        </Text>
        <View
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderWidth: 1,
            borderRadius: radii.md,
            padding: spacing.lg,
            gap: spacing.sm,
          }}
        >
          <Text style={[typography.label, { color: colors.heading }]}>For the developer</Text>
          {problems.map((problem) => (
            <Text key={problem.variable} style={[typography.caption, { color: colors.textMuted }]}>
              {problem.variable} {problem.message}
            </Text>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
