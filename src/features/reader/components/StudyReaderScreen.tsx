import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';

/**
 * Where Home's study cards lead (task 2.4). Task 2.5 builds the real reader here: native header,
 * the hardened WebView (.claude/rules/reader.md), get_study() and view tracking.
 */
export function StudyReaderScreen() {
  const { colors, spacing, typography } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <SafeAreaView
      testID="study-reader-screen"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <View style={[styles.fill, styles.centered, { padding: spacing.xl, gap: spacing.sm }]}>
        <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
          Study
        </Text>
        <Text style={[typography.body, styles.centeredText, { color: colors.textMuted }]}>
          The reader arrives in the next update.
        </Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>{id}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  centeredText: { textAlign: 'center' },
});
