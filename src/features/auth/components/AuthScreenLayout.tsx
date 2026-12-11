import { HeaderHeightContext } from 'expo-router/react-navigation';
import { useContext, type ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  brandHeroBackground,
  HERO_PANEL_OVERLAP,
  HeroHeader,
  HeroPanel,
  useHeroScroll,
} from '@/components/BrandHero';
import { useTheme, withAlpha } from '@/theme';

type Props = {
  testID: string;
  title: string;
  subtitle?: string;
  /** True for a screen without a native header above it, so content clears the status bar. */
  topInset?: boolean;
  /**
   * Starts the screen with a compact brand hero (UI refresh, 2026-12-11): the title and subtitle
   * on Welcome's daybreak, and the form on a panel rising over it. Kept about as tall as the plain
   * header and title it replaces, so long forms (Sign up) still fit above the keyboard.
   */
  hero?: boolean;
  /** Shown on the hero under the subtitle. Only with `hero`. */
  heroFooter?: ReactNode;
  children: ReactNode;
};

/**
 * Shared frame for the auth screens and other forms: safe area, keyboard avoidance, scrolling at
 * large text sizes, and a heading announced as a header. Back navigation comes from the native
 * header set in `src/app/(auth)/_layout.tsx` (or the signed-in stack); over a hero it turns
 * transparent with a light Back button.
 */
export function AuthScreenLayout(props: Props) {
  return props.hero ? <HeroLayout {...props} /> : <PlainLayout {...props} />;
}

function PlainLayout({ testID, title, subtitle, topInset = false, children }: Props) {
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

function HeroLayout({ testID, title, subtitle, heroFooter, children }: Props) {
  const { colors, spacing, typography } = useTheme();
  const insets = useSafeAreaInsets();
  // Over a hero the header is transparent, so this view starts at the top of the screen: the
  // hero clears the header (or the status bar, with no header), and the keyboard needs no offset.
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const { solid, onScroll } = useHeroScroll();
  return (
    <View testID={testID} style={[styles.fill, { backgroundColor: colors.background }]}>
      <HeroHeader solid={solid} />
      <KeyboardAvoidingView style={styles.fill} behavior="padding">
        <ScrollView
          bounces={false}
          overScrollMode="never"
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          onScroll={onScroll}
          scrollEventThrottle={32}
        >
          <View
            style={{
              backgroundColor: colors.brandPanel,
              experimental_backgroundImage: brandHeroBackground(colors),
              paddingTop: Math.max(headerHeight, insets.top + spacing.lg),
              paddingBottom: spacing.lg + HERO_PANEL_OVERLAP,
              paddingHorizontal: spacing.xl,
              gap: spacing.xs,
            }}
          >
            <Text accessibilityRole="header" style={[typography.title, { color: colors.onScrim }]}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={[typography.body, { color: withAlpha(colors.onScrim, 0.86) }]}>
                {subtitle}
              </Text>
            ) : null}
            {heroFooter ? <View style={{ marginTop: spacing.md }}>{heroFooter}</View> : null}
          </View>
          <HeroPanel
            style={{
              padding: spacing.xl,
              paddingTop: spacing.lg,
              paddingBottom: spacing.xl + insets.bottom,
              gap: spacing.lg,
            }}
          >
            {children}
          </HeroPanel>
        </ScrollView>
      </KeyboardAvoidingView>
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
});
