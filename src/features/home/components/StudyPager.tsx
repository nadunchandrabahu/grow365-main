import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import PagerView from 'react-native-pager-view';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';

import type { HomePage } from '@/features/home/api/homeStudies';
import { StudyPage } from '@/features/home/components/StudyPage';
import { relativeDayLabel } from '@/lib/dates';
import { useTheme } from '@/theme';

const TODAY_PAGE = 1;
const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);

/**
 * Yesterday / Today / Tomorrow, one page at a time, opening on Today (SPEC §2). The native pager
 * does the swipe; the dots follow the selected page and can be tapped.
 */
export function StudyPager({ pages }: { pages: HomePage[] }) {
  const pager = useRef<PagerView>(null);
  const [current, setCurrent] = useState(TODAY_PAGE);

  return (
    <View style={styles.fill}>
      <PagerView
        ref={pager}
        testID="home-pager"
        style={styles.fill}
        initialPage={TODAY_PAGE}
        onPageSelected={(event) => setCurrent(event.nativeEvent.position)}
      >
        {pages.map((page) => (
          <View key={page.relativeDay} style={styles.fill} collapsable={false}>
            <StudyPage page={page} />
          </View>
        ))}
      </PagerView>
      <PageDots
        pages={pages}
        current={current}
        onSelect={(index) => pager.current?.setPage(index)}
      />
    </View>
  );
}

function PageDots({
  pages,
  current,
  onSelect,
}: {
  pages: HomePage[];
  current: number;
  onSelect: (index: number) => void;
}) {
  const { colors, spacing, minTouchTarget } = useTheme();
  const reduceMotion = useReducedMotion();

  return (
    <View style={[styles.dots, { paddingBottom: spacing.md }]} accessibilityRole="tablist">
      {pages.map((page, index) => {
        const selected = index === current;
        return (
          <Pressable
            key={page.relativeDay}
            testID={`home-dot-${page.relativeDay}`}
            accessibilityRole="button"
            accessibilityLabel={`${relativeDayLabel(page.relativeDay)}’s study, ${index + 1} of ${pages.length}`}
            accessibilityState={{ selected }}
            onPress={() => onSelect(index)}
            style={[styles.dotTarget, { width: minTouchTarget, height: minTouchTarget }]}
          >
            {/* State indication: 180 ms on transform and opacity only. */}
            <Animated.View
              style={[
                styles.dot,
                {
                  backgroundColor: selected ? colors.primary : colors.textMuted,
                  opacity: selected ? 1 : 0.45,
                  transform: [{ scale: selected ? 1.4 : 1 }],
                  transitionProperty: ['transform', 'opacity', 'backgroundColor'],
                  transitionDuration: reduceMotion ? 0 : 180,
                  transitionTimingFunction: EASE_OUT,
                },
              ]}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  dots: { flexDirection: 'row', justifyContent: 'center' },
  dotTarget: { alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
