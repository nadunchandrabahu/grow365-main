import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { useJournalEntries, type JournalEntry } from '@/features/journal/api/journal';
import { MyStudiesList } from '@/features/library/components/MyStudiesList';
import { deviceTimeZone, entryDay, type EntryDay } from '@/lib/dates';
import { isOfflineError } from '@/lib/errors';
import { fontFamilies, useTheme } from '@/theme';

type Row = { entry: JournalEntry; day: EntryDay; index: number };
type Section = { key: string; title: string; data: Row[] };

/** Entries (newest first) → sections by month of the day they were written, in the phone's zone. */
export function groupByMonth(entries: JournalEntry[], timeZone: string | undefined): Section[] {
  const sections: Section[] = [];
  entries.forEach((entry, index) => {
    const day = entryDay(new Date(entry.createdAt), timeZone);
    const last = sections.at(-1);
    if (last && last.key === day.monthKey) last.data.push({ entry, day, index });
    else sections.push({ key: day.monthKey, title: day.monthLabel, data: [{ entry, day, index }] });
  });
  return sections;
}

/**
 * The Journal tab (task 3.2, SPEC §2, R7): the person's private entries, newest first, grouped by
 * month. Each entry reads like a notebook line: the day in the margin, a thin orange margin rule,
 * then the opening lines and the study it's about. Loading, empty, error and offline states; pull
 * to refresh; more pages load as the list nears its end. The second segment, My Studies
 * (task 3.3), lists the studies the person bookmarked or wrote about.
 */
export type JournalSegment = 'entries' | 'library';

export function JournalScreen() {
  const { colors, spacing, typography } = useTheme();
  const router = useRouter();
  const journal = useJournalEntries();
  const [segment, setSegment] = useState<JournalSegment>('entries');
  const [refreshing, setRefreshing] = useState(false);
  const offline = journal.isError && isOfflineError(journal.error);

  const entries = useMemo(() => journal.data?.pages.flat() ?? [], [journal.data]);
  const sections = useMemo(() => groupByMonth(entries, deviceTimeZone()), [entries]);

  const refresh = async () => {
    setRefreshing(true);
    await journal.refetch();
    setRefreshing(false);
  };
  const newEntry = () => router.push({ pathname: '/journal/[id]', params: { id: 'new' } });

  return (
    <SafeAreaView
      testID="journal-screen"
      edges={['top', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <View
        style={[
          styles.header,
          { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, gap: spacing.md },
        ]}
      >
        <View style={[styles.fill, { gap: spacing.xxs }]}>
          <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
            Journal
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            Only you can see your journal.
          </Text>
        </View>
        {segment === 'entries' && entries.length > 0 ? (
          <Button testID="journal-new" label="New entry" onPress={newEntry} />
        ) : null}
      </View>
      <Segments value={segment} onChange={setSegment} />

      {segment === 'library' ? (
        <MyStudiesList />
      ) : journal.data ? (
        <SectionList
          testID="journal-list"
          sections={sections}
          keyExtractor={(row) => row.entry.id}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={[
            styles.grow,
            { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl },
          ]}
          ListHeaderComponent={
            journal.isError ? (
              <Notice
                text={
                  offline
                    ? 'You’re offline. Showing the entries loaded earlier.'
                    : 'We couldn’t refresh. Showing the entries loaded earlier.'
                }
              />
            ) : undefined
          }
          renderSectionHeader={({ section }) => (
            <Text
              accessibilityRole="header"
              style={[
                typography.label,
                { color: colors.textMuted, marginTop: spacing.xl, marginBottom: spacing.sm },
              ]}
            >
              {section.title}
            </Text>
          )}
          renderItem={({ item }) => (
            <EntryRow
              row={item}
              onPress={() =>
                router.push({ pathname: '/journal/[id]', params: { id: item.entry.id } })
              }
            />
          )}
          ListEmptyComponent={<EmptyJournal onWrite={newEntry} />}
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (journal.hasNextPage && !journal.isFetchingNextPage) void journal.fetchNextPage();
          }}
          ListFooterComponent={
            journal.isFetchingNextPage ? (
              <ActivityIndicator
                accessibilityLabel="Loading more entries"
                color={colors.primary}
                style={{ marginTop: spacing.lg }}
              />
            ) : undefined
          }
          refreshControl={
            <RefreshControl
              testID="journal-refresh"
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor={colors.primary}
              colors={[colors.primary]}
              progressBackgroundColor={colors.surface}
            />
          }
        />
      ) : journal.isPending ? (
        <View
          accessible
          accessibilityLabel="Loading your journal"
          style={[styles.fill, styles.centered]}
        >
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <View style={[styles.fill, styles.centered, { padding: spacing.xl, gap: spacing.lg }]}>
          <Text
            accessibilityRole="alert"
            style={[typography.body, styles.centeredText, { color: colors.text }]}
          >
            {offline
              ? 'You’re offline. Connect to the internet to see your journal.'
              : 'We couldn’t load your journal.'}
          </Text>
          <Button
            testID="journal-retry"
            variant="secondary"
            label="Try again"
            onPress={() => void journal.refetch()}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const SEGMENTS: { value: JournalSegment; label: string; testID: string }[] = [
  { value: 'entries', label: 'Entries', testID: 'journal-segment-entries' },
  { value: 'library', label: 'My Studies', testID: 'journal-segment-library' },
];

/**
 * Entries | My Studies. Peers, so switching is instant (no slide); the selected one is marked by
 * weight, colour and an underline, not colour alone.
 */
function Segments({
  value,
  onChange,
}: {
  value: JournalSegment;
  onChange: (value: JournalSegment) => void;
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
      {SEGMENTS.map((segment) => {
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
                // Same size either way, so the two sit on one baseline; weight marks the choice.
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

function EntryRow({ row, onPress }: { row: Row; onPress: () => void }) {
  const { colors, spacing, typography } = useTheme();
  const { entry, day, index } = row;
  const excerpt = entry.body.trim().replace(/\s+/g, ' ');
  const studyTitle = entry.study?.title ?? null;
  return (
    <Pressable
      testID={`journal-entry-${index}`}
      accessibilityRole="button"
      accessibilityLabel={`Entry from ${day.full}${studyTitle ? `, about ${studyTitle}` : ''}`}
      accessibilityHint="Opens the entry"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { paddingVertical: spacing.md, gap: spacing.md, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <View style={styles.margin}>
        <Text style={[typography.title, { color: colors.heading }]}>{day.dayOfMonth}</Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>{day.weekdayShort}</Text>
      </View>
      <View style={[styles.rule, { backgroundColor: colors.accent }]} />
      <View style={[styles.fill, { gap: spacing.xs }]}>
        <Text numberOfLines={3} style={[typography.body, { color: colors.text }]}>
          {excerpt}
        </Text>
        {entry.study ? (
          <Text numberOfLines={1} style={[typography.caption, { color: colors.textAccent }]}>
            {studyTitle ?? 'A study'}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

function EmptyJournal({ onWrite }: { onWrite: () => void }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View
      testID="journal-empty"
      style={[styles.fill, { paddingTop: spacing.xxxl, gap: spacing.lg, maxWidth: 420 }]}
    >
      <View style={[styles.emptyRule, { backgroundColor: colors.accent }]} />
      <Text style={[typography.heading, { color: colors.heading }]}>A place to write it down</Text>
      <Text style={[typography.body, { color: colors.text }]}>
        Note what stood out in a study, a prayer, or a question to come back to. Entries are private
        to you.
      </Text>
      <View style={styles.start}>
        <Button testID="journal-new-first" label="Write your first entry" onPress={onWrite} />
      </View>
    </View>
  );
}

function Notice({ text }: { text: string }) {
  const { colors, spacing, radii, typography } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{
        marginTop: spacing.md,
        padding: spacing.md,
        borderRadius: radii.md,
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderWidth: StyleSheet.hairlineWidth,
      }}
    >
      <Text style={[typography.caption, { color: colors.text }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  centeredText: { textAlign: 'center' },
  header: { flexDirection: 'row', alignItems: 'center' },
  start: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  // The day in the margin: wide enough for "28" at large text sizes.
  margin: { width: 52, alignItems: 'center' },
  // The notebook's margin line.
  rule: { width: 2, borderRadius: 1 },
  emptyRule: { width: 40, height: 3, borderRadius: 2 },
  segments: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  segment: { justifyContent: 'flex-end' },
  segmentMark: { height: 2, borderRadius: 1, marginTop: 10 },
});
