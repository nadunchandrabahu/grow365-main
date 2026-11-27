import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { useTheme } from '@/theme';

/** The signed-out entry point (SPEC §2): logo, tagline, Create account and Sign in. */
export function WelcomeScreen() {
  const { colors, spacing, typography } = useTheme();
  const router = useRouter();

  return (
    <SafeAreaView
      testID="welcome-screen"
      style={[styles.fill, { backgroundColor: colors.background, padding: spacing.xl }]}
    >
      <View style={[styles.header, { gap: spacing.sm }]}>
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
      <View style={{ gap: spacing.md }}>
        <Button
          testID="welcome-create-account"
          label="Create account"
          onPress={() => router.push('/sign-up')}
        />
        <Button
          testID="welcome-sign-in"
          variant="secondary"
          label="Sign in"
          onPress={() => router.push('/sign-in')}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  header: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
