import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { OrDivider } from '@/features/auth/components/OrDivider';
import { SocialSignInButtons } from '@/features/auth/components/SocialSignInButtons';
import { useAccountNotice, type AccountNotice } from '@/features/auth/store/accountNotice';
import { useTheme } from '@/theme';

const NOTICES: Record<AccountNotice, string> = {
  accountDeleted: 'Your account has been deleted.',
};

// The one animated moment here: the notice fades in (instantly with Reduce Motion on).
const NOTICE_ENTERING = FadeIn.duration(250).reduceMotion(ReduceMotion.System);

/**
 * The signed-out entry point (SPEC §2): logo, tagline, then Continue with Apple / Google /
 * Facebook (task 6.1) and, below "or", Create account and Sign in with email. After an account
 * deletion (task 1.5) it shows a one-off notice above the buttons. It scrolls at large text sizes.
 */
export function WelcomeScreen() {
  const { colors, spacing, radii, typography } = useTheme();
  const router = useRouter();
  // Shown until the person moves on (Create account or Sign in), so it appears once. Not cleared
  // on mount: navigation and React's development checks can mount a screen twice.
  const notice = useAccountNotice((state) => state.notice);
  const clearNotice = useAccountNotice((state) => state.clear);
  const go = (href: '/sign-up' | '/sign-in') => {
    clearNotice();
    router.push(href);
  };

  return (
    <SafeAreaView
      testID="welcome-screen"
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <ScrollView contentContainerStyle={[styles.content, { padding: spacing.xl }]}>
        <View style={[styles.header, { gap: spacing.sm, paddingVertical: spacing.xxl }]}>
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
        {notice !== null ? (
          <Animated.View
            entering={NOTICE_ENTERING}
            testID="welcome-notice"
            accessible
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderWidth: StyleSheet.hairlineWidth,
              borderRadius: radii.md,
              padding: spacing.lg,
              marginBottom: spacing.lg,
            }}
          >
            <Text style={[typography.body, styles.centered, { color: colors.text }]}>
              {NOTICES[notice]}
            </Text>
          </Animated.View>
        ) : null}
        <View style={{ gap: spacing.lg }}>
          <SocialSignInButtons testID="welcome-social" />
          <OrDivider label="or use your email" />
          <View style={{ gap: spacing.md }}>
            <Button
              testID="welcome-create-account"
              label="Create account"
              onPress={() => go('/sign-up')}
            />
            <Button
              testID="welcome-sign-in"
              variant="secondary"
              label="Sign in"
              onPress={() => go('/sign-in')}
            />
          </View>
        </View>
      </ScrollView>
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
