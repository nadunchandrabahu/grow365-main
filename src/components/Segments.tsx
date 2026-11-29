import { Pressable, StyleSheet, Text, View } from 'react-native';

import { fontFamilies, useTheme } from '@/theme';

export type Segment<T extends string> = { value: T; label: string; testID: string };

/**
 * Two or three peer views of one tab (Journal: Entries | My Studies, task 3.3; Groups: My groups |
 * Discover, task 4.2). Peers, so switching is instant (no slide); the selected one is marked by
 * weight, colour and an underline, not colour alone.
 */
export function Segments<T extends string>({
  segments,
  value,
  onChange,
}: {
  segments: Segment<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const { colors, spacing, typography, minTouchTarget } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.segments,
        {
          marginHorizontal: spacing.xl,
          marginTop: spacing.md,
          gap: spacing.xl,
          borderColor: colors.border,
        },
      ]}
    >
      {segments.map((segment) => {
        const selected = segment.value === value;
        return (
          <Pressable
            key={segment.value}
            testID={segment.testID}
            accessibilityRole="tab"
            accessibilityLabel={segment.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(segment.value)}
            style={({ pressed }) => [
              styles.segment,
              { minHeight: minTouchTarget, opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Text
              style={[
                // Same size either way, so the labels sit on one baseline; weight marks the choice.
                typography.body,
                {
                  fontFamily: selected ? fontFamilies.medium : fontFamilies.regular,
                  color: selected ? colors.link : colors.textMuted,
                },
              ]}
            >
              {segment.label}
            </Text>
            <View
              style={[
                styles.segmentMark,
                { backgroundColor: selected ? colors.primary : 'transparent' },
              ]}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  segments: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  segment: { justifyContent: 'flex-end' },
  segmentMark: { height: 2, borderRadius: 1, marginTop: 10 },
});
