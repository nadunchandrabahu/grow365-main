import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSignOut } from '@/features/auth/api/useSignOut';
import { ServerStatus } from '@/features/home/components/ServerStatus';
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
  const signOut = useSignOut();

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
      {/* Sign out lives in Profile (SPEC §2) once that exists; here until then. */}
      <Pressable
        testID="home-sign-out"
        accessibilityRole="button"
        accessibilityLabel="Sign out"
        accessibilityState={{ disabled: signOut.isPending, busy: signOut.isPending }}
        disabled={signOut.isPending}
        onPress={() => signOut.mutate()}
        style={({ pressed }) => [
          styles.signOut,
          {
            marginTop: spacing.lg,
            minHeight: minTouchTarget,
            paddingHorizontal: spacing.lg,
            borderRadius: radii.pill,
            borderColor: colors.outline,
            backgroundColor: colors.surface,
            opacity: pressed || signOut.isPending ? 0.7 : 1,
          },
        ]}
      >
        <Text style={[typography.label, { color: colors.text }]}>Sign out</Text>
      </Pressable>
      {signOut.isError ? (
        <Text
          testID="home-sign-out-error"
          accessibilityRole="alert"
          style={[
            typography.caption,
            styles.centered,
            { color: colors.textDanger, marginTop: spacing.sm },
          ]}
        >
          Couldn’t sign out. Check your connection and try again.
        </Text>
      ) : null}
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
  signOut: {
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
