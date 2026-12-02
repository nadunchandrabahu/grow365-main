import { Image } from 'expo-image';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Animated, { LinearTransition, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { Notice } from '@/components/Notice';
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
  useUserId,
  type Group,
  type GroupRole,
} from '@/features/groups/api/groups';
import { GroupCover } from '@/features/groups/components/GroupPicture';
import { LockMark } from '@/features/groups/components/GroupRow';
import { MemberAvatar } from '@/features/groups/components/MemberAvatar';
import { GroupTabs } from '@/features/groups/components/GroupTabs';
import { PostItem } from '@/features/groups/components/PostItem';
import { useHomePages } from '@/features/home/api/homeStudies';
import { useMyLibrary } from '@/features/library/api/library';
import { GroupPushOffer } from '@/features/notifications/components/GroupPushOffer';
import { deviceTimeZone, now, withinMinutes } from '@/lib/dates';
import { isOfflineError, prayedErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

/** Avatars shown beside "N of M read today" before the rest are summed up. */
const AVATARS_SHOWN = 5;

/**
 * A member's group home (task 4.3): today's study with how many members have read it (R5), then
 * the conversation (R6), newest first and live, in three tabs (2026-12-02): Discussion, Questions
 * and Prayer, each with its own write prompt. Prayer requests have "I prayed" with a count.
 * Writing, replying and editing open the composer;
 * every post's More button offers Report and Block (and Delete for its author or the owner); an
 * author's avatar opens their profile sheet, with Report and Block too. Group info (members,
 * leave, owner tools) is in the header.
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
  const [tab, setTab] = useState<PostKind>(initialTab);
  const feed = useGroupFeed(group.id, tab);
  const setPrayed = useSetPrayed(group.id);
  useGroupFeedLive(group.id, true);
  const titles = useStudyTitles();
  const [refreshing, setRefreshing] = useState(false);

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
  const current = now();
  const zone = deviceTimeZone();

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([feed.refetch(), today.refetch(), members.refetch()]);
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

  const renderPost = (post: GroupPost | Thread, testID: string, reply: boolean) => (
    <PostItem
      key={post.id}
      post={post}
      prayed={!reply && post.kind === 'prayer' && 'prayed' in post ? post.prayed : null}
      onPray={
        !reply && post.kind === 'prayer' && post.removedAt === null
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
        withinMinutes(new Date(post.createdAt), current, GROUP_LIMITS.editWindowMinutes)
      }
      onAuthor={() => openPerson(post.authorId)}
      onStudy={() => post.studyId && openStudy(post.studyId)}
      onReply={reply || post.removedAt !== null ? undefined : () => compose({ parentId: post.id })}
      onEdit={() => compose({ postId: post.id })}
      onMore={() => openMore(post)}
    />
  );

  const refreshFailed = feed.isRefetchError && feed.data !== undefined;
  const header = (
    <View style={{ gap: spacing.xl, paddingBottom: spacing.md }}>
      <HomeHeader group={group} role={role} />
      {/* Once, the first time this person is in a group (task 5.4, R9). */}
      <GroupPushOffer />
      <TodayCard
        today={today}
        members={byId}
        coverUrl={today.data?.study ? (titles.cover(today.data.study.id) ?? null) : null}
        onOpen={(id) => openStudy(id)}
      />
      <GroupTabs
        value={tab}
        onChange={(next) => {
          setTab(next);
          setPrayed.reset();
        }}
      />
      <WritePrompt kind={tab} onPress={() => compose({ kind: tab })} />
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
            <Button
              testID="group-info"
              variant="link"
              label="Group info"
              accessibilityLabel={`Group info for ${group.name}: members and settings`}
              onPress={() =>
                router.push({ pathname: '/groups/info/[id]', params: { id: group.id } })
              }
            />
          ),
        }}
      />
      <Animated.FlatList
        testID="group-feed"
        data={threads}
        keyExtractor={(thread: Thread) => thread.id}
        // New and removed posts move the others smoothly; nothing moves with Reduce Motion.
        itemLayoutAnimation={LinearTransition.duration(200).reduceMotion(ReduceMotion.System)}
        contentContainerStyle={[
          styles.grow,
          { paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.xxl },
        ]}
        ListHeaderComponent={header}
        renderItem={({ item, index }: { item: Thread; index: number }) => (
          <View>
            {renderPost(item, `feed-post-${index}`, false)}
            {item.replies.length > 0 ? (
              <View style={{ marginLeft: spacing.xxxl }}>
                {item.replies.map((reply, r) =>
                  renderPost(reply, `feed-post-${index}-reply-${r}`, true),
                )}
              </View>
            ) : null}
          </View>
        )}
        ItemSeparatorComponent={() => (
          <View style={[styles.separator, { backgroundColor: colors.border }]} />
        )}
        ListEmptyComponent={
          <FeedEmpty
            kind={tab}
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

function HomeHeader({ group, role }: { group: Group; role: GroupRole }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      {/* The group's picture (6.1c), when it has one. */}
      {group.imageUrl ? (
        <View style={{ marginBottom: spacing.sm }}>
          <GroupCover url={group.imageUrl} testID="group-cover" />
        </View>
      ) : null}
      <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
        {group.name}
      </Text>
      <View style={[styles.factLine, { gap: spacing.md }]}>
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {memberCountLabel(group.memberCount)}
        </Text>
        {group.hasPassword ? (
          <View style={[styles.factLine, { gap: spacing.xs }]}>
            <LockMark testID="group-locked" size={14} />
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              Asks for a password to join
            </Text>
          </View>
        ) : null}
        <Text testID="group-member" style={[typography.caption, { color: colors.textMuted }]}>
          {role === 'owner'
            ? 'You started this group'
            : role === 'admin'
              ? 'You’re an admin here'
              : 'You’re in this group'}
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
    <>
      {study && coverUrl ? (
        <Image
          source={{ uri: coverUrl }}
          style={[styles.cover, { borderTopLeftRadius: radii.lg, borderTopRightRadius: radii.lg }]}
          contentFit="cover"
          transition={150}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      ) : null}
      <View style={{ padding: spacing.lg, gap: spacing.md }}>
        <View style={{ gap: spacing.xxs }}>
          <Text style={[typography.caption, { color: colors.textAccent }]}>Today’s study</Text>
          <Text style={[typography.heading, { color: colors.heading }]}>
            {study ? study.title : 'There’s no study today.'}
          </Text>
        </View>
        <View style={[styles.factLine, { gap: spacing.md }]}>
          {shown.length > 0 ? (
            <View style={styles.stack}>
              {shown.map((member, i) => (
                <View key={member.id} style={i > 0 ? { marginLeft: -spacing.sm } : undefined}>
                  <MemberAvatar name={member.name} url={member.avatarUrl} size={28} ringed />
                </View>
              ))}
            </View>
          ) : null}
          <Text testID="group-today-count" style={[typography.caption, { color: colors.text }]}>
            {label}
          </Text>
        </View>
      </View>
    </>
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
      style={({ pressed }) => [styles.card, frame, { opacity: pressed ? 0.85 : 1 }]}
    >
      {body}
    </Pressable>
  );
}

const WRITE_PROMPTS: Record<PostKind, { text: string; a11y: string }> = {
  message: { text: 'Share a thought…', a11y: 'Write to the group: a message' },
  question: { text: 'Ask the group a question…', a11y: 'Write to the group: a question' },
  prayer: { text: 'Share a prayer request…', a11y: 'Write to the group: a prayer request' },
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

/** The way into the composer, shaped like the field it opens, worded for the tab. */
function WritePrompt({ kind, onPress }: { kind: PostKind; onPress: () => void }) {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  return (
    <Pressable
      testID="group-write"
      accessibilityRole="button"
      accessibilityLabel={WRITE_PROMPTS[kind].a11y}
      onPress={onPress}
      style={({ pressed }) => [
        styles.prompt,
        {
          minHeight: minTouchTarget,
          paddingHorizontal: spacing.lg,
          borderRadius: radii.pill,
          borderColor: colors.outline,
          backgroundColor: colors.background,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <Text style={[typography.body, { color: colors.textMuted }]}>{WRITE_PROMPTS[kind].text}</Text>
    </Pressable>
  );
}

function FeedEmpty({
  kind,
  pending,
  error,
  onRetry,
}: {
  kind: PostKind;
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
    <View testID="group-feed-empty" style={{ paddingVertical: spacing.xl, gap: spacing.xs }}>
      <Text style={[typography.label, { color: colors.heading }]}>{EMPTY_TABS[kind].title}</Text>
      <Text style={[typography.body, { color: colors.textMuted }]}>{EMPTY_TABS[kind].text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  start: { alignSelf: 'flex-start' },
  factLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  card: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  cover: { width: '100%', aspectRatio: 16 / 9 },
  stack: { flexDirection: 'row' },
  prompt: { borderWidth: 1, justifyContent: 'center' },
  separator: { height: StyleSheet.hairlineWidth },
});
