import * as Haptics from 'expo-haptics';
import { useRef, useState } from 'react';
import {
  Platform,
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

import type { HomeSpecials } from '@/features/home/api/homeSpecials';
import type { HomePage } from '@/features/home/api/homeStudies';
import {
  COVER_DRIFT,
  minCardHeight,
  SpecialCard,
  SpecialEmptyCard,
  StudyCard,
} from '@/features/home/components/StudyCard';
import { relativeDayLabel } from '@/lib/dates';
import { specialName } from '@/lib/specials';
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

/** One card in the row: a day, an open special, or the quiet card when none is open (6.1g). */
export type CarouselCard =
  | { kind: 'day'; key: string; page: HomePage }
  | { kind: 'special'; key: string; special: HomeSpecials['open'][number]; index: number }
  | { kind: 'special-empty'; key: string; next: HomeSpecials['next'] };

/**
 * The row's cards (SPEC §2, R14): yesterday, today, tomorrow, then one card per open special, or
 * one quiet card when none is open. While the specials haven't loaded (or can't), the row is the
 * three days only, so nothing claims there's no special when we don't know.
 */
export function carouselCards(
  pages: HomePage[],
  specials: HomeSpecials | undefined,
): CarouselCard[] {
  const days: CarouselCard[] = pages.map((page) => ({
    kind: 'day',
    key: `day-${page.relativeDay}`,
    page,
  }));
  if (!specials) return days;
  if (specials.open.length === 0) {
    return [...days, { kind: 'special-empty', key: 'special-empty', next: specials.next }];
  }
  return [
    ...days,
    ...specials.open.map((special, index): CarouselCard => ({
      kind: 'special',
      key: special.id,
      special,
      index,
    })),
  ];
}

/** The dot's name for a screen reader: "Today’s study", "Christmas special", "Special studies". */
function cardName(card: CarouselCard): string {
  switch (card.kind) {
    case 'day':
      return `${relativeDayLabel(card.page.relativeDay)}’s study`;
    case 'special':
      return specialName(card.special.label);
    case 'special-empty':
      return 'Special studies';
  }
}

/** The dot's testID: home-dot--1, home-dot-0, home-dot-1, home-dot-special-0…, home-dot-special. */
function dotTestId(card: CarouselCard): string {
  switch (card.kind) {
    case 'day':
      return `home-dot-${card.page.relativeDay}`;
    case 'special':
      return `home-dot-special-${card.index}`;
    case 'special-empty':
      return 'home-dot-special';
  }
}

function cardWidthFor(width: number): number {
  return Math.min(width * CARD_WIDTH_RATIO, MAX_CARD_WIDTH);
}

/**
 * Yesterday / Today / Tomorrow (and the specials, 6.1g) as cards in a row, opening on Today
 * (SPEC §2). The centre card
 * fills most of the width and the neighbours peek in at the sides, so it's clear there's more to
 * swipe. Each swipe snaps one card. The scale, dimming, cover parallax and dots follow the finger
 * on the UI thread (no React render per frame); with Reduce Motion only the dimming stays.
 */
export function StudyCarousel({
  pages,
  specials,
}: {
  pages: HomePage[];
  /** The special cards (6.1g); undefined while loading or when they can't load. */
  specials?: HomeSpecials;
}) {
  const cards = carouselCards(pages, specials);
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
  // The card a drag started on, while the finger is down and the swipe settles (see snapOffsets).
  const [dragFrom, setDragFrom] = useState<number | null>(null);

  const gap = spacing.md;
  const cardWidth = cardWidthFor(width);
  const step = cardWidth + gap;
  const sidePadding = (width - step) / 2;
  const scrollX = useSharedValue(TODAY_INDEX * step);
  // Where a swipe may stop. Android stops on the next card past where the finger lets go
  // (`disableIntervalMomentum`), so a drag across most of the screen would skip a card; during a
  // drag only the card it started on and its two neighbours are stops, so each swipe moves one.
  const firstStop = dragFrom === null ? 0 : Math.max(0, dragFrom - 1);
  const lastStop = dragFrom === null ? cards.length - 1 : Math.min(cards.length - 1, dragFrom + 1);
  const snapOffsets = cards
    .map((_, index) => index * step)
    .filter((_, index) => index >= firstStop && index <= lastStop);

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

  const cardAt = (x: number) => Math.max(0, Math.min(cards.length - 1, Math.round(x / step)));

  // One update per drag (not per frame): the card it started on. The ref has it at once; the
  // state (which narrows the stops) needs a render, which a busy JS thread can deliver after
  // the finger has lifted.
  const dragStart = useRef<number | null>(null);
  const beginDrag = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (step <= 0) return;
    dragStart.current = cardAt(event.nativeEvent.contentOffset.x);
    setDragFrom(dragStart.current);
  };

  // One update per settled swipe (not per frame): the dots' selected state and a light tick.
  const settle = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const from = dragStart.current;
    dragStart.current = null;
    setDragFrom(null);
    if (step <= 0) return;
    let index = cardAt(event.nativeEvent.contentOffset.x);
    // The narrowed stops came too late and the swipe went past the next card (seen 2026-12-16):
    // glide back to the neighbour, so a swipe still moves one card.
    if (from !== null && Math.abs(index - from) > 1) {
      index = from + Math.sign(index - from);
      list.current?.scrollTo({ x: index * step, animated: !reduceMotion });
    }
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
        {/* A handful of cards (three days and the specials), so a plain ScrollView: they all
            render at once (no virtualising), which the peeking neighbours need. */}
        <Animated.ScrollView
          ref={list}
          testID="home-pager"
          horizontal
          showsHorizontalScrollIndicator={false}
          // iOS only. Android scrolls to contentOffset again on every prop update, and the stops
          // change at each swipe's start and end, so it would jump back to Today (seen
          // 2026-12-16); onLayout's scrollTo places Android's first frame instead.
          contentOffset={Platform.OS === 'ios' ? { x: TODAY_INDEX * step, y: 0 } : undefined}
          snapToOffsets={snapOffsets}
          decelerationRate="fast"
          disableIntervalMomentum
          contentContainerStyle={{ paddingHorizontal: sidePadding }}
          onScroll={onScroll}
          scrollEventThrottle={16}
          onScrollBeginDrag={beginDrag}
          onMomentumScrollEnd={settle}
        >
          {cards.map((card, index) => (
            <CarouselItem
              key={card.key}
              card={card}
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
        cards={cards}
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
  card,
  index,
  scrollX,
  step,
  cardWidth,
  height,
  gap,
  reduceMotion,
}: {
  card: CarouselCard;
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
        {card.kind === 'day' ? (
          <StudyCard page={card.page} coverMotion={coverMotion} />
        ) : card.kind === 'special' ? (
          <SpecialCard special={card.special} index={card.index} coverMotion={coverMotion} />
        ) : (
          <SpecialEmptyCard next={card.next} />
        )}
      </Animated.View>
    </View>
  );
}

function PageDots({
  cards,
  current,
  scrollX,
  step,
  reduceMotion,
  onSelect,
}: {
  cards: CarouselCard[];
  current: number;
  scrollX: SharedValue<number>;
  step: number;
  reduceMotion: boolean;
  onSelect: (index: number) => void;
}) {
  const { spacing, minTouchTarget } = useTheme();
  return (
    <View style={[styles.dots, { paddingBottom: spacing.xs }]} accessibilityRole="tablist">
      {cards.map((card, index) => (
        <Pressable
          key={card.key}
          testID={dotTestId(card)}
          accessibilityRole="button"
          accessibilityLabel={`${cardName(card)}, ${index + 1} of ${cards.length}`}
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
