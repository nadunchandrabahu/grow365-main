import { useFocusEffect, useRouter } from 'expo-router';
import { Icon } from '@/components/Icon';
import { useCallback, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { Notice } from '@/components/Notice';
import { Segments, type Segment } from '@/components/Segments';
import {
  useDiscoverGroups,
  useMyGroups,
  type Group,
  type GroupRole,
  type MyGroup,
} from '@/features/groups/api/groups';
import { useGroupUnread, useGroupUnreadLive, type GroupUnread } from '@/features/groups/api/unread';
import { GroupTile, GroupTileSkeleton } from '@/features/groups/components/GroupTile';
import { ICONS } from '@/features/groups/components/InfoList';
import { useDebouncedValue } from '@/features/groups/hooks/useDebouncedValue';
import { isOfflineError } from '@/lib/errors';
import { EMPTY_ICONS, EmptyMark } from '@/components/EmptyMark';
import type { RowIcon } from '@/components/InfoList';
import { useLargeText, useTheme } from '@/theme';

export type GroupsSegment = 'mine' | 'discover';

const SEGMENTS: Segment<GroupsSegment>[] = [
  { value: 'mine', label: 'My groups', testID: 'groups-segment-mine' },
  { value: 'discover', label: 'Discover', testID: 'groups-segment-discover' },
];

/** How long the search waits after the last keystroke before asking the server. */
export const SEARCH_DELAY_MS = 300;

/**
 * The Groups tab (task 4.2, SPEC §2, R5). My groups: the groups the person is in. Discover: every
 * group, largest first, with a search on name and description; a lock marks groups that ask for
 * a password. "New group" starts one. Loading, empty, error and offline states; pull to refresh.
 * The QR button beside it (task 6.1d) opens the scanner for a group's invite code.
 * Redesign (2026-12-03): both lists are grids of picture-led tiles, two across on a phone.
 */
export function GroupsScreen() {
  const { colors, spacing, typography } = useTheme();
  const largeText = useLargeText();
  const router = useRouter();
  const [segment, setSegment] = useState<GroupsSegment>('mine');
  const newGroup = () => router.push('/groups/new');
  const openGroup = (id: string) => router.push({ pathname: '/groups/[id]', params: { id } });

  return (
    <SafeAreaView
      testID="groups-screen"
      edges={['top', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <View
        testID="groups-header"
        style={[
          largeText ? styles.headerStacked : styles.header,
          { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, gap: spacing.md },
        ]}
      >
        {/* At large text sizes the buttons go under the title instead of squeezing it to
            "Grou / ps" (task 6.3). */}
        <View testID="groups-title" style={[!largeText && styles.fill, { gap: spacing.xxs }]}>
          <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
            Groups
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            Read the daily Bible study together.
          </Text>
        </View>
        <View testID="groups-actions" style={[styles.actionsRow, { gap: spacing.md }]}>
          <ScanButton onPress={() => router.push('/groups/scan')} />
          <Button testID="groups-new" label="New group" onPress={newGroup} />
        </View>
      </View>
      <Segments segments={SEGMENTS} value={segment} onChange={setSegment} />
      {segment === 'mine' ? (
        <MyGroupsList
          onOpen={openGroup}
          onDiscover={() => setSegment('discover')}
          onCreate={newGroup}
        />
      ) : (
        <DiscoverList onOpen={openGroup} onCreate={newGroup} />
      )}
    </SafeAreaView>
  );
}

/** Scan a group's QR code (task 6.1d): a round icon button, as tall as "New group". */
function ScanButton({ onPress }: { onPress: () => void }) {
  const { colors, minTouchTarget } = useTheme();
  return (
    <Pressable
      testID="groups-scan"
      accessibilityRole="button"
      accessibilityLabel="Scan a group’s QR code"
      onPress={onPress}
      style={({ pressed }) => [
        styles.scan,
        {
          width: minTouchTarget,
          height: minTouchTarget,
          borderRadius: minTouchTarget / 2,
          borderColor: colors.outline,
          backgroundColor: pressed ? colors.surface : colors.background,
        },
      ]}
    >
      <Icon name={ICONS.scan} size={22} tintColor={colors.icon} />
    </Pressable>
  );
}

function MyGroupsList({
  onOpen,
  onDiscover,
  onCreate,
}: {
  onOpen: (id: string) => void;
  onDiscover: () => void;
  onCreate: () => void;
}) {
  const mine = useMyGroups();
  // 6.1i: what's new in each group. Asked again whenever the list comes back into view (from a
  // group, another tab or another app) and live while it's on screen.
  const unread = useGroupUnread();
  const [focused, setFocused] = useState(false);
  const { refetch: refetchUnread } = unread;
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      void refetchUnread();
      return () => setFocused(false);
    }, [refetchUnread]),
  );
  useGroupUnreadLive(focused);
  const offline = mine.isError && isOfflineError(mine.error);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([mine.refetch(), unread.refetch()]);
    setRefreshing(false);
  };

  if (!mine.data) {
    return (
      <LoadState
        pending={mine.isPending}
        loadingLabel="Loading your groups"
        message={
          offline
            ? 'You’re offline. Connect to the internet to see your groups.'
            : 'We couldn’t load your groups.'
        }
        onRetry={() => void mine.refetch()}
        retryTestID="groups-mine-retry"
      />
    );
  }
  const invite = (
    <Empty
      testID="groups-mine-empty"
      title="Read along with others"
      body="Join a group to talk about each day’s study with people reading it too, or start one for your church, family or friends."
    >
      <Button testID="groups-find" label="Find a group" onPress={onDiscover} />
      <Button testID="groups-start" variant="secondary" label="Start a group" onPress={onCreate} />
    </Empty>
  );
  // Everyone is in Lou's updates (6.1l): while it's someone's only group, the invite to find or
  // start one stays under it.
  const onlyUpdates = mine.data.length > 0 && mine.data.every((group) => group.everyone);
  return (
    <GroupList<MyGroup>
      testID="groups-mine-list"
      rowPrefix="groups-mine"
      groups={mine.data}
      roleOf={(group) => group.role}
      unreadOf={(group) => unread.data?.[group.id] ?? null}
      onOpen={onOpen}
      notice={
        mine.isError
          ? offline
            ? 'You’re offline. Showing the groups loaded earlier.'
            : 'We couldn’t refresh. Showing the groups loaded earlier.'
          : null
      }
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      footer={onlyUpdates ? invite : null}
      empty={invite}
    />
  );
}

function DiscoverList({
  onOpen,
  onCreate,
}: {
  onOpen: (id: string) => void;
  onCreate: () => void;
}) {
  const { colors, spacing } = useTheme();
  const [search, setSearch] = useState('');
  const query = useDebouncedValue(search.trim(), SEARCH_DELAY_MS);
  const discover = useDiscoverGroups(query);
  const mine = useMyGroups();
  const offline = discover.isError && isOfflineError(discover.error);
  const [refreshing, setRefreshing] = useState(false);

  // The server leaves out the person's own groups (2026-12-04); a group joined since this page
  // loaded is dropped here too, until the refetch the join starts arrives.
  const groups = useMemo(() => {
    const joined = new Set((mine.data ?? []).map((group) => group.id));
    return (discover.data?.pages.flat() ?? []).filter((group) => !joined.has(group.id));
  }, [discover.data, mine.data]);
  // Lou's updates (6.1l) doesn't count: everyone's in it.
  const inSomeGroup = (mine.data ?? []).some((group) => !group.everyone);
  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([discover.refetch(), mine.refetch()]);
    setRefreshing(false);
  };

  return (
    <View style={styles.fill}>
      <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.md }}>
        <SearchBar value={search} onChange={setSearch} />
      </View>
      {discover.data ? (
        <GroupList<Group>
          testID="groups-discover-list"
          rowPrefix="groups-discover"
          groups={groups}
          roleOf={() => null}
          onOpen={onOpen}
          notice={
            discover.isError
              ? offline
                ? 'You’re offline. Showing the groups loaded earlier.'
                : 'We couldn’t refresh. Showing the groups loaded earlier.'
              : null
          }
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          onEndReached={() => {
            if (discover.hasNextPage && !discover.isFetchingNextPage) {
              void discover.fetchNextPage();
            }
          }}
          footer={
            discover.isFetchingNextPage ? (
              <ActivityIndicator
                accessibilityLabel="Loading more groups"
                color={colors.primary}
                style={{ marginTop: spacing.lg }}
              />
            ) : null
          }
          empty={
            query === '' ? (
              <Empty
                testID="groups-discover-empty"
                title={inSomeGroup ? 'No new groups to join' : 'No groups yet'}
                body={
                  inSomeGroup
                    ? 'You’re in every group so far. Start a new one and invite people to read with you.'
                    : 'Start the first one and invite people to read with you.'
                }
              >
                <Button testID="groups-start-first" label="Start a group" onPress={onCreate} />
              </Empty>
            ) : (
              <Empty
                testID="groups-discover-no-match"
                title={`No groups match “${query}”`}
                icon={EMPTY_ICONS.search}
                body={
                  inSomeGroup
                    ? 'Groups you’re in are under My groups. Or check the spelling, try a shorter word, or start a group with that name.'
                    : 'Check the spelling, try a shorter word, or start a group with that name.'
                }
              >
                <Button
                  testID="groups-start-match"
                  variant="secondary"
                  label="Start a group"
                  onPress={onCreate}
                />
              </Empty>
            )
          }
        />
      ) : (
        <LoadState
          pending={discover.isPending}
          loadingLabel="Loading groups"
          message={
            offline
              ? 'You’re offline. Connect to the internet to find groups.'
              : 'We couldn’t load the groups.'
          }
          onRetry={() => void discover.refetch()}
          retryTestID="groups-discover-retry"
        />
      )}
    </View>
  );
}

/**
 * Discover's search (redesign, 2026-12-03): one slim rounded field with a magnifier and, once
 * something is typed, a clear button. Its edge turns the primary colour while typing.
 */
function SearchBar({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const { colors, spacing, typography, minTouchTarget } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[
        styles.search,
        {
          minHeight: minTouchTarget,
          borderRadius: minTouchTarget / 2,
          paddingLeft: spacing.lg,
          gap: spacing.sm,
          backgroundColor: colors.surface,
          borderColor: focused ? colors.primary : colors.outline,
        },
      ]}
    >
      <Icon
        name={{ ios: 'magnifyingglass', android: 'search' }}
        size={20}
        tintColor={colors.textMuted}
      />
      <TextInput
        testID="groups-search"
        accessibilityLabel="Search groups"
        placeholder="Search groups by name or description"
        placeholderTextColor={colors.textMuted}
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        inputMode="search"
        maxFontSizeMultiplier={1.6}
        style={[typography.body, styles.searchInput, { color: colors.text }]}
      />
      {value !== '' ? (
        <Pressable
          testID="groups-search-clear"
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          onPress={() => onChange('')}
          hitSlop={8}
          style={({ pressed }) => [
            styles.searchClear,
            { width: minTouchTarget, height: minTouchTarget, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Icon
            name={{ ios: 'xmark.circle.fill', android: 'cancel' }}
            size={20}
            tintColor={colors.textMuted}
          />
        </Pressable>
      ) : (
        <View style={{ width: spacing.sm }} />
      )}
    </View>
  );
}

/** Tiles across: two on a phone, three on a wide screen (tablet, landscape). */
function useGrid() {
  const { spacing } = useTheme();
  const { width } = useWindowDimensions();
  const gap = spacing.md;
  const columns = width >= 720 ? 3 : 2;
  const tileWidth = Math.floor((width - spacing.xl * 2 - gap * (columns - 1)) / columns);
  return { columns, tileWidth, gap };
}

function GroupList<T extends Group>({
  testID,
  rowPrefix,
  groups,
  roleOf,
  unreadOf,
  onOpen,
  notice,
  refreshing,
  onRefresh,
  onEndReached,
  footer,
  empty,
}: {
  testID: string;
  rowPrefix: string;
  groups: T[];
  roleOf: (group: T) => GroupRole | null;
  /** New posts per group (My groups only, 6.1i). */
  unreadOf?: (group: T) => GroupUnread | null;
  onOpen: (id: string) => void;
  notice: string | null;
  refreshing: boolean;
  onRefresh: () => void;
  onEndReached?: () => void;
  footer?: ReactElement | null;
  empty: ReactElement;
}) {
  const { colors, spacing } = useTheme();
  const { columns, tileWidth, gap } = useGrid();
  return (
    <FlatList
      testID={testID}
      // A new column count needs a new list (FlatList can't change it in place).
      key={`grid-${columns}`}
      numColumns={columns}
      columnWrapperStyle={{ gap }}
      data={groups}
      keyExtractor={(group) => group.id}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[
        styles.grow,
        { paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.xxl },
      ]}
      ListHeaderComponent={
        notice ? <Notice style={{ marginVertical: spacing.sm }} text={notice} /> : undefined
      }
      renderItem={({ item, index }) => (
        <GroupTile
          group={item}
          testID={`${rowPrefix}-${index}`}
          role={roleOf(item)}
          unread={unreadOf?.(item) ?? null}
          index={index}
          width={tileWidth}
          onPress={() => onOpen(item.id)}
        />
      )}
      ItemSeparatorComponent={() => <View style={{ height: gap }} />}
      ListEmptyComponent={empty}
      onEndReachedThreshold={0.5}
      onEndReached={onEndReached}
      ListFooterComponent={footer ?? undefined}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.primary}
          colors={[colors.primary]}
          progressBackgroundColor={colors.surface}
        />
      }
    />
  );
}

function LoadState({
  pending,
  loadingLabel,
  message,
  onRetry,
  retryTestID,
}: {
  pending: boolean;
  loadingLabel: string;
  message: string;
  onRetry: () => void;
  retryTestID: string;
}) {
  const { colors, spacing, typography } = useTheme();
  const { tileWidth, gap, columns } = useGrid();
  if (pending) {
    // The grid's shape while it loads: two rows of quiet tiles.
    return (
      <View
        accessible
        accessibilityLabel={loadingLabel}
        style={[
          styles.fill,
          styles.skeleton,
          { gap, paddingHorizontal: spacing.xl, paddingTop: spacing.md },
        ]}
      >
        {Array.from({ length: columns * 2 }, (_, i) => (
          <GroupTileSkeleton key={i} width={tileWidth} />
        ))}
      </View>
    );
  }
  return (
    <View style={[styles.fill, styles.centered, { padding: spacing.xl, gap: spacing.lg }]}>
      <Text
        accessibilityRole="alert"
        style={[typography.body, styles.centeredText, { color: colors.text }]}
      >
        {message}
      </Text>
      <Button testID={retryTestID} variant="secondary" label="Try again" onPress={onRetry} />
    </View>
  );
}

function Empty({
  testID,
  title,
  body,
  icon = EMPTY_ICONS.groups,
  children,
}: {
  testID: string;
  title: string;
  body: string;
  icon?: RowIcon;
  children: ReactNode;
}) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View testID={testID} style={{ paddingTop: spacing.xxl, gap: spacing.lg, maxWidth: 420 }}>
      <EmptyMark icon={icon} />
      <Text style={[typography.heading, { color: colors.heading }]}>{title}</Text>
      <Text style={[typography.body, { color: colors.text }]}>{body}</Text>
      <View style={[styles.actions, { gap: spacing.md }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  centeredText: { textAlign: 'center' },
  header: { flexDirection: 'row', alignItems: 'center' },
  headerStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  actionsRow: { flexDirection: 'row', alignItems: 'center' },
  scan: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  search: { flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  searchInput: { flex: 1, paddingVertical: 0 },
  searchClear: { alignItems: 'center', justifyContent: 'center' },
  skeleton: { flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
});
