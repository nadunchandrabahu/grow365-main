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

import { EMPTY_ICONS, EmptyMark } from '@/components/EmptyMark';
import { Button } from '@/components/form/Button';
import { Icon } from '@/components/Icon';
import { Notice } from '@/components/Notice';
import { Segments, type Segment } from '@/components/Segments';
import { Seam } from '@/components/Seam';
import {
  useJournalFeed,
  type JournalFilter,
  type JournalItem,
  type SharedGroup,
} from '@/features/journal/api/journal';
import { useJournalView } from '@/features/journal/lib/journalView';
import { MyStudiesList } from '@/features/library/components/MyStudiesList';
import { PRACTICE_SYMBOL, PracticeMark } from '@/features/practice/components/PracticeMark';
import { deviceTimeZone, entryDay, type EntryDay } from '@/lib/dates';
import { isOfflineError } from '@/lib/errors';
import { specialName } from '@/lib/specials';
import { useTheme } from '@/theme';

type Row = {
  item: JournalItem;
  day: EntryDay;
  index: number;
  /**
   * The entries next to it are from the same day (2026-12-15): the margin rule runs on through
   * them unbroken and the day is written once, on the newest.
   */
  sameDayAbove: boolean;
  sameDayBelow: boolean;
};
type Section = { key: string; title: string; data: Row[] };

/** Items (newest first) → sections by month of the day they were written, in the phone's zone. */
export function groupByMonth(items: JournalItem[], timeZone: string | undefined): Section[] {
  const sections: Section[] = [];
  items.forEach((item, index) => {
    const day = entryDay(new Date(item.createdAt), timeZone);
    const last = sections.at(-1);
    const row = { item, day, index, sameDayAbove: false, sameDayBelow: false };
    const above = last?.data.at(-1);
    if (last && last.key === day.monthKey) {
      if (above && above.day.date === day.date) {
        above.sameDayBelow = true;
        row.sameDayAbove = true;
      }
      last.data.push(row);
    } else sections.push({ key: day.monthKey, title: day.monthLabel, data: [row] });
  });
  return sections;
}

/**
 * Where an "I did it" is showing (6.1o): "Shared with Psalms Group", "Shared with Psalms Group and
 * 2 more", or "Just for you" when no group sees it.
 */
export function sharedLine(groups: SharedGroup[]): string {
  const [first] = groups;
  if (!first) return 'Just for you';
  if (groups.length === 1) return `Shared with ${first.name}`;
  return `Shared with ${first.name} and ${groups.length - 1} more`;
}

/**
 * The Journal tab (task 3.2, SPEC §2, R7): the person's private entries, newest first, grouped by
 * month. Each entry reads like a notebook line: the day in the margin, a thin orange margin rule,
 * then the opening lines and the study it's about. Loading, empty, error and offline states; pull
 * to refresh; more pages load as the list nears its end. The second segment, My Studies
 * (task 3.3), lists the studies the person bookmarked or wrote about.
 *
 * 6.1o: every "I did it" the person saves is here too, shared or not. On the margin rule it gets a
 * bolt in an orange disc, and its words sit on a card that says where it's showing. Chips above
 * the list show all, only notes, or only "I did it"s.
 *
 * 6.1aj: the segment and the filter live in `useJournalView`, so Profile's "Put into practice"
 * can open the tab at Entries with only the "Did it"s showing.
 */
export type JournalSegment = 'entries' | 'library';

export function JournalScreen() {
  const { colors, spacing, typography } = useTheme();
  const router = useRouter();
  const segment = useJournalView((view) => view.segment);
  const filter = useJournalView((view) => view.filter);
  const setSegment = useJournalView((view) => view.setSegment);
  const setFilter = useJournalView((view) => view.setFilter);
  const journal = useJournalFeed(filter);
  const [refreshing, setRefreshing] = useState(false);
  const offline = journal.isError && isOfflineError(journal.error);

  const items = useMemo(() => journal.data?.pages.flat() ?? [], [journal.data]);
  const sections = useMemo(() => groupByMonth(items, deviceTimeZone()), [items]);

  const refresh = async () => {
    setRefreshing(true);
    await journal.refetch();
    setRefreshing(false);
  };
  const newEntry = () => router.push({ pathname: '/journal/[id]', params: { id: 'new' } });
  const open = (item: JournalItem) =>
    item.kind === 'practice'
      ? router.push({ pathname: '/journal/practice/[id]', params: { id: item.id } })
      : router.push({ pathname: '/journal/[id]', params: { id: item.id } });
  // The chips show once there's something to sort, and stay while a filter is on.
  const showFilters = filter !== 'all' || items.length > 0;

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
        {segment === 'entries' && showFilters ? (
          <Button testID="journal-new" label="New entry" onPress={newEntry} />
        ) : null}
      </View>
      <Segments segments={SEGMENTS} value={segment} onChange={setSegment} />

      {segment === 'library' ? (
        <MyStudiesList />
      ) : journal.data ? (
        <SectionList
          // A new filter starts at the top.
          key={filter}
          testID="journal-list"
          sections={sections}
          keyExtractor={(row) => `${row.item.kind}-${row.item.id}`}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={[
            styles.grow,
            { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl },
          ]}
          ListHeaderComponent={
            <View style={{ gap: spacing.md, paddingTop: spacing.md }}>
              {showFilters ? <FilterChips value={filter} onChange={setFilter} /> : null}
              {journal.isError ? (
                <Notice
                  text={
                    offline
                      ? 'You’re offline. Showing the entries loaded earlier.'
                      : 'We couldn’t refresh. Showing the entries loaded earlier.'
                  }
                />
              ) : null}
            </View>
          }
          renderSectionHeader={({ section }) => (
            <Text
              accessibilityRole="header"
              style={[
                typography.label,
                { color: colors.textMuted, marginTop: spacing.lg, marginBottom: spacing.sm },
              ]}
            >
              {section.title}
            </Text>
          )}
          // Between days, a bead on the margin rule and a fading line (2026-12-15); entries of one
          // day share an unbroken rule instead.
          ItemSeparatorComponent={({ trailingItem }: { trailingItem?: Row }) =>
            trailingItem && !trailingItem.sameDayAbove ? (
              <Seam testID="journal-seam" beadX={MARGIN + spacing.md + NODE / 2} />
            ) : null
          }
          renderItem={({ item: row }) =>
            row.item.kind === 'practice' ? (
              <PracticeRow row={row} onPress={() => open(row.item)} />
            ) : (
              <NoteRow row={row} onPress={() => open(row.item)} />
            )
          }
          ListEmptyComponent={
            filter === 'practice' ? (
              <EmptyPractice />
            ) : filter === 'note' ? (
              <EmptyNotes onWrite={newEntry} />
            ) : (
              <EmptyJournal onWrite={newEntry} />
            )
          }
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

const SEGMENTS: Segment<JournalSegment>[] = [
  { value: 'entries', label: 'Entries', testID: 'journal-segment-entries' },
  { value: 'library', label: 'My Studies', testID: 'journal-segment-library' },
];

const FILTERS: { value: JournalFilter; label: string; testID: string }[] = [
  { value: 'all', label: 'All', testID: 'journal-filter-all' },
  { value: 'note', label: 'Notes', testID: 'journal-filter-notes' },
  { value: 'practice', label: 'Did it', testID: 'journal-filter-did-it' },
];

/** All, Notes, I did it: small pills, the chosen one filled. Switching is instant (peers). */
function FilterChips({
  value,
  onChange,
}: {
  value: JournalFilter;
  onChange: (value: JournalFilter) => void;
}) {
  const { colors, radii, spacing, typography, minTouchTarget } = useTheme();
  return (
    <View accessibilityRole="radiogroup" style={[styles.chips, { gap: spacing.sm }]}>
      {FILTERS.map((option) => {
        const chosen = option.value === value;
        const ink = chosen ? colors.onPrimary : colors.text;
        return (
          <Pressable
            key={option.value}
            testID={option.testID}
            accessibilityRole="radio"
            accessibilityLabel={
              option.value === 'all'
                ? 'Show everything'
                : option.value === 'note'
                  ? 'Show only notes'
                  : 'Show only “Did it”s'
            }
            accessibilityState={{ checked: chosen }}
            onPress={() => onChange(option.value)}
            hitSlop={4}
            style={({ pressed }) => [
              styles.chip,
              {
                minHeight: minTouchTarget - spacing.md,
                gap: spacing.xs,
                paddingHorizontal: spacing.md,
                borderRadius: radii.pill,
                borderColor: chosen ? colors.primary : colors.outline,
                backgroundColor: chosen ? colors.primary : colors.surface,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            {option.value === 'practice' ? (
              <Icon
                name={PRACTICE_SYMBOL}
                size={13}
                tintColor={chosen ? colors.onPrimary : colors.iconAccent}
                fallback={null}
              />
            ) : null}
            <Text maxFontSizeMultiplier={1.4} style={[typography.label, { color: ink }]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The day in the margin, as in a notebook. */
function DayMargin({ day, hidden = false }: { day: EntryDay; hidden?: boolean }) {
  const { colors, typography } = useTheme();
  // Written once per day, on its newest entry; the others keep the space so the rule lines up.
  if (hidden) return <View style={styles.margin} />;
  return (
    <View style={styles.margin}>
      <Text style={[typography.title, { color: colors.heading }]}>{day.dayOfMonth}</Text>
      <Text style={[typography.caption, { color: colors.textMuted }]}>{day.weekdayShort}</Text>
    </View>
  );
}

/** The study's name for a line: its title, or the special's name, or "A study" once it's gone. */
function studyName(item: JournalItem): string | null {
  if (!item.study) return null;
  return (
    item.study.title ?? (item.study.specialLabel ? specialName(item.study.specialLabel) : null)
  );
}

/** Square ends where the rule runs on into a same-day entry, so the join doesn't show. */
function joinedEnds(row: Row) {
  return {
    borderTopLeftRadius: row.sameDayAbove ? 0 : 1,
    borderTopRightRadius: row.sameDayAbove ? 0 : 1,
    borderBottomLeftRadius: row.sameDayBelow ? 0 : 1,
    borderBottomRightRadius: row.sameDayBelow ? 0 : 1,
  };
}

function NoteRow({ row, onPress }: { row: Row; onPress: () => void }) {
  const { colors, spacing, typography } = useTheme();
  const { item, day, index } = row;
  const excerpt = item.body.trim().replace(/\s+/g, ' ');
  const title = studyName(item);
  return (
    <Pressable
      testID={`journal-entry-${index}`}
      accessibilityRole="button"
      accessibilityLabel={`Entry from ${day.full}${title ? `, about ${title}` : ''}`}
      accessibilityHint="Opens the entry"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { paddingVertical: spacing.md, gap: spacing.md, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <DayMargin day={day} hidden={row.sameDayAbove} />
      <View
        style={[
          styles.ruleColumn,
          {
            marginTop: row.sameDayAbove ? -spacing.md : 0,
            marginBottom: row.sameDayBelow ? -spacing.md : 0,
          },
        ]}
      >
        <View style={[styles.rule, joinedEnds(row), { backgroundColor: colors.accent }]} />
      </View>
      <View style={[styles.fill, { gap: spacing.xs }]}>
        <Text numberOfLines={3} style={[typography.body, { color: colors.text }]}>
          {excerpt}
        </Text>
        {item.study ? (
          <Text numberOfLines={1} style={[typography.caption, { color: colors.textAccent }]}>
            {title ?? 'A study'}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/**
 * An "I did it" (6.1o): the margin rule carries a bolt in an orange disc, and the words sit on a
 * card with what it was about and where it's showing.
 */
function PracticeRow({ row, onPress }: { row: Row; onPress: () => void }) {
  const { colors, radii, spacing, typography } = useTheme();
  const { item, day, index } = row;
  const excerpt = item.body.trim().replace(/\s+/g, ' ');
  const title = studyName(item);
  const shared = item.groups.length > 0;
  const where = sharedLine(item.groups);
  return (
    <Pressable
      testID={`journal-did-it-${index}`}
      accessibilityRole="button"
      accessibilityLabel={`“Did it” from ${day.full}${title ? `, about ${title}` : ''}. ${where}`}
      accessibilityHint="Opens it"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { paddingVertical: spacing.md, gap: spacing.md, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <DayMargin day={day} hidden={row.sameDayAbove} />
      <View
        style={[
          styles.ruleColumn,
          {
            marginTop: row.sameDayAbove ? -spacing.md : 0,
            marginBottom: row.sameDayBelow ? -spacing.md : 0,
          },
        ]}
      >
        {row.sameDayAbove ? (
          <View
            style={[
              styles.rule,
              styles.lead,
              { height: spacing.md - NODE_GAP, backgroundColor: colors.accent },
            ]}
          />
        ) : null}
        <View style={[styles.node, { backgroundColor: colors.accent }]}>
          <PracticeMark size={12} color={colors.onAccent} />
        </View>
        <View
          style={[styles.rule, styles.fill, joinedEnds(row), { backgroundColor: colors.accent }]}
        />
      </View>
      <View
        style={[
          styles.fill,
          styles.card,
          {
            gap: spacing.sm,
            padding: spacing.md,
            borderRadius: radii.lg,
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <Text style={[typography.label, { color: colors.textAccent }]}>Put into practice</Text>
        {/* The note is optional (2026-12-15): with no words, the study takes their place. */}
        <Text numberOfLines={4} style={[typography.body, { color: colors.text }]}>
          {excerpt || (title ?? 'A study')}
        </Text>
        {item.study && excerpt ? (
          <Text numberOfLines={1} style={[typography.caption, { color: colors.textMuted }]}>
            {title ?? 'A study'}
          </Text>
        ) : null}
        <View style={[styles.shared, { gap: spacing.xs }]}>
          <Icon
            name={shared ? GROUP_ICON : LOCK_ICON}
            size={14}
            tintColor={colors.icon}
            fallback={null}
          />
          <Text
            numberOfLines={1}
            style={[typography.caption, styles.fill, { color: colors.textMuted }]}
          >
            {where}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function EmptyJournal({ onWrite }: { onWrite: () => void }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View
      testID="journal-empty"
      style={[styles.fill, { paddingTop: spacing.xxl, gap: spacing.lg, maxWidth: 420 }]}
    >
      <EmptyMark icon={EMPTY_ICONS.journal} />
      <Text style={[typography.heading, { color: colors.heading }]}>A place to write it down</Text>
      <Text style={[typography.body, { color: colors.text }]}>
        Note what stood out in a study, a prayer, or a question to come back to. Each time you say
        “Did it”, it’s kept here too. Entries are private to you.
      </Text>
      <View style={styles.start}>
        <Button testID="journal-new-first" label="Write your first entry" onPress={onWrite} />
      </View>
    </View>
  );
}

function EmptyNotes({ onWrite }: { onWrite: () => void }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View testID="journal-empty-notes" style={{ paddingTop: spacing.xl, gap: spacing.lg }}>
      <Text style={[typography.heading, { color: colors.heading }]}>No notes yet</Text>
      <Text style={[typography.body, { color: colors.text }]}>
        Write down what stood out in a study, a prayer, or a question to come back to.
      </Text>
      <View style={styles.start}>
        <Button testID="journal-new-note" label="Write a note" onPress={onWrite} />
      </View>
    </View>
  );
}

function EmptyPractice() {
  const { colors, spacing, typography } = useTheme();
  return (
    <View testID="journal-empty-did-it" style={{ paddingTop: spacing.xl, gap: spacing.lg }}>
      <EmptyMark icon={PRACTICE_SYMBOL} />
      <Text style={[typography.heading, { color: colors.heading }]}>
        Nothing put into practice yet
      </Text>
      <Text style={[typography.body, { color: colors.text }]}>
        After you’ve spent time in a study’s Practice section, tap “Did it” and say how it went.
        It’s kept here, whether you share it with a group or not.
      </Text>
    </View>
  );
}

const GROUP_ICON = { ios: 'person.2.fill', android: 'group' } as const;
const LOCK_ICON = { ios: 'lock.fill', android: 'lock' } as const;

const NODE = 22;
/** The day margin's width: wide enough for "28" at large text sizes. */
const MARGIN = 52;
/** The space between an "I did it"'s disc and the rule. */
const NODE_GAP = 4;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  centeredText: { textAlign: 'center' },
  header: { flexDirection: 'row', alignItems: 'center' },
  start: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  // The day in the margin: wide enough for "28" at large text sizes.
  margin: { width: MARGIN, alignItems: 'center' },
  // The notebook's margin line, centred in a column wide enough for an "I did it"'s disc.
  ruleColumn: { width: NODE, alignItems: 'center' },
  rule: { width: 2, borderRadius: 1, flexGrow: 1 },
  node: {
    width: NODE,
    height: NODE,
    borderRadius: NODE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: NODE_GAP,
  },
  // The rule's short run into a disc from a same-day entry above (no flexGrow).
  lead: { flexGrow: 0, marginBottom: NODE_GAP, borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  card: { borderWidth: StyleSheet.hairlineWidth * 2 },
  shared: { flexDirection: 'row', alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
});
