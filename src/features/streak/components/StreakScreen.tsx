import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HeroHeader, useHeroScroll } from '@/components/BrandHero';
import { Button } from '@/components/form/Button';
import { useHomePages } from '@/features/home/api/homeStudies';
import { type StreakDay, useStreak, useStreakDays } from '@/features/streak/api/streak';
import {
  DayLeaf,
  EmptyVine,
  FillBar,
  HeroPanel,
  LoadError,
  type OpenStudy,
  PanelCard,
  StatLink,
  StreakHero,
  streakStyles as styles,
  VineHeading,
  VineRoot,
} from '@/features/streak/components/StreakParts';
import {
  isMilestone,
  milestoneLabel,
  milestoneLine,
  milestoneProgress,
  nextMilestone,
  recordLine,
  relativeDayName,
  streakEncouragement,
  streakUnit,
} from '@/features/streak/lib/streakJourney';
import { LONGEST_STREAK_HREF } from '@/features/streak/routes';
import { addDays, deviceTimeZone, formatStudyDate, localDate, now } from '@/lib/dates';
import { isOfflineError } from '@/lib/errors';
import { useTheme, withAlpha } from '@/theme';

/** Today and yesterday, from Home's pages (the server's days), else the phone's own. */
export function useStreakToday() {
  const home = useHomePages();
  const todayPage = home.data?.find((page) => page.relativeDay === 0);
  const today = todayPage?.date ?? localDate(now(), deviceTimeZone());
  return {
    home,
    today,
    yesterday: addDays(today, -1),
    todayStudy: todayPage?.study ?? null,
    yesterdayStudy: home.data?.find((page) => page.relativeDay === -1)?.study ?? null,
  };
}

/**
 * The streak page (6.1ai, the human's request, 2026-12-17), from the streak on Home's bar and on
 * Profile. It shows how many days in a row the person has read (R4) on the brand hero, what keeps
 * it going today, how far it is to the next milestone, the way to the longest streak (6.1aj), and
 * the studies that make up the streak, newest first, as a vine of leaves. Today's study, while
 * it's still to read, waits at the top of the vine as the next leaf. Older studies open when the
 * reader allows them (R1, R2); the rest are listed without a way in. Pull to refresh; loading,
 * error and offline states keep the hero.
 */
export function StreakScreen() {
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const streak = useStreak();
  const days = useStreakDays();
  const { home, today, yesterday, todayStudy, yesterdayStudy } = useStreakToday();
  const { solid, onScroll } = useHeroScroll();
  const [refreshing, setRefreshing] = useState(false);
  const openStudy: OpenStudy = (id) => router.push({ pathname: '/study/[id]', params: { id } });

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([streak.refetch(), days.refetch(), home.refetch()]);
    setRefreshing(false);
  };

  const ready = streak.data !== undefined && days.data !== undefined;
  const failed = !ready && (streak.isError || days.isError);
  const error = streak.error ?? days.error;
  const state = streak.data;
  const count = days.data?.length ?? 0;
  // Today's study still to read: it waits at the top of the vine.
  const upNext = state && !state.todayCompleted && todayStudy ? todayStudy : null;
  const current = state?.current ?? null;
  const label =
    current === null
      ? 'Your streak'
      : current === 0
        ? 'Your streak: no streak yet'
        : `Your streak: ${current} ${streakUnit(current)}`;

  return (
    <View testID="streak-screen" style={[styles.fill, { backgroundColor: colors.background }]}>
      <HeroHeader solid={solid} />
      <FlatList
        testID="streak-list"
        data={ready ? days.data : []}
        keyExtractor={(day: StreakDay) => day.date}
        onScroll={onScroll}
        scrollEventThrottle={32}
        bounces={false}
        overScrollMode="never"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: spacing.xxl + insets.bottom }}
        refreshControl={
          <RefreshControl
            testID="streak-refresh"
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        }
        ListHeaderComponent={
          <>
            <StreakHero
              testID="streak-hero"
              numberTestID="streak-number"
              value={current}
              unit={current === null ? 'Your streak' : streakUnit(current)}
              label={label}
              lit={(state?.todayCompleted ?? false) && (current ?? 0) > 0}
              mark="leaf"
              badge={
                current !== null && isMilestone(current)
                  ? {
                      testID: 'streak-milestone-reached',
                      text: `You reached ${milestoneLabel(current)}`,
                    }
                  : null
              }
            />
            <HeroPanel>
              {ready && state ? (
                <>
                  <NextStep
                    current={state.current}
                    longest={state.longest}
                    todayCompleted={state.todayCompleted}
                    todayStudyId={todayStudy?.id ?? null}
                    yesterdayStudyId={yesterdayStudy?.id ?? null}
                    onOpen={openStudy}
                  />
                  <View style={{ gap: spacing.md }}>
                    <Milestone
                      current={state.current}
                      longest={state.longest}
                      todayCompleted={state.todayCompleted}
                    />
                    {state.longest > 0 ? (
                      <StatLink
                        testID="streak-see-longest"
                        mark="record"
                        title="Your longest streak"
                        value={milestoneLabel(state.longest)}
                        hint="Opens your longest streak"
                        onPress={() => router.push(LONGEST_STREAK_HREF)}
                      />
                    ) : null}
                  </View>
                  <VineHeading
                    title="The studies in your streak"
                    caption={
                      state.current === 0
                        ? null
                        : state.current === 1
                          ? 'One leaf so far. Each day you read adds another.'
                          : `${state.current} leaves, one for each day you read.`
                    }
                  />
                  {upNext ? (
                    <UpNextLeaf
                      title={upNext.title}
                      current={state.current}
                      hasDays={count > 0}
                      onOpen={() => openStudy(upNext.id)}
                    />
                  ) : null}
                </>
              ) : failed ? (
                <LoadError
                  testIDPrefix="streak"
                  what="your streak"
                  offline={isOfflineError(error)}
                  onRetry={() => {
                    void streak.refetch();
                    void days.refetch();
                  }}
                />
              ) : (
                <ActivityIndicator
                  testID="streak-loading"
                  accessibilityLabel="Loading your streak"
                  color={colors.primary}
                  style={{ marginTop: spacing.xl }}
                />
              )}
            </HeroPanel>
          </>
        }
        ListEmptyComponent={
          ready ? (
            <EmptyVine
              testID="streak-empty"
              text="Each day you read, its study grows here as a new leaf."
            />
          ) : undefined
        }
        renderItem={({ item, index }: { item: StreakDay; index: number }) => (
          <DayLeaf
            testIDPrefix="streak"
            day={item}
            dayNumber={count - index}
            first={index === 0 && !upNext}
            last={index === count - 1}
            dayName={relativeDayName(item.date, today, yesterday)}
            onOpen={openStudy}
          />
        )}
        ListFooterComponent={
          ready && days.data && days.data.length > 0 ? (
            <VineRoot
              testID="streak-started"
              text={`It began on ${formatStudyDate(days.data[days.data.length - 1]?.date ?? today)}. Keep it growing.`}
            />
          ) : undefined
        }
      />
    </View>
  );
}

/**
 * What to do now: the encouragement, and the study that keeps the streak going. With no streak,
 * yesterday wasn't read, and reading it today still counts for yesterday (R4), so it's offered too.
 */
function NextStep({
  current,
  longest,
  todayCompleted,
  todayStudyId,
  yesterdayStudyId,
  onOpen,
}: {
  current: number;
  longest: number;
  todayCompleted: boolean;
  todayStudyId: string | null;
  yesterdayStudyId: string | null;
  onOpen: OpenStudy;
}) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View style={{ gap: spacing.md }}>
      <Text testID="streak-encouragement" style={[typography.body, { color: colors.text }]}>
        {streakEncouragement({ current, longest, todayCompleted })}
      </Text>
      {!todayCompleted && todayStudyId ? (
        <Button
          testID="streak-read-today"
          label="Read today’s study"
          onPress={() => onOpen(todayStudyId)}
        />
      ) : null}
      {current === 0 && yesterdayStudyId ? (
        <View style={{ gap: spacing.xs }}>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            Missed yesterday? Its study still counts for yesterday if you read it today.
          </Text>
          <Button
            testID="streak-read-yesterday"
            variant="secondary"
            label="Read yesterday’s study"
            onPress={() => onOpen(yesterdayStudyId)}
          />
        </View>
      ) : null}
    </View>
  );
}

/** How far to the next milestone, as a filling bar, and the record. */
function Milestone({
  current,
  longest,
  todayCompleted,
}: {
  current: number;
  longest: number;
  todayCompleted: boolean;
}) {
  const { colors, typography } = useTheme();
  const record = recordLine({ current, longest, todayCompleted });
  const target = nextMilestone(current);
  return (
    <PanelCard
      testID="streak-milestone"
      accessibilityLabel={`Next milestone: ${milestoneLabel(target)}. ${milestoneLine(current)}${record ? ` ${record}` : ''}`}
    >
      <View style={[styles.row, styles.wrap]}>
        <Text style={[typography.label, styles.fill, { color: colors.textMuted }]}>
          Next milestone
        </Text>
        <Text style={[typography.heading, { color: colors.heading }]}>
          {milestoneLabel(target)}
        </Text>
      </View>
      <FillBar testID="streak-milestone-fill" progress={milestoneProgress(current)} />
      <Text style={[typography.body, { color: colors.text }]}>{milestoneLine(current)}</Text>
      {record ? (
        <Text testID="streak-record" style={[typography.caption, { color: colors.textMuted }]}>
          {record}
        </Text>
      ) : null}
    </PanelCard>
  );
}

/** Today's study while it's still to read: the next leaf, drawn as a dashed bud. */
function UpNextLeaf({
  title,
  current,
  hasDays,
  onOpen,
}: {
  title: string;
  current: number;
  hasDays: boolean;
  onOpen: () => void;
}) {
  const { colors, spacing, radii, typography } = useTheme();
  return (
    // Over the panel's bottom padding, so the vine runs on unbroken into the first leaf.
    <View style={[styles.row, styles.stretch, { marginBottom: -spacing.lg }]}>
      <View style={[styles.rail, { marginRight: spacing.md }]}>
        <View style={{ height: spacing.lg }} />
        <View style={[styles.node, styles.bud, { borderColor: colors.accent }]} />
        {hasDays ? (
          <View style={[styles.line, styles.fill, { backgroundColor: colors.accent }]} />
        ) : null}
      </View>
      <Pressable
        testID="streak-up-next"
        accessibilityRole="link"
        accessibilityLabel={`Today, not read yet: ${title}. Read it to make it ${milestoneLabel(current + 1)}.`}
        onPress={onOpen}
        style={({ pressed }) => [
          styles.card,
          styles.fill,
          {
            marginBottom: spacing.md,
            padding: spacing.md,
            gap: spacing.xxs,
            borderRadius: radii.lg,
            borderStyle: 'dashed',
            borderColor: colors.accent,
            backgroundColor: pressed
              ? withAlpha(colors.accent, 0.12)
              : withAlpha(colors.accent, 0.06),
          },
        ]}
      >
        <Text style={[typography.label, { color: colors.textAccent }]}>Today, still to read</Text>
        <Text numberOfLines={2} style={[typography.body, { color: colors.text }]}>
          {title}
        </Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {`Read it to make it ${milestoneLabel(current + 1)}.`}
        </Text>
      </Pressable>
    </View>
  );
}
