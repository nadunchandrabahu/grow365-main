import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { unreadBadgeText } from '@/features/groups/api/unread';
import { fontFamilies, useTheme } from '@/theme';

/** The badge's height; it grows sideways for "12" and "99+". */
const SIZE = 20;
/** Appearing and going: a short fade (nothing bounces: counts change tens of times a day). */
const APPEAR = FadeIn.duration(160).reduceMotion(ReduceMotion.System);
const GO = FadeOut.duration(120).reduceMotion(ReduceMotion.System);

/**
 * An unread count (6.1i): white numbers on red, or on grey for a muted group, "99+" past 99.
 * Nothing at zero. `ring` draws the page's colour around it, for a badge sitting on a tile's
 * corner. It says nothing to screen readers itself: whatever it sits on carries "3 unread".
 */
export function UnreadBadge({
  total,
  muted = false,
  ring = false,
  testID,
  style,
}: {
  total: number;
  muted?: boolean;
  ring?: boolean;
  testID: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  if (total <= 0) return null;
  return (
    <Animated.View
      entering={APPEAR}
      exiting={GO}
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[
        styles.badge,
        {
          backgroundColor: muted ? colors.badgeMuted : colors.badge,
          borderColor: colors.background,
          borderWidth: ring ? 2 : 0,
        },
        style,
      ]}
    >
      <View style={styles.inner}>
        <Text
          testID={`${testID}-text`}
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}
          style={[styles.text, { color: muted ? colors.onBadgeMuted : colors.onBadge }]}
        >
          {unreadBadgeText(total)}
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  badge: {
    minWidth: SIZE,
    minHeight: SIZE,
    borderRadius: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: { paddingHorizontal: 6 },
  text: { fontFamily: fontFamilies.semiBold, fontSize: 12, lineHeight: 16, textAlign: 'center' },
});
