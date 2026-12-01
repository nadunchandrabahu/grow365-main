import { HeaderHeightContext } from 'expo-router/react-navigation';
import { useContext, type ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';

type Props = {
  testID: string;
  title: string;
  subtitle?: string;
  /** True for a screen without a native header above it, so content clears the status bar. */
  topInset?: boolean;
  children: ReactNode;
};

/**
 * Shared frame for the auth screens: safe area, keyboard avoidance, scrolling at large text
 * sizes, and a heading announced as a header. Back navigation comes from the native header
 * set in `src/app/(auth)/_layout.tsx`.
 */
export function AuthScreenLayout({ testID, title, subtitle, topInset = false, children }: Props) {
  const { colors, spacing, typography } = useTheme();
  // The native header sits above this view, so the keyboard's overlap is measured from below it
  // (Expo's keyboard guide). 0 where there's no header.
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  return (
    <SafeAreaView
      testID={testID}
      edges={topInset ? ['top', 'bottom', 'left', 'right'] : ['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      {/* Both platforms: Android draws edge to edge (SDK 58), so the window no longer shrinks
          for the keyboard and fields low on a long form (New group's passwords, task 4.2) would
          sit under it. Padding shrinks the scroll view instead, which keeps the focused field in
          view. */}
      <KeyboardAvoidingView
        style={styles.fill}
        behavior="padding"
        keyboardVerticalOffset={headerHeight}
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
