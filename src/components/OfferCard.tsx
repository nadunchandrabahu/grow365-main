import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import type { RowIcon } from '@/components/InfoList';
import { IconBadge } from '@/components/Sheet';
import { useTheme, withAlpha } from '@/theme';

// A rare, once-only card: a short fade in and out (none with Reduce Motion).
const ENTERING = FadeIn.duration(200).reduceMotion(ReduceMotion.System);
const EXITING = FadeOut.duration(150).reduceMotion(ReduceMotion.System);

/**
 * A one-time suggestion card (the daily reminder on Home, group notifications in a group; UI
 * refresh 2026-12-10): a badge saying what it's about, a question, a line of explanation and the
 * choices. A faint wash of the primary colour sets it apart from the content around it.
 */
export function OfferCard({
  testID,
  icon,
  title,
  body,
  children,
  style,
}: {
  testID: string;
  icon: RowIcon;
  title: string;
  body: string;
  /** The choices, usually the action and Not now. */
  children: ReactNode;
  /** Placement, e.g. Home's side margins. */
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, spacing, radii, typography, scheme } = useTheme();
  return (
    <Animated.View
      testID={testID}
      entering={ENTERING}
      exiting={EXITING}
      style={[
        styles.card,
        {
          padding: spacing.lg,
          gap: spacing.md,
          borderRadius: radii.lg + spacing.xs,
          backgroundColor: colors.surface,
          experimental_backgroundImage:
            `linear-gradient(135deg, ${withAlpha(colors.primary, scheme === 'dark' ? 0.16 : 0.07)} 0%, ` +
            `${withAlpha(colors.primary, 0)} 70%)`,
          borderColor: withAlpha(colors.primary, scheme === 'dark' ? 0.28 : 0.14),
        },
        style,
      ]}
    >
      <View style={[styles.row, { gap: spacing.md }]}>
        <IconBadge icon={icon} size={44} />
        <View style={[styles.fill, { gap: spacing.xxs }]}>
          <Text accessibilityRole="header" style={[typography.heading, { color: colors.heading }]}>
            {title}
          </Text>
          <Text style={[typography.body, { color: colors.text }]}>{body}</Text>
        </View>
      </View>
      <View style={[styles.actions, { gap: spacing.sm }]}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  fill: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
});
