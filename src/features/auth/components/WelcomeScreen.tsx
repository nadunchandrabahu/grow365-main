import { Image } from 'expo-image';
import { useIsFocused, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { OrDivider } from '@/features/auth/components/OrDivider';
import { SocialSignInButtons } from '@/features/auth/components/SocialSignInButtons';
import { useAccountNotice, type AccountNotice } from '@/features/auth/store/accountNotice';
import { useTheme, withAlpha } from '@/theme';

const NOTICES: Record<AccountNotice, string> = {
  accountDeleted: 'Your account has been deleted.',
};

// The app icon (PLACEHOLDER artwork from scripts/make-icons.mjs, same file as app.config.ts's
// icon; swap both when the designer's exports arrive). Shown as a rounded tile, as on a home screen.
const APP_LOGO = require('../../../../assets/images/placeholder/icon.png') as number;
const LOGO_SIZE = 96;
/** The translucent ring around the logo: how far it reaches past the tile. */
const RING = 10;
/** How far the sign-in panel's rounded top reaches up over the hero. */
const PANEL_OVERLAP = 28;

const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);

/**
 * The welcome's one orchestrated moment (SPEC §8 Motion): the logo settles in, the words follow,
 * then the panel rises. Short, played once per visit; with Reduce Motion everything is simply
 * there.
 */
const SETTLE = {
  from: { opacity: 0, transform: [{ scale: 0.92 }] },
  to: { opacity: 1, transform: [{ scale: 1 }] },
};
const RISE = {
  from: { opacity: 0, transform: [{ translateY: 16 }] },
  to: { opacity: 1, transform: [{ translateY: 0 }] },
};

/**
 * The signed-out entry point (SPEC §2; redesigned 2026-12-10): a brand hero with the app logo in a
 * translucent ring, the name and tagline, and a panel rising over it with Continue with Apple /
 * Google / Facebook (task 6.1) and, below "or", Create account and Sign in. After an account
 * deletion (task 1.5) the panel starts with a one-off notice. It scrolls at large text sizes.
 */
export function WelcomeScreen() {
  const { colors, spacing, radii, typography, scheme } = useTheme();
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const router = useRouter();
  // Shown until the person moves on (Create account or Sign in), so it appears once. Not cleared
  // on mount: navigation and React's development checks can mount a screen twice.
  const notice = useAccountNotice((state) => state.notice);
  const clearNotice = useAccountNotice((state) => state.clear);
  const go = (href: '/sign-up' | '/sign-in') => {
    clearNotice();
    router.push(href);
  };
  const enter = (keyframes: typeof SETTLE | typeof RISE, delay: number) =>
    reduceMotion
      ? null
      : {
          animationName: keyframes,
          animationDuration: 520,
          animationDelay: delay,
          animationTimingFunction: EASE_OUT,
          animationFillMode: 'backwards' as const,
        };

  // The brand panel colour deepening towards the theme's night tone, a soft light behind the logo
  // and a faint warm glow where the sun would rise. Decorative; the text on it is `onScrim`, which
  // is checked against `brandPanel` and `scrim`.
  const heroBackground =
    `radial-gradient(circle at 50% 42%, ${withAlpha(colors.onScrim, 0.12)} 0%, ` +
    `${withAlpha(colors.onScrim, 0)} 42%), ` +
    `radial-gradient(circle at 92% 0%, ${withAlpha(colors.accent, 0.2)} 0%, ` +
    `${withAlpha(colors.accent, 0)} 38%), ` +
    `linear-gradient(165deg, ${colors.brandPanel} 0%, ${colors.brandPanel} 30%, ` +
    `${colors.scrim} 100%)`;

  return (
    <View testID="welcome-screen" style={[styles.fill, { backgroundColor: colors.background }]}>
      {/* Light status bar text over the hero, only while this screen shows. */}
      {focused ? <StatusBar style="light" /> : null}
      <ScrollView
        bounces={false}
        overScrollMode="never"
        contentContainerStyle={styles.content}
        style={{ backgroundColor: colors.brandPanel }}
      >
        <View
          style={[
            styles.hero,
            {
              backgroundColor: colors.brandPanel,
              experimental_backgroundImage: heroBackground,
              paddingTop: insets.top + spacing.xxl,
              paddingBottom: spacing.xxl + PANEL_OVERLAP,
              paddingHorizontal: spacing.xl,
              gap: spacing.sm,
            },
          ]}
        >
          <Animated.View
            style={[
              styles.ring,
              {
                padding: RING,
                borderRadius: radii.xl + RING,
                marginBottom: spacing.lg,
                backgroundColor: withAlpha(colors.onScrim, 0.1),
                borderColor: withAlpha(colors.onScrim, 0.22),
                boxShadow: `0px 16px 40px ${withAlpha(colors.scrim, 0.45)}`,
              },
              enter(SETTLE, 0),
            ]}
          >
            <Image
              testID="welcome-logo"
              source={APP_LOGO}
              accessible={false}
              importantForAccessibility="no"
              style={[styles.logo, { borderRadius: radii.xl }]}
            />
          </Animated.View>
          <Animated.View style={[styles.centeredBox, { gap: spacing.sm }, enter(RISE, 120)]}>
            <Text
              accessibilityRole="header"
              style={[typography.display, styles.centered, { color: colors.onScrim }]}
            >
              Grow365
            </Text>
            <Text
              style={[typography.body, styles.centered, { color: withAlpha(colors.onScrim, 0.86) }]}
            >
              Following Jesus Every Day
            </Text>
            <View
              style={[
                styles.accentBar,
                { backgroundColor: colors.accent, marginTop: spacing.sm, borderRadius: radii.sm },
              ]}
            />
          </Animated.View>
        </View>
        <Animated.View
          style={[
            styles.panel,
            {
              marginTop: -PANEL_OVERLAP,
              borderTopLeftRadius: PANEL_OVERLAP,
              borderTopRightRadius: PANEL_OVERLAP,
              backgroundColor: colors.background,
              paddingHorizontal: spacing.xl,
              paddingTop: spacing.xl + spacing.xs,
              paddingBottom: spacing.xl + insets.bottom,
              gap: spacing.lg,
              boxShadow:
                scheme === 'dark'
                  ? `0px -1px 0px ${withAlpha(colors.onScrim, 0.12)}`
                  : `0px -8px 32px ${withAlpha(colors.scrim, 0.18)}`,
            },
            enter(RISE, 200),
          ]}
        >
          {notice !== null ? (
            <View
              testID="welcome-notice"
              accessible
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={{
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderWidth: StyleSheet.hairlineWidth,
                borderRadius: radii.lg,
                padding: spacing.lg,
              }}
            >
              <Text style={[typography.body, styles.centered, { color: colors.text }]}>
                {NOTICES[notice]}
              </Text>
            </View>
          ) : null}
          <SocialSignInButtons testID="welcome-social" />
          <OrDivider label="or use your email" />
          <View style={{ gap: spacing.sm }}>
            <Button
              testID="welcome-create-account"
              label="Create account"
              block
              onPress={() => go('/sign-up')}
            />
            <Button
              testID="welcome-sign-in"
              variant="secondary"
              label="Sign in"
              block
              onPress={() => go('/sign-in')}
            />
          </View>
        </Animated.View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
  },
  hero: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // A frosted ring: a faint wash and edge of the text colour over the hero.
  ring: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  // Decorative: the "Grow365" header below names the app for screen readers.
  logo: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
  },
  centeredBox: {
    alignItems: 'center',
  },
  centered: {
    textAlign: 'center',
  },
  panel: {},
  // Decorative brand accent under the tagline.
  accentBar: {
    width: 48,
    height: 4,
  },
});
