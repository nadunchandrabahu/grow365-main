import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';

import type { RowIcon } from '@/components/InfoList';
import { useTheme, withAlpha } from '@/theme';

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
 * The app's button (task 1.3; refreshed 2026-12-10). Touch target at least 48×48; busy shows a
 * spinner. Pressing settles it slightly and deepens it, on the UI thread; with Reduce Motion
 * only the shade changes.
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
  const textColor =
    variant === 'primary' ? colors.onPrimary : variant === 'danger' ? colors.onDanger : colors.link;
  const filled = variant === 'primary' || variant === 'danger';
  const fill =
    variant === 'primary'
      ? colors.primary
      : variant === 'danger'
        ? colors.danger
        : variant === 'secondary'
          ? withAlpha(colors.primary, scheme === 'dark' ? 0.14 : 0.08)
          : 'transparent';
  // A soft coloured lift under filled buttons on light pages; dark pages need none.
  const lift =
    filled && scheme === 'light' && !disabled
      ? `0px 4px 14px ${withAlpha(variant === 'danger' ? colors.danger : colors.primary, 0.22)}`
      : undefined;
  // What pressing adds: darker on filled buttons, a deeper wash on the others.
  const pressedShade = filled
    ? withAlpha(colors.scrim, 0.16)
    : withAlpha(colors.primary, scheme === 'dark' ? 0.14 : 0.08);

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
              borderRadius: radii.pill,
              backgroundColor: fill,
              opacity: disabled ? 0.5 : 1,
              boxShadow: lift,
              transform: [{ scale: pressed && !reduceMotion ? PRESSED_SCALE : 1 }],
              transitionProperty: 'transform',
              transitionDuration: PRESS_MS,
              transitionTimingFunction: EASE_OUT,
            },
            variant === 'secondary' && {
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: withAlpha(colors.primary, scheme === 'dark' ? 0.3 : 0.18),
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
                borderRadius: radii.pill,
                backgroundColor: pressedShade,
                opacity: pressed ? 1 : 0,
                transitionProperty: 'opacity',
                transitionDuration: PRESS_MS,
                transitionTimingFunction: EASE_OUT,
              },
            ]}
          />
          {busy ? (
            <ActivityIndicator color={textColor} />
          ) : (
            <>
              {icon ? (
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <SymbolView name={icon} size={18} tintColor={textColor} weight="semibold" />
                </View>
              ) : null}
              <Text style={[typography.label, styles.centered, { color: textColor }]}>{label}</Text>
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
