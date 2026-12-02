import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  type SharedValue,
} from 'react-native-reanimated';

import { initialOf } from '@/features/groups/lib/initial';
import { useTheme } from '@/theme';

/** The cover's shape: 16:9, as prepareGroupImage saves it (GROUP_IMAGE_ASPECT in lib/groupImage). */
const COVER_ASPECT = 16 / 9;

/**
 * A group's picture (task 6.1c). Groups are rounded squares and people are circles, so a group
 * never reads as a person in a list. Without a picture (or while one loads, or if it fails),
 * the group's first letter shows on a quiet tile, as before 6.1c.
 * Decorative: the group's name is always written next to it.
 */
export function GroupThumb({
  name,
  url,
  size = 44,
  testID,
}: {
  name: string;
  url: string | null;
  size?: number;
  testID?: string;
}) {
  const { colors, typography } = useTheme();
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          // About a quarter of the side: soft, but clearly not a circle.
          borderRadius: Math.round(size * 0.27),
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      <Text
        style={[
          size >= 56 ? typography.title : typography.heading,
          { color: colors.heading, fontSize: Math.round(size * 0.42), lineHeight: size },
        ]}
      >
        {initialOf(name)}
      </Text>
      {url ? (
        <Image
          testID={testID ? `${testID}-image` : undefined}
          source={{ uri: url }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
        />
      ) : null}
    </View>
  );
}

/** How far the banner's picture drifts per point scrolled: it moves at 60% of the page's speed. */
const PARALLAX = 0.4;

/**
 * The cover at the top of a group's screens: the whole 16:9 picture, as the owner or admin
 * cropped it. Only shown when the group has a picture. A faint tile shows while it loads.
 * Decorative, like the thumbnail: the picture is hidden from screen readers. The frame keeps
 * its testID visible, so UI tests (which see only what accessibility sees) can find it.
 *
 * `bleed` (redesign, 2026-12-02) makes it a banner across the whole screen width, with square
 * corners and no frame. With `scrollY`, the picture drifts a little slower than the page as it
 * scrolls away, and a pull past the top stretches it from the top edge (iOS bounce). That runs
 * on the UI thread from the scroll position, and is off with Reduce Motion.
 */
export function GroupCover({
  url,
  testID,
  bleed = false,
  scrollY,
}: {
  url: string;
  testID?: string;
  bleed?: boolean;
  scrollY?: SharedValue<number>;
}) {
  const { colors, radii } = useTheme();
  const reduceMotion = useReducedMotion();
  const depth = useAnimatedStyle(() => {
    if (!scrollY || reduceMotion) return {};
    const y = scrollY.get();
    if (y >= 0) return { transform: [{ translateY: y * PARALLAX }] };
    // Pulled down past the top: grow from the top edge so no gap opens above the picture.
    return { transform: [{ translateY: y / 2 }, { scale: 1 + Math.min(-y, 200) / 400 }] };
  });
  return (
    <View
      testID={testID}
      style={[
        styles.cover,
        bleed
          ? { backgroundColor: colors.surface }
          : {
              borderRadius: radii.lg,
              borderWidth: StyleSheet.hairlineWidth,
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
      ]}
    >
      <Animated.View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[StyleSheet.absoluteFill, depth]}
      >
        <Image
          testID={testID ? `${testID}-image` : undefined}
          source={{ uri: url }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={200}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  cover: {
    width: '100%',
    aspectRatio: COVER_ASPECT,
    overflow: 'hidden',
  },
});
