import { useIsFocused, useNavigation } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useTheme, withAlpha, type ThemeColors } from '@/theme';

/**
 * The brand hero (UI refresh, 2026-12-11): Welcome's daybreak, a theme's brand panel deepening
 * into its night tone, with a soft light in the middle and a warm glow where the sun comes up.
 * It marks the screens where someone arrives somewhere new (signing in, a group they haven't
 * joined, starting a group); the screens where people read and write stay on plain pages.
 *
 * Text on the hero is `onScrim`, which the theme tests check against `brandPanel` and `scrim`.
 */

/** How far a panel's rounded top reaches up over the hero. */
export const HERO_PANEL_OVERLAP = 28;

/** The hero's layered gradient, for `experimental_backgroundImage`. Decorative. */
export function brandHeroBackground(
  colors: Pick<ThemeColors, 'brandPanel' | 'scrim' | 'onScrim' | 'accent'>,
  angle = 165,
): string {
  return (
    `radial-gradient(circle at 50% 42%, ${withAlpha(colors.onScrim, 0.12)} 0%, ` +
    `${withAlpha(colors.onScrim, 0)} 42%), ` +
    `radial-gradient(circle at 92% 0%, ${withAlpha(colors.accent, 0.2)} 0%, ` +
    `${withAlpha(colors.accent, 0)} 38%), ` +
    `linear-gradient(${angle}deg, ${colors.brandPanel} 0%, ${colors.brandPanel} 30%, ` +
    `${colors.scrim} 100%)`
  );
}

/**
 * Lays the screen's native header over the hero: transparent, with a light Back button, and
 * light status bar text while the screen shows. Put it once in a screen that starts with a
 * hero. With `solid` (from useHeroScroll, once the page has scrolled) the header takes the hero's
 * colour, so text scrolling up never runs under the Back button. When the screen goes (or changes
 * into one without a hero, as a group's page does when someone joins), the plain header comes
 * back.
 */
export function HeroHeader({ solid = false }: { solid?: boolean }) {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const { colors } = useTheme();
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTransparent: true,
      headerTintColor: colors.onScrim,
      headerStyle: { backgroundColor: solid ? colors.brandPanel : 'transparent' },
    });
  }, [navigation, solid, colors.onScrim, colors.brandPanel]);
  // The plain header to put back, read when the screen goes; a theme change alone must not
  // put it back (the hero's own options may not change with the theme).
  const plain = useRef({ link: colors.link, background: colors.background });
  useLayoutEffect(() => {
    plain.current = { link: colors.link, background: colors.background };
  }, [colors.link, colors.background]);
  useLayoutEffect(
    () => () => {
      navigation.setOptions({
        headerTransparent: false,
        headerTintColor: plain.current.link,
        headerStyle: { backgroundColor: plain.current.background },
      });
    },
    [navigation],
  );
  return focused ? <StatusBar style="light" /> : null;
}

/** How far the page scrolls before the header over a hero turns solid. */
const SOLID_AFTER = 8;

/**
 * For a scroll view under a HeroHeader: `solid` turns true once the page has scrolled, so the
 * header can turn solid. It changes state only when crossing the line, not on every frame.
 */
export function useHeroScroll() {
  const [solid, setSolid] = useState(false);
  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = event.nativeEvent.contentOffset.y > SOLID_AFTER;
    setSolid((current) => (current === next ? current : next));
  }, []);
  return { solid, onScroll };
}

/** Light status bar text while a screen that starts with a hero (and has no header) shows. */
export function HeroStatusBar() {
  const focused = useIsFocused();
  return focused ? <StatusBar style="light" /> : null;
}

/** The page that rises over the hero, with rounded top corners and a soft lift. */
export function HeroPanel({
  children,
  style,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors, scheme } = useTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.panel,
        {
          marginTop: -HERO_PANEL_OVERLAP,
          borderTopLeftRadius: HERO_PANEL_OVERLAP,
          borderTopRightRadius: HERO_PANEL_OVERLAP,
          backgroundColor: colors.background,
          // On dark pages a shadow can't show, so a faint light edge marks the panel's top.
          boxShadow:
            scheme === 'dark'
              ? `0px -1px 0px ${withAlpha(colors.onScrim, 0.12)}`
              : `0px -8px 32px ${withAlpha(colors.scrim, 0.18)}`,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/**
 * A letter in Welcome's frosted ring: a group's first letter on its hero when it has no
 * picture. Decorative; the name is always written nearby.
 */
export function HeroMonogram({
  letter,
  size = 96,
  testID,
}: {
  letter: string;
  size?: number;
  testID?: string;
}) {
  const { colors, radii, typography } = useTheme();
  const ring = Math.round(size / 10);
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.ring,
        {
          padding: ring,
          borderRadius: radii.xl + ring,
          backgroundColor: withAlpha(colors.onScrim, 0.1),
          borderColor: withAlpha(colors.onScrim, 0.22),
          boxShadow: `0px 16px 40px ${withAlpha(colors.scrim, 0.45)}`,
        },
      ]}
    >
      <View
        style={[
          styles.tile,
          {
            width: size,
            height: size,
            borderRadius: radii.xl,
            backgroundColor: withAlpha(colors.onScrim, 0.12),
          },
        ]}
      >
        <Text
          maxFontSizeMultiplier={1}
          style={[
            typography.display,
            { color: colors.onScrim, fontSize: Math.round(size * 0.46), lineHeight: size },
          ]}
        >
          {letter}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    flexGrow: 1,
  },
  ring: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
