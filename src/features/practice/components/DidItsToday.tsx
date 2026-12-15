import { useIsFocused, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  FadeInUp,
  FadeOutDown,
  FadeOutUp,
  Keyframe,
  LayoutAnimationConfig,
  LinearTransition,
  ReduceMotion,
} from 'react-native-reanimated';

import { Icon } from '@/components/Icon';
import { useHomePages } from '@/features/home/api/homeStudies';
import { usePracticeStatus } from '@/features/practice/api/practice';
import {
  type DayTotal,
  usePracticeTotals,
  usePracticeTotalsLive,
} from '@/features/practice/api/practiceTotals';
import { PracticeMark } from '@/features/practice/components/PracticeMark';
import { isOfflineError } from '@/lib/errors';
import { weekdayOf } from '@/lib/dates';
import { useTheme, withAlpha } from '@/theme';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const ROLL_MS = 260;
const CHART_HEIGHT = 44;
const BAR_WIDTH = 8;
/** Big numbers keep growing with the text size, up to this much, so the card still fits. */
const MAX_NUMBER_SCALE = 1.6;

/** "1,284": a count in the phone's own way of writing numbers. */
export function formatCount(n: number): string {
  return new Intl.NumberFormat().format(n);
}

/** What the big number means. */
export function todayCaption(total: number): string {
  if (total === 0) return 'Nobody yet today. Be the first.';
  return `${total === 1 ? 'person' : 'people'} put a study into practice today`;
}

/** What a screen reader hears for the chart: each day by name, today as "today". */
export function weekLabel(days: DayTotal[], locale?: string): string {
  const parts = days.map(
    (d) => `${d.isToday ? 'today' : weekdayOf(d.day, 'long', locale)} ${formatCount(d.total)}`,
  );
  return `Last 7 days: ${parts.join(', ')}`;
}

/** The "+3" that rises from the number when others' "Did it"s arrive, then fades. */
const RISE = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: 6 }] },
  20: { opacity: 1, transform: [{ translateY: 0 }], easing: EASE_OUT },
  100: { opacity: 0, transform: [{ translateY: -20 }], easing: EASE_OUT },
})
  .duration(1100)
  .reduceMotion(ReduceMotion.System);

/** The Live dot sends out one ring when a change arrives: no idle looping. */
const PING = new Keyframe({
  0: { opacity: 0.7, transform: [{ scale: 1 }] },
  100: { opacity: 0, transform: [{ scale: 2.6 }], easing: EASE_OUT },
})
  .duration(700)
  .reduceMotion(ReduceMotion.System);

type Shown = { value: number; dir: 1 | -1; bursts: number; delta: number };

/**
 * Follows a total as it changes: which way the number rolls, and a burst (with how many arrived)
 * each time it goes up. The first value, and the one a new day starts from, roll nothing.
 */
function useLiveChange(value: number, day: string) {
  const [shown, setShown] = useState<Shown & { day: string }>({
    value,
    day,
    dir: 1,
    bursts: 0,
    delta: 0,
  });
  if (shown.day !== day) {
    setShown({ value, day, dir: 1, bursts: shown.bursts, delta: 0 });
  } else if (shown.value !== value) {
    const up = value > shown.value;
    setShown({
      value,
      day,
      dir: up ? 1 : -1,
      bursts: up ? shown.bursts + 1 : shown.bursts,
      delta: up ? value - shown.value : shown.delta,
    });
  }
  return shown;
}

/**
 * "Did its today" (the human's request, 2026-12-15; SPEC R16): at the top of Lou's updates, how
 * many people everywhere have put a study into practice today, moving live as each "Did it"
 * lands. A brand-blue card: the bolt and "Live", the big number (it rolls up, a "+1" rises and
 * the bolt strikes when others' arrive), the last seven days as bars with today's in orange, then
 * the reader's own part ("You're one of them", or "Add yours" to today's study) and the week's
 * total. Numbers only: nobody's name.
 */
export function DidItsToday() {
  const focused = useIsFocused();
  const totals = usePracticeTotals();
  const live = usePracticeTotalsLive(focused);
  const { colors, radii, spacing, typography } = useTheme();
  const card = [styles.card, { backgroundColor: colors.brandPanel, borderRadius: radii.xl }];
  const ink = colors.onScrim;
  const soft = withAlpha(ink, 0.78);

  if (totals.data === undefined) {
    return (
      <View
        testID="did-its-today"
        style={[card, { padding: spacing.lg, gap: spacing.md }]}
        accessibilityLabel={totals.isError ? undefined : 'Getting today’s Did its'}
      >
        <CardTitle live={false} bursts={0} />
        {totals.isError ? (
          <View style={{ gap: spacing.sm }}>
            <Text testID="did-its-error" style={[typography.body, { color: ink }]}>
              {isOfflineError(totals.error)
                ? 'You’re offline. Today’s count will show when you’re back.'
                : 'We couldn’t get today’s count.'}
            </Text>
            <Pressable
              testID="did-its-retry"
              accessibilityRole="button"
              accessibilityLabel="Try again to get today’s count"
              onPress={() => void totals.refetch()}
              hitSlop={8}
              style={({ pressed }) => [
                styles.pill,
                {
                  borderRadius: radii.pill,
                  borderColor: withAlpha(ink, 0.5),
                  paddingHorizontal: spacing.lg,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Text style={[typography.label, { color: ink }]}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <View testID="did-its-loading" style={{ gap: spacing.sm }}>
            <View
              style={[
                styles.skeleton,
                { borderRadius: radii.sm, backgroundColor: withAlpha(ink, 0.16) },
              ]}
            />
            <View
              style={[
                styles.skeletonLine,
                { borderRadius: radii.sm, backgroundColor: withAlpha(ink, 0.12) },
              ]}
            />
          </View>
        )}
      </View>
    );
  }

  return <TotalsCard data={totals.data} live={live} soft={soft} />;
}

function TotalsCard({
  data,
  live,
  soft,
}: {
  data: { days: DayTotal[]; today: DayTotal; week: number };
  live: boolean;
  soft: string;
}) {
  const { colors, radii, spacing, typography } = useTheme();
  const { fontScale } = useWindowDimensions();
  const ink = colors.onScrim;
  const change = useLiveChange(data.today.total, data.today.day);
  const numberType = {
    ...typography.display,
    fontSize: Math.round(typography.display.fontSize * 1.3),
    lineHeight: Math.round(typography.display.lineHeight * 1.25),
  };
  const numberHeight = numberType.lineHeight * Math.min(Math.max(fontScale, 1), MAX_NUMBER_SCALE);
  const roll =
    change.dir === 1 ? { in: FadeInUp, out: FadeOutUp } : { in: FadeInDown, out: FadeOutDown };

  return (
    <View
      testID="did-its-today"
      style={[
        styles.card,
        { backgroundColor: colors.brandPanel, borderRadius: radii.xl, padding: spacing.lg },
      ]}
    >
      <CardTitle live={live} bursts={change.bursts} />

      <View style={[styles.middle, { gap: spacing.md, marginTop: spacing.sm }]}>
        <View
          style={styles.fill}
          accessible
          accessibilityLabel={`${formatCount(data.today.total)} Did its today. ${todayCaption(
            data.today.total,
          )}.`}
        >
          <View style={styles.numberRow}>
            <View style={[styles.clip, { height: numberHeight }]}>
              <LayoutAnimationConfig skipEntering>
                <Animated.Text
                  key={`${data.today.day}:${data.today.total}`}
                  testID="did-its-count"
                  entering={roll.in
                    .duration(ROLL_MS)
                    .easing(EASE_OUT)
                    .reduceMotion(ReduceMotion.System)}
                  exiting={roll.out.duration(180).reduceMotion(ReduceMotion.System)}
                  maxFontSizeMultiplier={MAX_NUMBER_SCALE}
                  style={[numberType, styles.tabular, { color: ink }]}
                >
                  {formatCount(data.today.total)}
                </Animated.Text>
              </LayoutAnimationConfig>
            </View>
            {change.bursts > 0 ? (
              <Animated.Text
                key={change.bursts}
                entering={RISE}
                importantForAccessibility="no-hide-descendants"
                accessibilityElementsHidden
                style={[
                  typography.label,
                  { color: ink, marginLeft: spacing.xs + spacing.xxs, marginTop: spacing.xs },
                ]}
              >
                {`+${formatCount(change.delta)}`}
              </Animated.Text>
            ) : null}
          </View>
          <Text testID="did-its-caption" style={[typography.caption, { color: soft }]}>
            {todayCaption(data.today.total)}
          </Text>
        </View>
        <WeekBars days={data.days} />
      </View>

      <View
        style={[
          styles.footer,
          {
            borderTopColor: withAlpha(ink, 0.2),
            marginTop: spacing.md,
            paddingTop: spacing.md,
            gap: spacing.md,
          },
        ]}
      >
        <YourPart />
        <Text testID="did-its-week" style={[typography.caption, { color: soft }]}>
          {`${formatCount(data.week)} this week`}
        </Text>
      </View>
    </View>
  );
}

/** The bolt, "Did its today", and "Live" while changes arrive as they happen. */
function CardTitle({ live, bursts }: { live: boolean; bursts: number }) {
  const { colors, radii, spacing, typography } = useTheme();
  const ink = colors.onScrim;
  return (
    <View style={[styles.row, { gap: spacing.sm }]}>
      {/* A new key strikes the bolt again when others' "Did it"s arrive. */}
      <PracticeMark key={bursts} size={20} color={colors.accent} celebrate={bursts > 0} />
      <Text accessibilityRole="header" style={[typography.label, styles.fill, { color: ink }]}>
        Did its today
      </Text>
      {live ? (
        <View
          testID="did-its-live"
          accessible
          accessibilityLabel="Live: updates as people say Did it"
          style={[
            styles.row,
            styles.pill,
            {
              borderRadius: radii.pill,
              gap: spacing.xs,
              paddingHorizontal: spacing.sm,
              borderColor: withAlpha(ink, 0.35),
            },
          ]}
        >
          <View style={styles.dotBox}>
            {bursts > 0 ? (
              <Animated.View
                key={bursts}
                entering={PING}
                style={[styles.dot, styles.ring, { backgroundColor: colors.accent }]}
              />
            ) : null}
            <View style={[styles.dot, { backgroundColor: colors.accent }]} />
          </View>
          <Text style={[typography.caption, { color: ink }]}>Live</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Seven bars, oldest first; today's in orange. Heights follow the busiest day. */
function WeekBars({ days }: { days: DayTotal[] }) {
  const { colors, spacing, typography } = useTheme();
  const ink = colors.onScrim;
  const most = Math.max(1, ...days.map((d) => d.total));
  return (
    <View
      testID="did-its-week-bars"
      accessible
      accessibilityRole="image"
      accessibilityLabel={weekLabel(days)}
      style={[styles.bars, { gap: spacing.xs + spacing.xxs }]}
    >
      {days.map((d) => (
        <View key={d.day} style={[styles.barColumn, { gap: spacing.xs }]}>
          <View style={[styles.barTrack, { height: CHART_HEIGHT }]}>
            <Animated.View
              layout={LinearTransition.duration(ROLL_MS).reduceMotion(ReduceMotion.System)}
              style={[
                styles.bar,
                {
                  height: Math.max(4, Math.round((d.total / most) * CHART_HEIGHT)),
                  backgroundColor: d.isToday ? colors.accent : withAlpha(ink, d.total ? 0.42 : 0.2),
                },
              ]}
            />
          </View>
          <Text
            maxFontSizeMultiplier={1.3}
            style={[
              typography.caption,
              styles.dayLetter,
              { color: d.isToday ? ink : withAlpha(ink, 0.7) },
            ]}
          >
            {weekdayOf(d.day, 'narrow')}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * The reader's own part: "You're one of them" once their "Did it" is in today, otherwise "Add
 * yours", which opens today's study (its Practice section unlocks "Did it").
 */
function YourPart() {
  const { colors, radii, spacing, typography } = useTheme();
  const router = useRouter();
  const status = usePracticeStatus();
  const pages = useHomePages();
  const ink = colors.onScrim;
  if (status.data?.doneToday) {
    return (
      <View testID="did-its-yours" style={[styles.row, styles.fill, { gap: spacing.xs }]}>
        <Icon
          name={{ ios: 'checkmark.circle.fill', android: 'check_circle' }}
          size={18}
          tintColor={colors.accent}
          fallback={null}
        />
        <Text style={[typography.label, { color: ink }]}>You’re one of them</Text>
      </View>
    );
  }
  const todayStudy = pages.data?.find((p) => p.relativeDay === 0)?.study ?? null;
  if (status.data === undefined || todayStudy === null) return <View style={styles.fill} />;
  return (
    <View style={styles.fill}>
      <Pressable
        testID="did-its-add"
        accessibilityRole="button"
        accessibilityLabel="Add yours: open today’s study"
        onPress={() => router.push({ pathname: '/study/[id]', params: { id: todayStudy.id } })}
        hitSlop={8}
        style={({ pressed }) => [
          styles.pill,
          styles.add,
          {
            borderRadius: radii.pill,
            backgroundColor: colors.accent,
            borderColor: colors.accent,
            paddingHorizontal: spacing.lg,
            gap: spacing.xs,
            transform: [{ scale: pressed ? 0.97 : 1 }],
          },
        ]}
      >
        <PracticeMark size={16} color={colors.onAccent} />
        <Text style={[typography.label, { color: colors.onAccent }]}>Add yours</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: 'stretch', overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center' },
  fill: { flex: 1 },
  middle: { flexDirection: 'row', alignItems: 'flex-end' },
  numberRow: { flexDirection: 'row', alignItems: 'flex-start' },
  clip: { overflow: 'hidden', justifyContent: 'flex-end' },
  tabular: { fontVariant: ['tabular-nums'] },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pill: {
    minHeight: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  add: { flexDirection: 'row', minHeight: 44 },
  dotBox: { width: 8, height: 8, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  ring: { position: 'absolute' },
  bars: { flexDirection: 'row', alignItems: 'flex-end' },
  barColumn: { alignItems: 'center' },
  barTrack: { justifyContent: 'flex-end' },
  bar: { width: BAR_WIDTH, borderRadius: BAR_WIDTH / 2 },
  dayLetter: { textAlign: 'center', minWidth: BAR_WIDTH + 4 },
  skeleton: { height: 40, width: 96 },
  skeletonLine: { height: 14, width: '70%' },
});
