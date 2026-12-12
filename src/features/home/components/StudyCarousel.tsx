import * as Haptics from 'expo-haptics';
import { useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import type { HomePage } from '@/features/home/api/homeStudies';
import { COVER_DRIFT, minCardHeight, StudyCard } from '@/features/home/components/StudyCard';
import { relativeDayLabel } from '@/lib/dates';
import { useTheme } from '@/theme';

const TODAY_INDEX = 1;
/** The centre card's share of the width; about a sixth of each neighbour shows at the sides. */
const CARD_WIDTH_RATIO = 0.72;
/** On a tablet the cards stop growing here. */
const MAX_CARD_WIDTH = 440;
/** Neighbours sit a little smaller and dimmer, so the centre card reads as the one in hand. */
const SIDE_SCALE = 0.92;
const SIDE_OPACITY = 0.6;

type Size = { width: number; height: number };

function cardWidthFor(width: number): number {
  return Math.min(width * CARD_WIDTH_RATIO, MAX_CARD_WIDTH);
}

/**
 * Yesterday / Today / Tomorrow as cards in a row, opening on Today (SPEC §2). The centre card
 * fills most of the width and the neighbours peek in at the sides, so it's clear there's more to
 * swipe. Each swipe snaps one card. The scale, dimming, cover parallax and dots follow the finger
 * on the UI thread (no React render per frame); with Reduce Motion only the dimming stays.
 */
export function StudyCarousel({ pages }: { pages: HomePage[] }) {
  const { spacing } = useTheme();
  const window = useWindowDimensions();
  const list = useRef<ScrollViewInstance>(null);
  const placed = useRef(false);
  const reduceMotion = useReducedMotion();
  // Home is full width, so the window's width is right from the first frame; the measured size
  // replaces it (and brings the height the cards fill) straight after.
  const [size, setSize] = useState<Size | null>(null);
  const width = size?.width ?? window.width;
  const [current, setCurrent] = useState(TODAY_INDEX);

  const gap = spacing.md;
  const cardWidth = cardWidthFor(width);
  const step = cardWidth + gap;
  const sidePadding = (width - step) / 2;
  const scrollX = useSharedValue(TODAY_INDEX * step);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.set(event.contentOffset.x);
    },
  });

  const onLayout = (event: LayoutChangeEvent) => {
    const { width: measured, height } = event.nativeEvent.layout;
    if (size && size.width === measured && size.height === height) return;
    const nextStep = cardWidthFor(measured) + gap;
    // Open on Today (contentOffset covers iOS; this covers Android), and keep the current card
    // centred if the width changes (rotation, split screen).
    if (!placed.current || measured !== width) {
      placed.current = true;
      list.current?.scrollTo({ x: current * nextStep, animated: false });
      scrollX.set(current * nextStep);
    }
    setSize({ width: measured, height });
  };

  // One update per settled swipe (not per frame): the dots' selected state and a light tick.
  const settle = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (step <= 0) return;
    const index = Math.max(
      0,
      Math.min(pages.length - 1, Math.round(event.nativeEvent.contentOffset.x / step)),
    );
    if (index !== current) {
      setCurrent(index);
      void Haptics.selectionAsync();
    }
  };

  const goTo = (index: number) => {
    list.current?.scrollTo({ x: index * step, animated: !reduceMotion });
    setCurrent(index);
  };

  return (
    <View style={styles.fill}>
      {/* At least as tall as a card's content needs at the phone's text size (task 6.3), plus
          the gap under the cards; with large text Home then scrolls instead of clipping. */}
      <View
        testID="home-pager-row"
        style={[styles.fill, { minHeight: minCardHeight(window.fontScale) + gap }]}
        onLayout={onLayout}
      >
        {/* Three cards only, so a plain ScrollView: all three render at once (no virtualising),
            which the peeking neighbours need. */}
        <Animated.ScrollView
          ref={list}
          testID="home-pager"
          horizontal
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: TODAY_INDEX * step, y: 0 }}
          snapToInterval={step}
          decelerationRate="fast"
          disableIntervalMomentum
          contentContainerStyle={{ paddingHorizontal: sidePadding }}
          onScroll={onScroll}
          scrollEventThrottle={16}
          onMomentumScrollEnd={settle}
        >
          {pages.map((page, index) => (
            <CarouselItem
              key={page.relativeDay}
              page={page}
              index={index}
              scrollX={scrollX}
              step={step}
              cardWidth={cardWidth}
              height={size?.height}
              gap={gap}
              reduceMotion={reduceMotion}
            />
          ))}
        </Animated.ScrollView>
      </View>
      <PageDots
        pages={pages}
        current={current}
        scrollX={scrollX}
        step={step}
        reduceMotion={reduceMotion}
        onSelect={goTo}
      />
    </View>
  );
}

function CarouselItem({
  page,
  index,
  scrollX,
  step,
  cardWidth,
  height,
  gap,
  reduceMotion,
}: {
  page: HomePage;
  index: number;
  scrollX: SharedValue<number>;
  step: number;
  cardWidth: number;
  /** The row's measured height, which the card fills (unknown for the very first frame). */
  height: number | undefined;
  gap: number;
  reduceMotion: boolean;
}) {
  // Where the list is when this card is left of, at, and right of the centre.
  const input = [(index - 1) * step, index * step, (index + 1) * step];
  // Scaling shrinks a neighbour towards its own centre; nudging it inwards keeps the gap even.
  const inset = (cardWidth * (1 - SIDE_SCALE)) / 2;

  const cardMotion = useAnimatedStyle(() => {
    const x = scrollX.get();
    const opacity = interpolate(x, input, [SIDE_OPACITY, 1, SIDE_OPACITY], Extrapolation.CLAMP);
    if (reduceMotion) return { opacity };
    return {
      opacity,
      transform: [
        { translateX: interpolate(x, input, [-inset, 0, inset], Extrapolation.CLAMP) },
        { scale: interpolate(x, input, [SIDE_SCALE, 1, SIDE_SCALE], Extrapolation.CLAMP) },
      ],
    };
  });

  // The cover drifts against the swipe, a touch slower than its card.
  const coverMotion = useAnimatedStyle(() => {
    if (reduceMotion) return { transform: [{ translateX: 0 }] };
    const x = scrollX.get();
    return {
      transform: [
        {
          translateX: interpolate(x, input, [-COVER_DRIFT, 0, COVER_DRIFT], Extrapolation.CLAMP),
        },
      ],
    };
  });

  return (
    <View
      style={{ width: step, height, paddingHorizontal: gap / 2, paddingBottom: gap }}
      collapsable={false}
    >
      <Animated.View style={[styles.fill, cardMotion]}>
        <StudyCard page={page} coverMotion={coverMotion} />
      </Animated.View>
    </View>
  );
}

function PageDots({
  pages,
  current,
  scrollX,
  step,
  reduceMotion,
  onSelect,
}: {
  pages: HomePage[];
  current: number;
  scrollX: SharedValue<number>;
  step: number;
  reduceMotion: boolean;
  onSelect: (index: number) => void;
}) {
  const { spacing, minTouchTarget } = useTheme();
  return (
    <View style={[styles.dots, { paddingBottom: spacing.xs }]} accessibilityRole="tablist">
      {pages.map((page, index) => (
        <Pressable
          key={page.relativeDay}
          testID={`home-dot-${page.relativeDay}`}
          accessibilityRole="button"
          accessibilityLabel={`${relativeDayLabel(page.relativeDay)}’s study, ${index + 1} of ${pages.length}`}
          accessibilityState={{ selected: index === current }}
          onPress={() => onSelect(index)}
          style={[styles.dotTarget, { width: minTouchTarget, height: minTouchTarget }]}
        >
          <Dot index={index} scrollX={scrollX} step={step} reduceMotion={reduceMotion} />
        </Pressable>
      ))}
    </View>
  );
}

/** Grows and brightens as its card comes to the centre, following the finger. */
function Dot({
  index,
  scrollX,
  step,
  reduceMotion,
}: {
  index: number;
  scrollX: SharedValue<number>;
  step: number;
  reduceMotion: boolean;
}) {
  const { colors } = useTheme();
  const input = [(index - 1) * step, index * step, (index + 1) * step];
  const motion = useAnimatedStyle(() => {
    const x = scrollX.get();
    const opacity = interpolate(x, input, [0.35, 1, 0.35], Extrapolation.CLAMP);
    // With Reduce Motion the dot only brightens; it doesn't grow.
    if (reduceMotion) return { opacity };
    return {
      opacity,
      transform: [{ scale: interpolate(x, input, [1, 1.4, 1], Extrapolation.CLAMP) }],
    };
  });
  return <Animated.View style={[styles.dot, { backgroundColor: colors.primary }, motion]} />;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  dots: { flexDirection: 'row', justifyContent: 'center' },
  dotTarget: { alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
