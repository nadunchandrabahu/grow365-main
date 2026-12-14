import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { unreadLabel } from '@/features/groups/api/unread';
import { UnreadBadge } from '@/features/groups/components/UnreadBadge';
import { POST_KINDS, type PostKind } from '@/features/groups/lib/postKind';
import { useTheme } from '@/theme';

export const TAB_LABELS: Record<PostKind, string> = {
  message: 'Discussion',
  question: 'Questions',
  prayer: 'Prayer',
};

/** Room around the highlight inside the track. */
const INSET = 4;
/** Strong ease-out: the highlight lands quickly and settles (expo-animation guidance). */
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

/**
 * The group conversation's three tabs (2026-12-02): Discussion, Questions and Prayer. A segmented
 * control: the content swaps at once (tabs are peers, so nothing slides); only the highlight
 * glides to the chosen tab, in 200 ms, and jumps with Reduce Motion on. 6.1i: a tab with new posts
 * shows how many beside its name (grey when the group is muted).
 */
export function GroupTabs({
  value,
  onChange,
  unread = null,
  muted = false,
}: {
  value: PostKind;
  onChange: (kind: PostKind) => void;
  /** New posts per tab (6.1i), or null while they load. */
  unread?: Record<PostKind, number> | null;
  muted?: boolean;
}) {
  const { colors, radii, typography, minTouchTarget } = useTheme();
  const [segment, setSegment] = useState(0);
  const index = POST_KINDS.indexOf(value);
  const x = useSharedValue(0);

  useEffect(() => {
    x.set(
      withTiming(index * segment, {
        duration: 200,
        easing: EASE_OUT,
        reduceMotion: ReduceMotion.System,
      }),
    );
  }, [index, segment, x]);

  const highlight = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  const onLayout = (event: LayoutChangeEvent) => {
    const width = (event.nativeEvent.layout.width - INSET * 2) / POST_KINDS.length;
    if (width > 0 && Math.abs(width - segment) > 0.5) {
      // First measure: put the highlight in place without gliding from the left.
      if (segment === 0) x.set(index * width);
      setSegment(width);
    }
  };

  return (
    <View
      testID="group-tabs"
      accessibilityRole="tablist"
      onLayout={onLayout}
      style={[
        styles.track,
        { padding: INSET, borderRadius: radii.pill, backgroundColor: colors.surface },
      ]}
    >
      {segment > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.highlight,
            {
              top: INSET,
              bottom: INSET,
              left: INSET,
              width: segment,
              borderRadius: radii.pill,
              backgroundColor: colors.background,
              borderColor: colors.border,
            },
            highlight,
          ]}
        />
      ) : null}
      {POST_KINDS.map((kind) => {
        const selected = kind === value;
        const count = unread?.[kind] ?? 0;
        return (
          <Pressable
            key={kind}
            testID={`group-tab-${kind}`}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={
              count > 0 ? `${TAB_LABELS[kind]}, ${unreadLabel(count)}` : TAB_LABELS[kind]
            }
            onPress={() => onChange(kind)}
            // 44 pt tall inside the 4 pt inset (touch target ≥ 44).
            style={[styles.tab, { minHeight: minTouchTarget - INSET }]}
          >
            <View style={styles.row}>
              <Text
                numberOfLines={1}
                // At large text sizes the label shrinks to fit its third of the track rather than
                // being cut to "Discuss…" (task 6.3).
                adjustsFontSizeToFit
                minimumFontScale={0.6}
                style={[
                  typography.label,
                  styles.label,
                  { color: selected ? colors.heading : colors.textMuted },
                ]}
              >
                {TAB_LABELS[kind]}
              </Text>
              <UnreadBadge
                testID={`group-tab-${kind}-unread`}
                total={count}
                muted={muted}
                style={styles.badge}
              />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row' },
  highlight: { position: 'absolute', borderWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  label: { textAlign: 'center', flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', maxWidth: '100%' },
  badge: { marginLeft: 4 },
});
