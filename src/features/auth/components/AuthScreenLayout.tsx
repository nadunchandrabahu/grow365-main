import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';

type Props = {
  testID: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
};

/**
 * Shared frame for the auth screens: safe area, keyboard avoidance, scrolling at large text
 * sizes, and a heading announced as a header. Back navigation comes from the native header
 * set in `src/app/(auth)/_layout.tsx`.
 */
export function AuthScreenLayout({ testID, title, subtitle, children }: Props) {
  const { colors, spacing, typography } = useTheme();
  return (
    <SafeAreaView
      testID={testID}
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { padding: spacing.xl, gap: spacing.lg }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ gap: spacing.sm }}>
            <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={[typography.body, { color: colors.textMuted }]}>{subtitle}</Text>
            ) : null}
          </View>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
  },
});
