import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';

import type { RowIcon } from '@/components/InfoList';
import { fontFamilies, useTheme, withAlpha, type ThemeColors } from '@/theme';

const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);
/** Press feedback (SPEC §8 Motion): quick enough to feel instant, settled on release. */
const PRESS_MS = 120;
const PRESSED_SCALE = 0.97;

export type ButtonVariant = 'primary' | 'secondary' | 'link' | 'danger';

type Props = {
  label: string;
  testID: string;
  onPress: () => void;
  /**
   * `primary` filled, `secondary` a soft wash of the primary colour (UI refresh, 2026-12-10;
   * outlined before), `link` text only (announced as a link), `danger` filled red for
   * irreversible actions.
   */
  variant?: ButtonVariant;
  busy?: boolean;
  disabled?: boolean;
  /** Stretches to the width of its container (sheets and dialogs stack their actions). */
  block?: boolean;
  /** A small symbol before the label. */
  icon?: RowIcon;
  /** Read instead of `label`, e.g. to include a countdown. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

/**
 * How the button is drawn for a theme: the fill, the soft sheen and edge light that give the
 * filled buttons depth, and the shadow under them. Exported for the tests.
 */
export function buttonSurface(
  variant: ButtonVariant,
  colors: ThemeColors,
  scheme: 'light' | 'dark',
  disabled: boolean,
) {
  const filled = variant === 'primary' || variant === 'danger';
  const base = variant === 'danger' ? colors.danger : colors.primary;
  if (!filled) {
    const secondary = variant === 'secondary';
    return {
      filled,
      ink: colors.link,
      fill: secondary ? withAlpha(colors.primary, scheme === 'dark' ? 0.16 : 0.08) : 'transparent',
      sheen: undefined,
      // A fine inner edge so the soft wash reads as a shape, not a smudge; on light pages a
      // hairline of shadow under it.
      shadow: secondary
        ? `inset 0px 0px 0px 1px ${withAlpha(colors.primary, scheme === 'dark' ? 0.24 : 0.12)}` +
          (scheme === 'light' && !disabled ? `, 0px 1px 2px ${withAlpha(colors.primary, 0.1)}` : '')
        : undefined,
      pressedShade: withAlpha(colors.primary, scheme === 'dark' ? 0.14 : 0.09),
    };
  }
  // Light from above: a sheen fading out by the middle and a one-point highlight along the top
  // edge. Under it, on light pages, a tight contact shadow and a wide tinted glow; dark pages get
  // only a soft dark drop, as a coloured glow there would read as neon.
  const edge = `inset 0px 1px 0px ${withAlpha(colors.onScrim, scheme === 'dark' ? 0.35 : 0.22)}`;
  const drop = disabled
    ? ''
    : scheme === 'light'
      ? `, 0px 1px 2px ${withAlpha(base, 0.28)}, 0px 10px 20px -8px ${withAlpha(base, 0.55)}`
      : `, 0px 8px 18px -10px ${withAlpha(colors.scrim, 0.9)}`;
  return {
    filled,
    ink: variant === 'danger' ? colors.onDanger : colors.onPrimary,
    fill: base,
    sheen: `linear-gradient(180deg, ${withAlpha(colors.onScrim, scheme === 'dark' ? 0.16 : 0.12)} 0%, ${withAlpha(colors.onScrim, 0)} 70%)`,
    shadow: edge + drop,
    pressedShade: withAlpha(colors.scrim, 0.18),
  };
}

/**
 * The app's button (task 1.3; refreshed 2026-12-10 and 2026-12-12). Touch target at least 48×48;
 * busy shows a spinner. Corners match the text fields. Pressing settles it slightly and deepens
 * it, on the UI thread; with Reduce Motion only the shade changes.
 */
export function Button({
  label,
  testID,
  onPress,
  variant = 'primary',
  busy = false,
  disabled = false,
  block = false,
  icon,
  accessibilityLabel,
  accessibilityHint,
}: Props) {
  const { colors, spacing, radii, typography, minTouchTarget, scheme } = useTheme();
  const reduceMotion = useReducedMotion();
  const inactive = disabled || busy;
  const look = buttonSurface(variant, colors, scheme, disabled);
  const corner = radii.lg - spacing.xxs;

  return (
    <Pressable
      testID={testID}
      accessibilityRole={variant === 'link' ? 'link' : 'button'}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      pressRetentionOffset={{ top: 16, bottom: 16, left: 16, right: 16 }}
      style={block ? styles.block : undefined}
    >
      {({ pressed }) => (
        <Animated.View
          style={[
            styles.base,
            {
              minHeight: minTouchTarget + (variant === 'link' ? 0 : spacing.xxs),
              minWidth: minTouchTarget,
              paddingHorizontal: variant === 'link' ? spacing.sm : spacing.xl,
              gap: spacing.sm,
              borderRadius: corner,
              backgroundColor: look.fill,
              experimental_backgroundImage: look.sheen,
              opacity: disabled ? 0.5 : 1,
              boxShadow: look.shadow,
              transform: [{ scale: pressed && !reduceMotion ? PRESSED_SCALE : 1 }],
              transitionProperty: 'transform',
              transitionDuration: PRESS_MS,
              transitionTimingFunction: EASE_OUT,
            },
          ]}
        >
          {/* The pressed shade fades in as its own layer (a colour transition on the button
              itself can settle on the wrong shade after a re-render, as PillButton found). */}
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: corner,
                backgroundColor: look.pressedShade,
                opacity: pressed ? 1 : 0,
                transitionProperty: 'opacity',
                transitionDuration: PRESS_MS,
                transitionTimingFunction: EASE_OUT,
              },
            ]}
          />
          {busy ? (
            <ActivityIndicator color={look.ink} />
          ) : (
            <>
              {icon ? (
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <SymbolView name={icon} size={18} tintColor={look.ink} weight="semibold" />
                </View>
              ) : null}
              <Text
                style={[
                  typography.label,
                  styles.centered,
                  look.filled && { fontFamily: fontFamilies.semiBold, letterSpacing: 0.2 },
                  { color: look.ink },
                ]}
              >
                {label}
              </Text>
            </>
          )}
        </Animated.View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  block: {
    alignSelf: 'stretch',
  },
  centered: {
    textAlign: 'center',
    flexShrink: 1,
  },
});
