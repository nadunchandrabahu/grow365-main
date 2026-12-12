import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { initialOf } from '@/features/groups/lib/initial';
import { useTheme } from '@/theme';

/**
 * A person's avatar (R8), or the first letter of their name on a quiet circle when they have
 * none. Decorative: the name is always written next to it.
 */
export function MemberAvatar({
  name,
  url,
  size = 36,
  ringed = false,
}: {
  name: string;
  url: string | null;
  size?: number;
  /** A thin ring in the surface colour, for avatars that overlap in a row. */
  ringed?: boolean;
}) {
  const { colors, typography } = useTheme();
  const shape = {
    width: size,
    height: size,
    borderRadius: size / 2,
    borderWidth: ringed ? 2 : StyleSheet.hairlineWidth,
    borderColor: ringed ? colors.surface : colors.border,
  };
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.circle, shape, { backgroundColor: colors.background }]}
    >
      {url ? (
        <Image source={{ uri: url }} style={styles.fill} contentFit="cover" transition={150} />
      ) : (
        <Text
          // Sized to its circle, like an icon: it doesn't grow with the text size (task 6.3).
          // Not maxFontSizeMultiplier={1}: on Android that left the line height scaled, which
          // pushed the letter to the bottom of the circle at large text sizes.
          allowFontScaling={false}
          style={[
            typography.label,
            { color: colors.heading, fontSize: Math.round(size * 0.42), lineHeight: size },
          ]}
        >
          {initialOf(name)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  fill: { width: '100%', height: '100%' },
});
