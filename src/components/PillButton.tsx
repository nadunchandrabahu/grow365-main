import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, type AccessibilityRole } from 'react-native';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';

import type { RowIcon } from '@/components/InfoList';
import { useTheme, withAlpha } from '@/theme';

const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);

/** How tall the pill looks; the touch area reaches the 48 pt minimum with hit slop. */
const PILL_HEIGHT = 34;

/**
 * A small secondary action as a soft pill: a light wash of the theme's primary colour with the
 * label (and an icon) in its link colour (2026-12-04: More on the Home cards, Group info in a
 * group's header). Pressing settles it a little and deepens the wash, on the UI thread; with
 * Reduce Motion only the wash changes.
 */
export function PillButton({
  testID,
  label,
  accessibilityLabel,
  accessibilityHint,
  accessibilityRole = 'button',
  icon,
  iconPlacement = 'trailing',
  onPress,
}: {
  testID: string;
  label: string;
  accessibilityLabel: string;
  accessibilityHint?: string;
  accessibilityRole?: AccessibilityRole;
  icon: RowIcon;
  iconPlacement?: 'leading' | 'trailing';
  onPress: () => void;
}) {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  const reduceMotion = useReducedMotion();
  const slop = Math.ceil((minTouchTarget - PILL_HEIGHT) / 2);
  const glyph = <SymbolView name={icon} size={14} tintColor={colors.link} weight="semibold" />;

  return (
    <Pressable
      testID={testID}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      hitSlop={{ top: slop, bottom: slop, left: spacing.xs, right: spacing.xs }}
      pressRetentionOffset={{ top: 16, bottom: 16, left: 16, right: 16 }}
    >
      {({ pressed }) => (
        <Animated.View
          style={[
            styles.pill,
            {
              height: PILL_HEIGHT,
              gap: spacing.xs,
              borderRadius: radii.pill,
              paddingLeft: iconPlacement === 'leading' ? spacing.sm + spacing.xxs : spacing.md,
              paddingRight: iconPlacement === 'trailing' ? spacing.sm + spacing.xxs : spacing.md,
              backgroundColor: withAlpha(colors.primary, 0.1),
              borderColor: withAlpha(colors.primary, 0.18),
              transform: [{ scale: pressed && !reduceMotion ? 0.95 : 1 }],
              transitionProperty: 'transform',
              transitionDuration: 140,
              transitionTimingFunction: EASE_OUT,
            },
          ]}
        >
          {/* The deeper wash while pressed fades in as its own layer: a colour transition on the
              pill itself settled on the wrong shade after a re-render (seen 2026-12-04). */}
          <Animated.View
            testID={`${testID}-pressed`}
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: radii.pill,
                backgroundColor: withAlpha(colors.primary, 0.1),
                opacity: pressed ? 1 : 0,
                transitionProperty: 'opacity',
                transitionDuration: 140,
                transitionTimingFunction: EASE_OUT,
              },
            ]}
          />
          {iconPlacement === 'leading' ? glyph : null}
          <Text
            style={[typography.label, { color: colors.link }]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.4}
          >
            {label}
          </Text>
          {iconPlacement === 'trailing' ? glyph : null}
        </Animated.View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
});
