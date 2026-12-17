import { Image } from 'expo-image';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { Icon } from '@/components/Icon';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cubicBezier,
  LinearTransition,
  ReduceMotion,
  useAnimatedScrollHandler,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { Notice } from '@/components/Notice';
import { PillButton } from '@/components/PillButton';
import { useVideoStore } from '@/features/links/lib/videoStore';
import {
  mergeFeed,
  readTodayLabel,
  useGroupFeed,
  useGroupFeedLive,
  useGroupMembers,
  useGroupToday,
  useSetPrayed,
  type GroupMember,
  type GroupPost,
  type GroupToday,
  type PostKind,
  type Thread,
} from '@/features/groups/api/discussion';
import {
  GROUP_LIMITS,
  memberCountLabel,
  useMayPostUpdates,
  useUserId,
  type Group,
  type GroupRole,
} from '@/features/groups/api/groups';
import {
  useGroupReadMarks,
  useMarkGroupRead,
  useOneGroupUnread,
} from '@/features/groups/api/unread';
import { GroupCover } from '@/features/groups/components/GroupPicture';
import { LockMark } from '@/features/groups/components/GroupRow';
import { MemberAvatar } from '@/features/groups/components/MemberAvatar';
import { GroupTabs } from '@/features/groups/components/GroupTabs';
import { ICONS } from '@/features/groups/components/InfoList';
import { POST_AVATAR, PostItem, REPLY_AVATAR } from '@/features/groups/components/PostItem';
import { feedSeam, isNewTo, threadIsNew } from '@/features/groups/lib/feedSeams';
import { useHomePages } from '@/features/home/api/homeStudies';
import { useMyLibrary } from '@/features/library/api/library';
import { GroupPushOffer } from '@/features/notifications/components/GroupPushOffer';
import { usePracticeTotals } from '@/features/practice/api/practiceTotals';
import { DidItsToday } from '@/features/practice/components/DidItsToday';
import { useMyProfile } from '@/features/profile/api/profile';
import { deviceTimeZone, now, withinMinutes } from '@/lib/dates';
import { isOfflineError, prayedErrorMessage } from '@/lib/errors';
import { EMPTY_ICONS, EmptyMark } from '@/components/EmptyMark';
import { Seam } from '@/components/Seam';
import type { RowIcon } from '@/components/InfoList';
import { useTheme } from '@/theme';

/** Avatars shown beside "N of M read today" before the rest are summed up. */
/** What FlatList says about each post in view. */
type InViewToken = { item: unknown; index?: number | null; isViewable: boolean };

/** The ids of a thread in view: its post and its replies. */
function threadPostIds(item: unknown): string[] {
  if (typeof item !== 'object' || item === null || !('id' in item) || typeof item.id !== 'string') {
    return [];
  }
  const replies = 'replies' in item && Array.isArray(item.replies) ? item.replies : [];
  return [
    item.id,
    ...replies.flatMap((reply: unknown) =>
      typeof reply === 'object' && reply !== null && 'id' in reply && typeof reply.id === 'string'
        ? [reply.id]
        : [],
    ),
  ];
}

/**
 * A post is in view once 70% of it shows for a quarter second: its video then starts
 * (videoStore.ts). The card is most of the post, so well over half the player shows first
 * (YouTube's rule for autoplay); a card is at most half the screen, so 70% is always reachable.
 */
const VIDEO_VIEWABILITY = { itemVisiblePercentThreshold: 70, minimumViewTime: 250 };
const AVATARS_SHOWN = 5;
/** Faces shown beside the member count under the group's name. */
const FACES_SHOWN = 4;
/** Press feedback: a quick settle on the UI thread (expo-animation: strong ease-out, ~120 ms). */
const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);

/**
 * A member's group home (task 4.3): today's study with how many members have read it (R5), then
 * the conversation (R6), newest first and live, in three tabs (2026-12-02): Discussion, Questions
 * and Prayer, each with its own write prompt. Prayer requests have "I prayed" with a count.
 * Writing, replying and editing open the composer;
 * every post's More button offers Report and Block (and Delete for its author or the owner); an
 * author's avatar opens their profile sheet, with Report and Block too. Group info (members,
 * leave, owner tools) is in the header.
 *
 * Redesign (the human's request, 2026-12-02): the group's picture is a banner across the whole
 * width that drifts a little slower than the page as it scrolls; under it the name and one line
 * of facts, with the members' faces opening Group info; today's study is a compact row with a
 * small thumbnail; the write prompt shows the person's own photo.
 *
 * Lou's updates (6.1l, R16), the group every account is in, is read only: one feed of updates, no
 * today card, tabs or replies; the write prompt only for its posters; no member faces.
 */
export function GroupHome({
  group,
  role,
  initialTab = 'message',
}: {
  group: Group;
  role: GroupRole;
  initialTab?: PostKind;
}) {
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const me = useUserId();
  const members = useGroupMembers(group.id);
  const today = useGroupToday(group.id);
  const updates = group.everyone;
  const mayPost = useMayPostUpdates(group.id, updates).data === true;
  const [tab, setTab] = useState<PostKind>(updates ? 'message' : initialTab);
  const unread = useOneGroupUnread(group.id);
  const feed = useGroupFeed(group.id, tab, true, (unread?.counts[tab] ?? 0) > 0);
  // 6.1y: what was new when the person came in keeps an orange dot until they leave. The marks
  // are taken before the tab is marked read (a failure doesn't hold the marking up).
  const readMarks = useGroupReadMarks(group.id);
  const since = readMarks.data?.[tab];
  const marksTaken = !readMarks.isPending || readMarks.fetchStatus === 'idle';
  const setPrayed = useSetPrayed(group.id);
  useGroupFeedLive(group.id, true);
  useMarkTabsRead(group.id, tab, feed.isSuccess && marksTaken, feed.dataUpdatedAt);
  const titles = useStudyTitles();
  const [refreshing, setRefreshing] = useState(false);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.set(event.contentOffset.y);
    },
  });

  // Coming back from the composer, a sheet or another app shows what changed meanwhile
  // (Realtime can't announce deleted or hidden posts).
  // The first focus is the first load, which is already on its way.
  const { refetch: refetchFeed } = feed;
  const { refetch: refetchToday } = today;
  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!focusedBefore.current) {
        focusedBefore.current = true;
        return;
      }
      void refetchFeed();
      void refetchToday();
    }, [refetchFeed, refetchToday]),
  );

  const byId = useMemo(
    () => new Map((members.data ?? []).map((member) => [member.id, member])),
    [members.data],
  );
  const threads = mergeFeed(feed.data?.pages);

  // Videos start on their own, with sound, as their post scrolls into view, and stop as it leaves
  // (2026-12-15; videoStore.ts). Not with Reduce Motion: then they wait for a tap.
  const reduceVideoMotion = useReducedMotion();
  const autoplay = useRef(!reduceVideoMotion);
  const inView = useRef<readonly string[]>([]);
  // FlatList refuses a new callback: made once, it reads the latest setting from the ref.
  const [onViewableItemsChanged] = useState(
    () =>
      ({ viewableItems }: { viewableItems: readonly InViewToken[] }) => {
        inView.current = viewableItems
          .filter((token) => token.isViewable)
          .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
          .flatMap(({ item }) => threadPostIds(item));
        useVideoStore.getState().setVisible(inView.current, autoplay.current);
      },
  );
  useEffect(() => {
    autoplay.current = !reduceVideoMotion;
    useVideoStore.getState().setVisible(inView.current, !reduceVideoMotion);
  }, [reduceVideoMotion]);
  // Leaving the group stops its videos.
  useEffect(() => () => useVideoStore.getState().setVisible([], false), []);
  const current = now();
  const zone = deviceTimeZone();

  // Lou's updates' "Did its today" (2026-12-15) refreshes with the page.
  const totals = usePracticeTotals(updates);
  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([
      feed.refetch(),
      today.refetch(),
      members.refetch(),
      updates ? totals.refetch() : null,
    ]);
    setRefreshing(false);
  };

  const compose = (params: { parentId?: string; postId?: string; kind?: PostKind } = {}) =>
    router.push({ pathname: '/groups/compose/[id]', params: { id: group.id, ...params } });
  const openPerson = (personId: string) =>
    router.push({ pathname: '/groups/member/[id]', params: { id: personId, groupId: group.id } });
  const openMore = (post: GroupPost) =>
    router.push({ pathname: '/groups/post/[id]', params: { id: post.id, groupId: group.id } });
  const openStudy = (studyId: string) =>
    router.push({ pathname: '/study/[id]', params: { id: studyId } });
  const openInfo = () => router.push({ pathname: '/groups/info/[id]', params: { id: group.id } });

  const renderPost = (post: GroupPost | Thread, testID: string, reply: boolean) => (
    <PostItem
      key={post.id}
      post={post}
      prayed={!reply && post.kind === 'prayer' && 'prayed' in post ? post.prayed : null}
      practice={!reply && 'practice' in post ? post.practice : null}
      onPray={
        !reply && post.kind === 'prayer' && post.removedAt === null && post.hiddenAt === null
          ? (prayed: boolean) => setPrayed.mutate({ postId: post.id, prayed })
          : undefined
      }
      testID={testID}
      author={byId.get(post.authorId)}
      current={current}
      timeZone={zone}
      studyTitle={post.studyId ? (titles.get(post.studyId) ?? null) : null}
      reply={reply}
      canEdit={
        post.authorId === me &&
        post.removedAt === null &&
        post.hiddenAt === null &&
        withinMinutes(new Date(post.createdAt), current, GROUP_LIMITS.editWindowMinutes)
      }
      richLinks={updates}
      onAuthor={() => openPerson(post.authorId)}
      onStudy={() => post.studyId && openStudy(post.studyId)}
      onReply={
        reply || updates || post.removedAt !== null || post.hiddenAt !== null
          ? undefined
          : () => compose({ parentId: post.id })
      }
      onEdit={() => compose({ postId: post.id })}
      onMore={() => openMore(post)}
    />
  );

  const refreshFailed = feed.isRefetchError && feed.data !== undefined;
  const header = (
    <View style={{ gap: spacing.xl, paddingBottom: spacing.md }}>
      {group.imageUrl ? (
        // Edge to edge: cancel the list's side and top padding (redesign, 2026-12-02).
        <View
          style={{
            marginHorizontal: -spacing.xl,
            marginTop: -spacing.md,
            marginBottom: -spacing.sm,
          }}
        >
          <GroupCover url={group.imageUrl} testID="group-cover" bleed scrollY={scrollY} />
        </View>
      ) : null}
      {updates ? (
        <>
          <UpdatesHeader group={group} mayPost={mayPost} />
          <DidItsToday />
        </>
      ) : (
        <HomeHeader group={group} role={role} members={members.data ?? []} onOpenInfo={openInfo} />
      )}
      {/* Once, the first time this person is in a group (task 5.4, R9). */}
      <GroupPushOffer />
      {updates ? null : (
        <>
          <TodayCard
            today={today}
            members={byId}
            coverUrl={today.data?.study ? (titles.cover(today.data.study.id) ?? null) : null}
            onOpen={(id) => openStudy(id)}
          />
          <GroupTabs
            unread={unread?.counts ?? null}
            muted={unread?.muted ?? false}
            value={tab}
            onChange={(next) => {
              setTab(next);
              setPrayed.reset();
            }}
          />
        </>
      )}
      {!updates || mayPost ? (
        <WritePrompt kind={tab} updates={updates} onPress={() => compose({ kind: tab })} />
      ) : null}
      {setPrayed.isError ? <Notice text={prayedErrorMessage(setPrayed.error)} /> : null}
      {refreshFailed ? (
        <Notice
          text={
            isOfflineError(feed.error)
              ? 'You’re offline. Showing the conversation as it was.'
              : 'We couldn’t refresh the conversation. Pull down to try again.'
          }
        />
      ) : null}
    </View>
  );

  return (
    <SafeAreaView
      testID="group-home"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <Stack.Screen
        options={{
          headerRight: () => (
            // A soft pill with an info mark (redesign, 2026-12-04), like Read more on Home.
            <PillButton
              testID="group-info"
              accessibilityRole="link"
              label="Group info"
              accessibilityLabel={
                updates
                  ? `Group info for ${group.name}: notifications`
                  : `Group info for ${group.name}: members and settings`
              }
              icon={{ ios: 'info.circle', android: 'info' }}
              iconPlacement="leading"
              onPress={openInfo}
            />
          ),
        }}
      />
      <Animated.FlatList
        testID="group-feed"
        data={threads}
        keyExtractor={(thread: Thread) => thread.id}
        onScroll={onScroll}
        scrollEventThrottle={16}
        viewabilityConfig={VIDEO_VIEWABILITY}
        onViewableItemsChanged={onViewableItemsChanged}
        // New and removed posts move the others smoothly; nothing moves with Reduce Motion.
        itemLayoutAnimation={LinearTransition.duration(200).reduceMotion(ReduceMotion.System)}
        contentContainerStyle={[
          styles.grow,
          { paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.xxl },
        ]}
        ListHeaderComponent={header}
        renderItem={({ item, index }: { item: Thread; index: number }) => {
          // Which replies are new (6.1ap): the rail is orange from the post down to the last of
          // them, and each one's elbow is orange.
          const newReplies = item.replies.map((reply) => isNewTo(reply, since, me));
          const fresh = threadIsNew(item, since, me);
          return (
            <View>
              {/* A seam above the newest post too (6.1y, the human: "make sure there is a orange
                dot above the newest (or top-most) post"). */}
              {index === 0 ? (
                <Seam
                  testID="feed-seam-top"
                  beadX={POST_AVATAR / 2}
                  quiet={!fresh}
                  accentLine={fresh}
                  roomy={updates}
                />
              ) : null}
              <View>
                {renderPost(item, `feed-post-${index}`, false)}
                {item.replies.length > 0 ? (
                  <ThreadRail
                    testID={`feed-post-${index}-rail`}
                    fresh={newReplies.includes(true)}
                  />
                ) : null}
              </View>
              {item.replies.length > 0 ? (
                <View style={{ marginLeft: spacing.xxxl }}>
                  {item.replies.map((reply, r) => (
                    <View key={reply.id}>
                      <ReplyElbow
                        testID={`feed-post-${index}-reply-${r}`}
                        last={r === item.replies.length - 1}
                        fresh={newReplies[r] === true}
                        onward={newReplies.slice(r + 1).includes(true)}
                      />
                      {renderPost(reply, `feed-post-${index}-reply-${r}`, true)}
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          );
        }}
        // FlatList hands a separator only the post above it; the one below is the next thread.
        ItemSeparatorComponent={({ leadingItem }: { leadingItem?: Thread }) => {
          const above = leadingItem ? threads.indexOf(leadingItem) : -1;
          const below = above >= 0 ? threads[above + 1] : undefined;
          if (!leadingItem || !below) return null;
          const seam = feedSeam(leadingItem, below, current, zone);
          return (
            <Seam
              testID={`feed-seam-${seam.label !== null ? 'day' : 'line'}`}
              beadX={POST_AVATAR / 2}
              label={seam.label}
              // The dot is orange only while the post below it is new to the person (6.1y), and
              // its fading line with it (6.1ap).
              quiet={!threadIsNew(below, since, me)}
              accentLine={threadIsNew(below, since, me)}
              roomy={updates}
            />
          );
        }}
        ListEmptyComponent={
          <FeedEmpty
            kind={tab}
            updates={updates}
            pending={feed.isPending}
            error={feed.isError && feed.data === undefined ? feed.error : null}
            onRetry={() => void feed.refetch()}
          />
        }
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
        }}
        ListFooterComponent={
          feed.isFetchingNextPage ? (
            <ActivityIndicator
              accessibilityLabel="Loading older posts"
              color={colors.primary}
              style={{ padding: spacing.lg }}
            />
          ) : undefined
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        }
      />
    </SafeAreaView>
  );
}

/** Titles (and covers) of the studies the caller knows: their week and My Studies. */
function useStudyTitles() {
  const home = useHomePages();
  const library = useMyLibrary();
  return useMemo(() => {
    const titles = new Map<string, string>();
    const covers = new Map<string, string | null>();
    for (const study of library.data ?? []) {
      titles.set(study.id, study.title);
      covers.set(study.id, study.coverUrl);
    }
    for (const page of home.data ?? []) {
      if (!page.study) continue;
      titles.set(page.study.id, page.study.title);
      covers.set(page.study.id, page.study.coverUrl);
    }
    return { get: (id: string) => titles.get(id), cover: (id: string) => covers.get(id) };
  }, [home.data, library.data]);
}

function HomeHeader({
  group,
  role,
  members,
  onOpenInfo,
}: {
  group: Group;
  role: GroupRole;
  members: GroupMember[];
  onOpenInfo: () => void;
}) {
  const { colors, spacing, typography, minTouchTarget } = useTheme();
  const faces = members.slice(0, FACES_SHOWN);
  // Every fact on the line is as tall as the faces button, so they all centre on one line.
  const factHeight = minTouchTarget - spacing.md;
  return (
    <View style={{ gap: spacing.sm }}>
      <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
        {group.name}
      </Text>
      <View style={[styles.factLine, { columnGap: spacing.md, rowGap: spacing.xs }]}>
        <Pressable
          testID="group-members-faces"
          accessibilityRole="button"
          accessibilityLabel={`${memberCountLabel(group.memberCount)}. See who's in the group`}
          onPress={onOpenInfo}
          hitSlop={8}
          style={({ pressed }) => [
            styles.inline,
            { gap: spacing.sm, minHeight: factHeight, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          {faces.length > 0 ? (
            <View style={styles.stack}>
              {faces.map((member, i) => (
                <View key={member.id} style={i > 0 ? { marginLeft: -spacing.sm } : undefined}>
                  <MemberAvatar name={member.name} url={member.avatarUrl} size={24} ringed />
                </View>
              ))}
            </View>
          ) : null}
          <Text style={[typography.caption, { color: colors.text }]}>
            {memberCountLabel(group.memberCount)}
          </Text>
        </Pressable>
        {group.hasPassword ? (
          <View style={[styles.inline, { gap: spacing.xs, minHeight: factHeight }]}>
            <LockMark testID="group-locked" size={14} />
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              Asks for a password to join
            </Text>
          </View>
        ) : null}
        <View style={[styles.inline, { minHeight: factHeight }]}>
          <Text testID="group-member" style={[typography.caption, { color: colors.textMuted }]}>
            {role === 'owner'
              ? 'You started this group'
              : role === 'admin'
                ? 'You’re an admin here'
                : 'You’re in this group'}
          </Text>
        </View>
      </View>
    </View>
  );
}

/**
 * Lou's updates' header (6.1l): its name and description, and that everyone's in it. No faces or
 * member list: it holds every account.
 */
function UpdatesHeader({ group, mayPost }: { group: Group; mayPost: boolean }) {
  const { colors, spacing, typography } = useTheme();
  const description = group.description.trim();
  return (
    <View testID="group-updates-header" style={{ gap: spacing.xs }}>
      <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
        {group.name}
      </Text>
      {description !== '' ? (
        <Text style={[typography.body, { color: colors.text }]}>{description}</Text>
      ) : null}
      <View style={[styles.inline, { gap: spacing.xs, paddingTop: spacing.xxs }]}>
        <Icon
          name={{ ios: 'person.3.fill', android: 'groups' }}
          size={16}
          tintColor={colors.textMuted}
          fallback={null}
        />
        <Text testID="group-member" style={[typography.caption, { color: colors.textMuted }]}>
          {mayPost ? 'Everyone’s in this group. You can post updates.' : 'Everyone’s in this group'}
        </Text>
      </View>
    </View>
  );
}

type TodayQuery = {
  data: GroupToday | undefined;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
};

/**
 * Today in this group (R5): the caller's study for today, and who has read theirs. The one
 * place on the screen with colour and an image, so it reads as "start here".
 */
function TodayCard({
  today,
  members,
  coverUrl,
  onOpen,
}: {
  today: TodayQuery;
  members: Map<string, GroupMember>;
  coverUrl: string | null;
  onOpen: (studyId: string) => void;
}) {
  const { colors, spacing, radii, typography } = useTheme();
  const reduceMotion = useReducedMotion();
  const frame = {
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderColor: colors.border,
  };

  if (!today.data) {
    return (
      <View
        testID="group-today"
        style={[styles.card, frame, { padding: spacing.lg, gap: spacing.md }]}
      >
        {today.isPending ? (
          <ActivityIndicator accessibilityLabel="Loading today’s study" color={colors.primary} />
        ) : (
          <>
            <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
              {isOfflineError(today.error)
                ? 'You’re offline. Connect to see today’s study.'
                : 'We couldn’t load today’s study.'}
            </Text>
            <View style={styles.start}>
              <Button
                testID="group-today-retry"
                variant="secondary"
                label="Try again"
                onPress={() => void today.refetch()}
              />
            </View>
          </>
        )}
      </View>
    );
  }

  const { study } = today.data;
  const readers = today.data.completedUserIds
    .map((id) => members.get(id))
    .filter((m): m is GroupMember => m !== undefined);
  const shown = readers.slice(0, AVATARS_SHOWN);
  const label = readTodayLabel(today.data);
  const body = (
    <View style={[styles.todayRow, { padding: spacing.md, gap: spacing.md }]}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.todayThumb, { borderRadius: radii.md, backgroundColor: colors.background }]}
      >
        {study && coverUrl ? (
          <Image
            source={{ uri: coverUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
          />
        ) : (
          <Icon name={ICONS.study} size={26} tintColor={colors.iconAccent} />
        )}
      </View>
      <View style={[styles.fill, { gap: spacing.xs }]}>
        <Text style={[typography.caption, { color: colors.textAccent }]}>Today’s study</Text>
        <Text numberOfLines={2} style={[typography.label, { color: colors.heading }]}>
          {study ? study.title : 'There’s no study today.'}
        </Text>
        <View style={[styles.factLine, { gap: spacing.sm }]}>
          {shown.length > 0 ? (
            <View style={styles.stack}>
              {shown.map((member, i) => (
                <View key={member.id} style={i > 0 ? { marginLeft: -spacing.xs } : undefined}>
                  <MemberAvatar name={member.name} url={member.avatarUrl} size={20} ringed />
                </View>
              ))}
            </View>
          ) : null}
          <Text
            testID="group-today-count"
            style={[typography.caption, styles.shrink, { color: colors.textMuted }]}
          >
            {label}
          </Text>
        </View>
      </View>
      {study ? (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Icon name={ICONS.chevron} size={16} tintColor={colors.textMuted} />
        </View>
      ) : null}
    </View>
  );

  if (!study) {
    return (
      <View testID="group-today" style={[styles.card, frame]}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      testID="group-today"
      accessibilityRole="button"
      accessibilityLabel={`Today’s study: ${study.title}. ${label}. Open the study`}
      onPress={() => onOpen(study.id)}
    >
      {({ pressed }) => (
        <Animated.View
          style={[
            styles.card,
            frame,
            {
              transform: [{ scale: pressed && !reduceMotion ? 0.98 : 1 }],
              opacity: pressed ? 0.9 : 1,
              transitionProperty: ['transform', 'opacity'],
              transitionDuration: 120,
              transitionTimingFunction: EASE_OUT,
            },
          ]}
        >
          {body}
        </Animated.View>
      )}
    </Pressable>
  );
}

const WRITE_PROMPTS: Record<PostKind, { text: string; a11y: string }> = {
  message: { text: 'Share a thought…', a11y: 'Write to the group: a message' },
  question: { text: 'Ask the group a question…', a11y: 'Write to the group: a question' },
  prayer: { text: 'Share a prayer request…', a11y: 'Write to the group: a prayer request' },
};

/** Lou's updates (6.1l): what its posters see, and what everyone sees before the first update. */
const UPDATE_PROMPT = { text: 'Post an update…', a11y: 'Post an update for everyone' };
const UPDATES_EMPTY = {
  title: 'No updates yet',
  text: 'They’ll appear here as soon as they’re posted.',
};

const EMPTY_TAB_ICONS: Record<PostKind, RowIcon> = {
  message: EMPTY_ICONS.messages,
  question: EMPTY_ICONS.question,
  prayer: EMPTY_ICONS.prayer,
};

const EMPTY_TABS: Record<PostKind, { title: string; text: string }> = {
  message: {
    title: 'No posts yet',
    text: 'Share what stood out to you in today’s study.',
  },
  question: {
    title: 'No questions yet',
    text: 'Wondering about something in a study? Ask the group.',
  },
  prayer: {
    title: 'No prayer requests yet',
    text: 'Share something the group can pray about.',
  },
};

/**
 * The way into the composer, shaped like the field it opens, worded for the tab, with the
 * person's own photo beside it (redesign, 2026-12-02) so it reads as "you, writing here".
 */
function WritePrompt({
  kind,
  updates,
  onPress,
}: {
  kind: PostKind;
  /** In Lou's updates (6.1l), where only its posters write. */
  updates: boolean;
  onPress: () => void;
}) {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  const profile = useMyProfile();
  const prompt = updates ? UPDATE_PROMPT : WRITE_PROMPTS[kind];
  return (
    <Pressable
      testID="group-write"
      accessibilityRole="button"
      accessibilityLabel={prompt.a11y}
      onPress={onPress}
      style={[styles.inline, { gap: spacing.md }]}
    >
      {({ pressed }) => (
        <>
          <MemberAvatar
            name={profile.data?.displayName ?? ''}
            url={profile.data?.avatarUrl ?? null}
            size={36}
          />
          <View
            style={[
              styles.prompt,
              styles.fill,
              {
                minHeight: minTouchTarget,
                paddingHorizontal: spacing.lg,
                borderRadius: radii.pill,
                borderColor: pressed ? colors.primary : colors.outline,
                backgroundColor: pressed ? colors.surface : colors.background,
              },
            ]}
          >
            <Text style={[typography.body, { color: colors.textMuted }]}>{prompt.text}</Text>
          </View>
        </>
      )}
    </Pressable>
  );
}

function FeedEmpty({
  kind,
  updates,
  pending,
  error,
  onRetry,
}: {
  kind: PostKind;
  updates: boolean;
  pending: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  const { colors, spacing, typography } = useTheme();
  if (pending) {
    return (
      <ActivityIndicator
        accessibilityLabel="Loading the conversation"
        color={colors.primary}
        style={{ padding: spacing.xl }}
      />
    );
  }
  if (error) {
    return (
      <View testID="group-feed-error" style={{ paddingVertical: spacing.xl, gap: spacing.md }}>
        <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
          {isOfflineError(error)
            ? 'You’re offline. Connect to the internet to see the conversation.'
            : 'We couldn’t load the conversation.'}
        </Text>
        <View style={styles.start}>
          <Button
            testID="group-feed-retry"
            variant="secondary"
            label="Try again"
            onPress={onRetry}
          />
        </View>
      </View>
    );
  }
  return (
    <View
      testID="group-feed-empty"
      style={[styles.inline, { paddingVertical: spacing.xl, gap: spacing.lg }]}
    >
      <EmptyMark icon={EMPTY_TAB_ICONS[kind]} size={48} />
      <View style={[styles.shrink, { gap: spacing.xs }]}>
        <Text style={[typography.label, { color: colors.heading }]}>
          {(updates ? UPDATES_EMPTY : EMPTY_TABS[kind]).title}
        </Text>
        <Text style={[typography.body, { color: colors.textMuted }]}>
          {(updates ? UPDATES_EMPTY : EMPTY_TABS[kind]).text}
        </Text>
      </View>
    </View>
  );
}

/**
 * The reply rail's width: the journal's margin rule, in the quiet border colour, or orange while a
 * reply it leads to is new (6.1ap, the human, 2026-12-18: like the orange dots).
 */
const RAIL = 2;

/**
 * A conversation's rail (2026-12-15): from under the post's avatar down to its replies, so a
 * reply reads as part of the post above it, not the next post.
 */
function ThreadRail({ fresh, testID }: { fresh: boolean; testID: string }) {
  const { colors, spacing } = useTheme();
  return (
    <View
      testID={testID}
      pointerEvents="none"
      style={[
        styles.rail,
        {
          left: POST_AVATAR / 2 - RAIL / 2,
          top: spacing.md + POST_AVATAR + spacing.xs,
          bottom: 0,
          backgroundColor: fresh ? colors.accent : colors.border,
        },
      ]}
    />
  );
}

/**
 * Where the rail turns into a reply: a rounded elbow to the reply's avatar, and the rail going on
 * down past it unless it's the last. `fresh`: this reply is new (its elbow is orange); `onward`: a
 * later one is (the rail on down is orange).
 */
function ReplyElbow({
  fresh,
  last,
  onward,
  testID,
}: {
  fresh: boolean;
  last: boolean;
  onward: boolean;
  testID: string;
}) {
  const { colors, radii, spacing } = useTheme();
  // Measured from the replies' own left edge, which is spacing.xxxl in from the post's.
  const railLeft = POST_AVATAR / 2 - spacing.xxxl - RAIL / 2;
  return (
    <>
      <View
        testID={`${testID}-elbow`}
        pointerEvents="none"
        style={[
          styles.elbow,
          {
            left: railLeft,
            top: 0,
            // Up to just short of the reply's avatar, which sits spacing.md in.
            width: -railLeft + spacing.md - spacing.xs,
            height: spacing.md + REPLY_AVATAR / 2 + RAIL / 2,
            borderColor: fresh ? colors.accent : colors.border,
            borderBottomLeftRadius: radii.md,
          },
        ]}
      />
      {last ? null : (
        <View
          testID={`${testID}-rail`}
          pointerEvents="none"
          style={[
            styles.rail,
            {
              left: railLeft,
              top: 0,
              bottom: 0,
              backgroundColor: onward ? colors.accent : colors.border,
            },
          ]}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  start: { alignSelf: 'flex-start' },
  factLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  // A wrapping row packs its content at the top, so a fact inside the line doesn't wrap.
  inline: { flexDirection: 'row', alignItems: 'center' },
  card: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  stack: { flexDirection: 'row' },
  shrink: { flexShrink: 1 },
  todayRow: { flexDirection: 'row', alignItems: 'center' },
  todayThumb: {
    width: 64,
    height: 64,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  prompt: { borderWidth: 1, justifyContent: 'center' },
  rail: { position: 'absolute', width: RAIL },
  elbow: { position: 'absolute', borderLeftWidth: RAIL, borderBottomWidth: RAIL },
});

/**
 * 6.1i: the tab on screen is read. It's marked once its posts have loaded and each time they
 * refresh (Realtime brings new ones in) while the group is in front, and once more when the
 * person leaves the tab or the group, for anything that arrived meanwhile. Nothing is marked while
 * a tab hasn't loaded (an error or offline screen shows no posts).
 */
function useMarkTabsRead(groupId: string, tab: PostKind, loaded: boolean, updatedAt: number) {
  const { mutate: markTab } = useMarkGroupRead(groupId);
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  useEffect(() => {
    if (focused && loaded) markTab(tab);
  }, [focused, loaded, tab, updatedAt, markTab]);
  useEffect(() => {
    if (!focused || !loaded) return;
    return () => markTab(tab);
  }, [focused, loaded, tab, markTab]);
}
