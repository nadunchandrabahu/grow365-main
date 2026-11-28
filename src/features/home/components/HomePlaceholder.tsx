import { Link, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ServerStatus } from '@/features/home/components/ServerStatus';
import { PROFILE_HREF } from '@/features/profile/routes';
import { ThemePicker } from '@/features/settings/components/ThemePicker';
import { requireEnv } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { useTheme } from '@/theme';

/**
 * Placeholder until the real home screen (task 2.4). Shows the brand type and
 * colours in the current theme, the theme options so each theme can be checked
 * on a device and by Maestro, and whether the app reaches Supabase.
 */
export function HomePlaceholder() {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  const { appEnv } = requireEnv();
  const router = useRouter();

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
      <View style={{ marginTop: spacing.xxl }}>
        <ServerStatus client={getSupabase()} appEnv={appEnv} />
      </View>
      {appEnv !== 'prod' ? (
        // SPIKE 0.7: removed with the spike screen once the reader mode is chosen.
        <Link href="/spike-reader" asChild>
          <Pressable
            testID="home-spike-reader-link"
            accessibilityRole="link"
            accessibilityLabel="Open the reader spike"
            style={{
              marginTop: spacing.lg,
              minHeight: minTouchTarget,
              justifyContent: 'center',
              paddingHorizontal: spacing.lg,
            }}
          >
            <Text style={[typography.label, { color: colors.link }]}>Reader spike (dev)</Text>
          </Pressable>
        </Link>
      ) : null}
      {/* Profile holds Change password and Sign out (task 1.4) until the tab bar exists. */}
      {/* A plain Pressable, not <Link asChild>: Link drops Pressable's style function. */}
      <Pressable
        testID="home-profile-link"
        accessibilityRole="link"
        accessibilityLabel="Profile"
        onPress={() => router.push(PROFILE_HREF)}
        style={({ pressed }) => [
          styles.profileLink,
          {
            marginTop: spacing.lg,
            minHeight: minTouchTarget,
            paddingHorizontal: spacing.lg,
            borderRadius: radii.pill,
            borderColor: colors.outline,
            backgroundColor: colors.surface,
            opacity: pressed ? 0.7 : 1,
          },
        ]}
      >
        <Text style={[typography.label, { color: colors.text }]}>Profile</Text>
      </Pressable>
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
  profileLink: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Decorative brand accent under the tagline.
  accentBar: {
    width: 48,
    height: 4,
    borderRadius: 2,
  },
});
