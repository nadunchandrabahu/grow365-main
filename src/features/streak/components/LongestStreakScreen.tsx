import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HeroHeader, useHeroScroll } from '@/components/BrandHero';
import { Button } from '@/components/form/Button';
import {
  type Streak,
  type StreakDay,
  useLongestStreakDays,
  useStreak,
} from '@/features/streak/api/streak';
import { useStreakToday } from '@/features/streak/components/StreakScreen';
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
  isRecordLive,
  milestoneLabel,
  recordChallenge,
  relativeDayName,
  streakUnit,
} from '@/features/streak/lib/streakJourney';
import { STREAK_HREF } from '@/features/streak/routes';
import { formatDateSpan, formatStudyDate } from '@/lib/dates';
import { isOfflineError } from '@/lib/errors';
import { useTheme } from '@/theme';

/**
 * The longest-streak page (6.1aj, the human's request, 2026-12-17), from "Longest streak" on
 * Profile and from the streak page. The record on the brand hero, with a trophy and the dates it
 * ran; then what it means today: while the record is the streak still going, each day read adds
 * to it ("Still going"); otherwise how far the current streak is from matching and beating it,
 * as a bar. Then the way to the current streak, and the studies of the record, newest first, on
 * the same vine of leaves as the streak page. Pull to refresh; loading, error, offline and empty
 * states keep the hero.
 */
export function LongestStreakScreen() {
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const streak = useStreak();
  const days = useLongestStreakDays();
  const { home, today, yesterday, todayStudy } = useStreakToday();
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
  const list = days.data ?? [];
  const count = list.length;
  const newest = list[0]?.date;
  const oldest = list[count - 1]?.date;
  const longest = state?.longest ?? null;
  const live = state ? isRecordLive(state) : false;
  const label =
    longest === null
      ? 'Your longest streak'
      : longest === 0
        ? 'Your longest streak: none yet'
        : `Your longest streak: ${longest} ${streakUnit(longest)}`;

  return (
    <View testID="longest-screen" style={[styles.fill, { backgroundColor: colors.background }]}>
      <HeroHeader solid={solid} />
      <FlatList
        testID="longest-list"
        data={ready ? list : []}
        keyExtractor={(day: StreakDay) => day.date}
        onScroll={onScroll}
        scrollEventThrottle={32}
        bounces={false}
        overScrollMode="never"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: spacing.xxl + insets.bottom }}
        refreshControl={
          <RefreshControl
            testID="longest-refresh"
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
              testID="longest-hero"
              numberTestID="longest-number"
              value={longest}
              unit={longest === null ? ' ' : streakUnit(longest)}
              label={label}
              lit={(longest ?? 0) > 0}
              mark="record"
              title="Your longest streak"
              note={ready && newest && oldest ? formatDateSpan(oldest, newest) : null}
              badge={live ? { testID: 'longest-live', text: 'Still going' } : null}
            />
            <HeroPanel>
              {ready && state ? (
                <>
                  <Challenge
                    state={state}
                    todayStudyId={todayStudy?.id ?? null}
                    onOpen={openStudy}
                  />
                  {state.longest > 0 ? (
                    <StatLink
                      testID="longest-see-current"
                      mark="leaf"
                      title="Your current streak"
                      value={state.current === 0 ? 'Not started' : milestoneLabel(state.current)}
                      hint="Opens your streak"
                      // Back to the streak page when it's underneath, else in place of this page.
                      onPress={() => router.dismissTo(STREAK_HREF)}
                    />
                  ) : null}
                  <VineHeading
                    title="The studies in your longest streak"
                    caption={
                      count === 0
                        ? null
                        : count === 1
                          ? 'One leaf, for the day you read.'
                          : `${count} leaves, one for each day you read.`
                    }
                  />
                </>
              ) : failed ? (
                <LoadError
                  testIDPrefix="longest"
                  what="your longest streak"
                  offline={isOfflineError(error)}
                  onRetry={() => {
                    void streak.refetch();
                    void days.refetch();
                  }}
                />
              ) : (
                <ActivityIndicator
                  testID="longest-loading"
                  accessibilityLabel="Loading your longest streak"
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
              testID="longest-empty"
              text="Your longest streak grows here, one leaf for each day you read in a row."
            />
          ) : undefined
        }
        renderItem={({ item, index }: { item: StreakDay; index: number }) => (
          <DayLeaf
            testIDPrefix="longest"
            day={item}
            dayNumber={count - index}
            first={index === 0}
            last={index === count - 1}
            dayName={relativeDayName(item.date, today, yesterday)}
            onOpen={openStudy}
          />
        )}
        ListFooterComponent={
          ready && newest && oldest ? (
            <VineRoot
              testID="longest-started"
              text={
                live
                  ? `It began on ${formatStudyDate(oldest)}. Keep it growing.`
                  : `It ran from ${formatStudyDate(oldest)} to ${formatStudyDate(newest)}.`
              }
            />
          ) : undefined
        }
      />
    </View>
  );
}

/**
 * What the record means today. Still going: each day read adds to it. Otherwise the current
 * streak against the record, as a bar, and how many more days match and beat it.
 */
function Challenge({
  state,
  todayStudyId,
  onOpen,
}: {
  state: Streak;
  todayStudyId: string | null;
  onOpen: OpenStudy;
}) {
  const { colors, spacing, typography } = useTheme();
  const live = isRecordLive(state);
  const chasing = !live && state.longest > 0 && state.current > 0;
  return (
    <View style={{ gap: spacing.md }}>
      {chasing ? (
        <PanelCard
          testID="longest-chase"
          accessibilityLabel={`Your current streak: ${milestoneLabel(state.current)} of ${milestoneLabel(state.longest)}.`}
        >
          <View style={[styles.row, styles.wrap]}>
            <Text style={[typography.label, styles.fill, { color: colors.textMuted }]}>
              Catching up
            </Text>
            <Text style={[typography.heading, { color: colors.heading }]}>
              {`${state.current} of ${state.longest}`}
            </Text>
          </View>
          <FillBar testID="longest-chase-fill" progress={state.current / state.longest} />
        </PanelCard>
      ) : null}
      <Text testID="longest-challenge" style={[typography.body, { color: colors.text }]}>
        {recordChallenge(state)}
      </Text>
      {!state.todayCompleted && todayStudyId ? (
        <Button
          testID="longest-read-today"
          label="Read today’s study"
          onPress={() => onOpen(todayStudyId)}
        />
      ) : null}
    </View>
  );
}
