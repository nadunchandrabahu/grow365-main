import { Image } from 'expo-image';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { useContext, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  Keyframe,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { brandHeroBackground, HERO_PANEL_OVERLAP } from '@/components/BrandHero';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/form/Button';
import type { StreakDay } from '@/features/streak/api/streak';
import { formatStudyDate } from '@/lib/dates';
import { useTheme, withAlpha } from '@/theme';

/**
 * The pieces the streak page (6.1ai) and the longest-streak page (6.1aj) share: the number on the
 * brand hero, the panel over its lower edge, the vine of studies with one leaf per day, the bar
 * that fills once, and the loading error.
 */

export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const CHEVRON = { ios: 'chevron.right', android: 'chevron_right' } as const;
/** The longest streak's mark: a trophy. */
export const RECORD_SYMBOL = { ios: 'trophy.fill', android: 'emoji_events' } as const;

export type OpenStudy = (studyId: string) => void;

/** The hero's mark settles in once, as the page opens: the page's one moment (300 ms). */
const SETTLE = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.9 }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: EASE_OUT },
}).duration(300);

type HeroProps = {
  testID: string;
  numberTestID: string;
  value: number | null;
  /** The words under the number ("days in a row"). */
  unit: string;
  /** What a screen reader hears for the number and its words, as a heading. */
  label: string;
  /** The mark in orange (today read, or a record), or a faint outline. */
  lit: boolean;
  mark: 'leaf' | 'record';
  /** A small title over the number, when the page needs naming (the longest streak). */
  title?: string;
  /** A quieter line under the words, such as the dates the streak ran. */
  note?: string | null;
  badge?: { testID: string; text: string } | null;
};

/** The top: the number large on the brand hero, its mark above, and a word in a pill. */
export function StreakHero({
  testID,
  numberTestID,
  value,
  unit,
  label,
  lit,
  mark,
  title,
  note,
  badge,
}: HeroProps) {
  const { colors, spacing, typography, radii } = useTheme();
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const reduceMotion = useReducedMotion();
  const big = typography.display.fontSize * 2;
  const markColor = lit ? colors.onAccent : colors.accent;
  return (
    <View
      testID={testID}
      style={[
        styles.hero,
        {
          paddingTop: headerHeight + spacing.md,
          paddingBottom: spacing.xxl + HERO_PANEL_OVERLAP,
          paddingHorizontal: spacing.xl,
          gap: spacing.sm,
          experimental_backgroundImage: brandHeroBackground(colors),
        },
      ]}
    >
      <Animated.View
        entering={reduceMotion ? undefined : SETTLE}
        style={[
          styles.heroDisc,
          lit
            ? {
                backgroundColor: colors.accent,
                boxShadow: `0px 10px 30px ${withAlpha(colors.accent, 0.45)}`,
              }
            : {
                backgroundColor: withAlpha(colors.onScrim, 0.1),
                borderColor: withAlpha(colors.onScrim, 0.24),
                borderWidth: 1,
              },
        ]}
      >
        {mark === 'leaf' ? (
          <View
            testID={lit ? `${testID}-leaf-lit` : `${testID}-leaf`}
            style={[styles.heroLeaf, { backgroundColor: markColor }]}
          />
        ) : (
          <Icon
            testID={`${testID}-trophy`}
            name={RECORD_SYMBOL}
            size={HERO_ICON}
            tintColor={markColor}
            fallback={null}
          />
        )}
      </Animated.View>
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={label}
        style={styles.centered}
      >
        {title ? (
          <Text
            maxFontSizeMultiplier={1.6}
            style={[
              typography.label,
              styles.centeredText,
              { color: withAlpha(colors.onScrim, 0.86), marginTop: spacing.xs },
            ]}
          >
            {title}
          </Text>
        ) : null}
        <Text
          testID={numberTestID}
          maxFontSizeMultiplier={1.2}
          style={[
            typography.display,
            { color: colors.onScrim, fontSize: big, lineHeight: big + spacing.sm },
          ]}
        >
          {value ?? '–'}
        </Text>
        <Text
          maxFontSizeMultiplier={1.6}
          style={[
            typography.heading,
            styles.centeredText,
            { color: withAlpha(colors.onScrim, 0.86) },
          ]}
        >
          {unit}
        </Text>
        {note ? (
          <Text
            testID={`${testID}-note`}
            maxFontSizeMultiplier={1.6}
            style={[
              typography.caption,
              styles.centeredText,
              { color: withAlpha(colors.onScrim, 0.74), marginTop: spacing.xs },
            ]}
          >
            {note}
          </Text>
        ) : null}
      </View>
      {badge ? (
        <View
          testID={badge.testID}
          style={[
            styles.pill,
            {
              marginTop: spacing.xs,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.xs,
              borderRadius: radii.pill,
              backgroundColor: colors.accent,
            },
          ]}
        >
          <Text
            maxFontSizeMultiplier={1.6}
            style={[typography.label, styles.centeredText, { color: colors.onAccent }]}
          >
            {badge.text}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** The page's body: a sheet that rises over the hero's lower edge. */
export function HeroPanel({ children }: { children: React.ReactNode }) {
  const { colors, spacing } = useTheme();
  return (
    <View
      style={{
        marginTop: -HERO_PANEL_OVERLAP,
        borderTopLeftRadius: HERO_PANEL_OVERLAP,
        borderTopRightRadius: HERO_PANEL_OVERLAP,
        backgroundColor: colors.background,
        paddingHorizontal: spacing.xl,
        paddingTop: spacing.xl + spacing.xs,
        // Room under the last line (the vine's heading and its caption) before the first leaf.
        paddingBottom: spacing.lg,
        gap: spacing.xl,
      }}
    >
      {children}
    </View>
  );
}

/** A bar that fills once, to `progress` (0 to 1): instant with Reduce Motion. */
export function FillBar({ progress, testID }: { progress: number; testID: string }) {
  const { colors, radii } = useTheme();
  const reduceMotion = useReducedMotion();
  const fill = useSharedValue(reduceMotion ? progress : 0);
  const [trackWidth, setTrackWidth] = useState(0);
  useEffect(() => {
    fill.set(
      reduceMotion
        ? progress
        : withDelay(150, withTiming(progress, { duration: 600, easing: EASE_OUT })),
    );
  }, [fill, progress, reduceMotion]);
  const fillStyle = useAnimatedStyle(() => ({ width: trackWidth * fill.get() }));
  return (
    <View
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
      style={[
        styles.track,
        { borderRadius: radii.pill, backgroundColor: withAlpha(colors.accent, 0.2) },
      ]}
    >
      <Animated.View
        testID={testID}
        style={[
          styles.trackFill,
          { borderRadius: radii.pill, backgroundColor: colors.accent },
          fillStyle,
        ]}
      />
    </View>
  );
}

/** A card on the panel. */
export function PanelCard({
  testID,
  accessibilityLabel,
  children,
}: {
  testID: string;
  accessibilityLabel?: string;
  children: React.ReactNode;
}) {
  const { colors, spacing, radii } = useTheme();
  return (
    <View
      testID={testID}
      accessible={accessibilityLabel !== undefined}
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.card,
        {
          gap: spacing.sm,
          padding: spacing.lg,
          borderRadius: radii.lg,
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      {children}
    </View>
  );
}

/**
 * The way between the two streak pages: a row with the other streak's mark, its name and number,
 * and a chevron. 56 tall, a link.
 */
export function StatLink({
  testID,
  mark,
  title,
  value,
  hint,
  onPress,
}: {
  testID: string;
  mark: 'leaf' | 'record';
  title: string;
  value: string;
  hint: string;
  onPress: () => void;
}) {
  const { colors, spacing, typography, radii } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={`${title}: ${value}`}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        styles.row,
        {
          minHeight: 56,
          gap: spacing.md,
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.sm,
          borderRadius: radii.lg,
          borderColor: colors.border,
          backgroundColor: pressed ? withAlpha(colors.primary, 0.08) : colors.surface,
        },
      ]}
    >
      <View style={[styles.smallDisc, { backgroundColor: withAlpha(colors.accent, 0.18) }]}>
        {mark === 'leaf' ? (
          <View style={[styles.nodeLeaf, { backgroundColor: colors.iconAccent }]} />
        ) : (
          <Icon name={RECORD_SYMBOL} size={16} tintColor={colors.iconAccent} fallback={null} />
        )}
      </View>
      <Text style={[typography.body, styles.fill, { color: colors.text }]}>{title}</Text>
      <Text style={[typography.label, { color: colors.heading }]}>{value}</Text>
      <Icon name={CHEVRON} size={18} tintColor={colors.icon} fallback={null} />
    </Pressable>
  );
}

export function VineHeading({ title, caption }: { title: string; caption: string | null }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View style={{ gap: spacing.xxs, marginBottom: -spacing.sm }}>
      <Text accessibilityRole="header" style={[typography.heading, { color: colors.heading }]}>
        {title}
      </Text>
      {caption ? (
        <Text style={[typography.caption, { color: colors.textMuted }]}>{caption}</Text>
      ) : null}
    </View>
  );
}

/** One day of a streak: a leaf on the vine, and its study. */
export function DayLeaf({
  testIDPrefix,
  day,
  dayNumber,
  first,
  last,
  dayName,
  onOpen,
}: {
  testIDPrefix: string;
  day: StreakDay;
  dayNumber: number;
  first: boolean;
  last: boolean;
  dayName: string | null;
  onOpen: OpenStudy;
}) {
  const { colors, spacing, radii, typography } = useTheme();
  const when = dayName ?? formatStudyDate(day.date);
  const label = `Day ${dayNumber}, ${when}: ${day.title}${day.scriptureRef ? `, ${day.scriptureRef}` : ''}`;
  const body = (
    <>
      <View style={[styles.fill, { gap: spacing.xxs }]}>
        <View style={[styles.row, styles.wrap, { columnGap: spacing.sm }]}>
          <Text style={[typography.label, { color: colors.textAccent }]}>{`Day ${dayNumber}`}</Text>
          <Text numberOfLines={1} style={[typography.caption, { color: colors.textMuted }]}>
            {when}
          </Text>
        </View>
        <Text numberOfLines={2} style={[typography.body, { color: colors.text }]}>
          {day.title}
        </Text>
        {day.scriptureRef ? (
          <Text numberOfLines={1} style={[typography.caption, { color: colors.textMuted }]}>
            {day.scriptureRef}
          </Text>
        ) : null}
      </View>
      {day.coverUrl ? (
        <Image
          source={{ uri: day.coverUrl }}
          style={[styles.thumb, { borderRadius: radii.md, backgroundColor: colors.background }]}
          contentFit="cover"
          accessible={false}
        />
      ) : null}
      {day.canOpen ? (
        <Icon name={CHEVRON} size={18} tintColor={colors.icon} fallback={null} />
      ) : null}
    </>
  );
  const cardStyle = {
    marginBottom: spacing.md,
    padding: spacing.md,
    gap: spacing.md,
    borderRadius: radii.lg,
    borderColor: colors.border,
  };
  return (
    <View style={[styles.row, styles.stretch, { paddingHorizontal: spacing.xl }]}>
      <VineRail first={first} last={last} />
      {day.canOpen ? (
        <Pressable
          testID={`${testIDPrefix}-day-${dayNumber}`}
          accessibilityRole="link"
          accessibilityLabel={label}
          onPress={() => onOpen(day.studyId)}
          style={({ pressed }) => [
            styles.card,
            styles.row,
            styles.fill,
            cardStyle,
            { backgroundColor: pressed ? withAlpha(colors.primary, 0.08) : colors.surface },
          ]}
        >
          {body}
        </Pressable>
      ) : (
        <View
          testID={`${testIDPrefix}-day-${dayNumber}`}
          accessible
          accessibilityLabel={label}
          style={[
            styles.card,
            styles.row,
            styles.fill,
            cardStyle,
            { backgroundColor: colors.surface },
          ]}
        >
          {body}
        </View>
      )}
    </View>
  );
}

/** The vine beside a leaf: the stem from above, the node with its leaf, the stem on down. */
function VineRail({ first, last }: { first: boolean; last: boolean }) {
  const { colors, spacing } = useTheme();
  return (
    <View style={[styles.rail, { marginRight: spacing.md }]}>
      <View
        style={[
          styles.line,
          { height: spacing.lg, backgroundColor: first ? 'transparent' : colors.accent },
        ]}
      />
      <View style={[styles.node, { backgroundColor: colors.accent }]}>
        <View style={[styles.nodeLeaf, { backgroundColor: colors.onAccent }]} />
      </View>
      {last ? null : (
        <View style={[styles.line, styles.fill, { backgroundColor: colors.accent }]} />
      )}
    </View>
  );
}

/** Under the last leaf: a line about where the streak began. */
export function VineRoot({ testID, text }: { testID: string; text: string }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <Text
      testID={testID}
      style={[
        typography.caption,
        styles.centeredText,
        { color: colors.textMuted, paddingHorizontal: spacing.xl, marginTop: spacing.sm },
      ]}
    >
      {text}
    </Text>
  );
}

/** No leaves yet: a dashed bud and what will grow here. */
export function EmptyVine({ testID, text }: { testID: string; text: string }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.centered,
        { paddingVertical: spacing.xl, paddingHorizontal: spacing.xxl, gap: spacing.sm },
      ]}
    >
      <View style={[styles.node, styles.bud, { borderColor: colors.accent }]} />
      <Text style={[typography.body, styles.centeredText, { color: colors.textMuted }]}>
        {text}
      </Text>
    </View>
  );
}

export function LoadError({
  testIDPrefix,
  offline,
  what,
  onRetry,
}: {
  testIDPrefix: string;
  offline: boolean;
  /** "your streak", "your longest streak". */
  what: string;
  onRetry: () => void;
}) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View style={{ gap: spacing.lg }}>
      <Text
        testID={`${testIDPrefix}-error`}
        accessibilityRole="alert"
        style={[typography.body, { color: colors.text }]}
      >
        {offline
          ? `You’re offline. Connect to the internet to see ${what}.`
          : `We couldn’t load ${what}.`}
      </Text>
      <Button
        testID={`${testIDPrefix}-retry`}
        variant="secondary"
        label="Try again"
        onPress={onRetry}
      />
    </View>
  );
}

const NODE = 22;
const NODE_LEAF = 10;
const HERO_DISC = 88;
const HERO_LEAF = 38;
const HERO_ICON = 40;
export const streakStyles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  stretch: { alignItems: 'stretch' },
  centered: { alignItems: 'center' },
  centeredText: { textAlign: 'center' },
  hero: { alignItems: 'center' },
  heroDisc: {
    width: HERO_DISC,
    height: HERO_DISC,
    borderRadius: HERO_DISC / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The app's leaf (as on Home's streak): two opposite corners rounded.
  heroLeaf: {
    width: HERO_LEAF,
    height: HERO_LEAF,
    borderTopLeftRadius: HERO_LEAF,
    borderBottomRightRadius: HERO_LEAF,
  },
  pill: { alignSelf: 'center', maxWidth: '100%' },
  card: { borderWidth: 1 },
  track: { height: 8, overflow: 'hidden' },
  trackFill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  rail: { width: NODE, alignItems: 'center' },
  line: { width: 2, borderRadius: 1 },
  node: {
    width: NODE,
    height: NODE,
    borderRadius: NODE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bud: { borderWidth: 2, borderStyle: 'dashed' },
  nodeLeaf: {
    width: NODE_LEAF,
    height: NODE_LEAF,
    borderTopLeftRadius: NODE_LEAF,
    borderBottomRightRadius: NODE_LEAF,
  },
  thumb: { width: 52, height: 52 },
  smallDisc: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
const styles = streakStyles;
