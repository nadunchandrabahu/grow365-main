import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { clearGroupImage } from '@/features/groups/api/groupImage';
import {
  groupsKeys,
  invalidateGroups,
  shouldRetryGroups,
  groupRoleSchema,
  useUserId,
  type GroupRole,
} from '@/features/groups/api/groups';
import { kindsInTab, type AnyPostKind, type PostKind } from '@/features/groups/lib/postKind';
import { journalKeys } from '@/features/journal/api/journal';
import { libraryKeys } from '@/features/library/api/library';
import { practiceKeys } from '@/features/practice/api/practice';
import { invalidateSafety } from '@/features/safety/api/safety';
import type { AppSupabaseClient } from '@/lib/supabase';

/**
 * A member's view of one group (task 4.3, R5 and R6): its members, today's study, and the
 * discussion. Posts are read through RLS (members only; deleted, hidden and blocked authors'
 * posts never arrive) and written through the RPCs in SPEC §6.
 * The discussion has three tabs, one per kind of top-level post (2026-12-02): messages
 * (Discussion), questions and prayer requests. Replies are messages, read with their parent.
 * Prayer requests carry an "I prayed" count (prayer_counts / set_prayed; never who prayed).
 * Discussion also shows "I did it" shares (6.1f, R13) with the day and title of their study
 * (practice_post_studies: members can't read studies themselves).
 */

/** Top-level posts per page; their replies come with them. */
export const FEED_PAGE_SIZE = 30;
const POST_COLUMNS =
  'id, group_id, author_id, kind, study_id, parent_id, body, created_at, edited_at, removed_at, hidden_at';

// ---- Members -------------------------------------------------------------------------------

const memberRow = z.object({
  user_id: z.string().uuid(),
  display_name: z.string(),
  avatar_path: z.string().nullable(),
  role: groupRoleSchema,
  joined_at: z.string(),
});

export type GroupMember = {
  id: string;
  name: string;
  avatarUrl: string | null;
  role: GroupRole;
  joinedAt: string;
};

export function toMembers(rows: unknown, avatarUrl: (path: string) => string): GroupMember[] {
  return z
    .array(memberRow)
    .parse(rows)
    .map((row) => ({
      id: row.user_id,
      name: row.display_name,
      avatarUrl: row.avatar_path ? avatarUrl(row.avatar_path) : null,
      role: row.role,
      joinedAt: row.joined_at,
    }));
}

/** group_members(): the owner, then admins, then members, each by joining time (`NOT_MEMBER`). */
export function useGroupMembers(groupId: string, enabled = true) {
  const { client } = useAuth();
  const userId = useUserId();
  return useQuery({
    queryKey: groupsKeys.members(userId, groupId),
    queryFn: async () => {
      const { data, error } = await client.rpc('group_members', { p_group_id: groupId });
      if (error) throw error;
      return toMembers(
        data,
        (path) => client.storage.from('avatars').getPublicUrl(path).data.publicUrl,
      );
    },
    enabled,
    retry: shouldRetryGroups,
  });
}

// ---- Today in this group ---------------------------------------------------------------------

const todayRow = z.object({
  study_id: z.string().uuid().nullable(),
  title: z.string().nullable(),
  member_count: z.number().int().min(0),
  completed_count: z.number().int().min(0),
  completed_user_ids: z.array(z.string().uuid()),
});

export type GroupToday = {
  /** The caller's local today's study, or null when there's none. */
  study: { id: string; title: string } | null;
  memberCount: number;
  completedCount: number;
  completedUserIds: string[];
};

export function toGroupToday(rows: unknown): GroupToday {
  const row = z.array(todayRow).length(1).parse(rows)[0];
  return {
    study: row.study_id && row.title !== null ? { id: row.study_id, title: row.title } : null,
    memberCount: row.member_count,
    completedCount: row.completed_count,
    completedUserIds: row.completed_user_ids,
  };
}

/** "2 of 5 members read today" (R5); "1 of 1 member read today". */
export function readTodayLabel(today: Pick<GroupToday, 'memberCount' | 'completedCount'>): string {
  const noun = today.memberCount === 1 ? 'member' : 'members';
  return `${today.completedCount} of ${today.memberCount} ${noun} read today`;
}

/** group_today(): members who completed the study for their own local today (R5). */
export function useGroupToday(groupId: string, enabled = true) {
  const { client } = useAuth();
  const userId = useUserId();
  return useQuery({
    queryKey: groupsKeys.today(userId, groupId),
    queryFn: async () => {
      const { data, error } = await client.rpc('group_today', { p_group_id: groupId });
      if (error) throw error;
      return toGroupToday(data);
    },
    enabled,
    retry: shouldRetryGroups,
  });
}

// ---- Posts -----------------------------------------------------------------------------------

const postRow = z.object({
  id: z.string().uuid(),
  group_id: z.string().uuid(),
  author_id: z.string().uuid(),
  kind: z.enum(['message', 'question', 'prayer', 'practice']),
  study_id: z.string().uuid().nullable(),
  parent_id: z.string().uuid().nullable(),
  body: z.string(),
  created_at: z.string(),
  edited_at: z.string().nullable(),
  // Absent from a server before 6.1b.
  removed_at: z.string().nullable().optional(),
  // 6.1ab: the author still reads their own post after a moderator hid it; nobody else does.
  hidden_at: z.string().nullable().optional(),
});

export {
  POST_KINDS,
  postKindParam,
  type AnyPostKind,
  type PostKind,
} from '@/features/groups/lib/postKind';
export type GroupPost = {
  id: string;
  groupId: string;
  authorId: string;
  kind: AnyPostKind;
  studyId: string | null;
  parentId: string | null;
  body: string;
  createdAt: string;
  editedAt: string | null;
  /**
   * Set when the group's owner, an admin or a moderator deleted it (6.1b): it stays as a
   * placeholder with no text, and its replies stay under it.
   */
  removedAt: string | null;
  /**
   * Set when a moderator removed it (6.1ab). Only its author still gets it from the server, and
   * sees it greyed with a notice; it takes no replies, edits or "I prayed".
   */
  hiddenAt: string | null;
};
/** "I prayed" on a prayer request: how many prayed, and whether the caller did. */
export type Prayed = { count: number; mine: boolean };
/** The study an "I did it" is about: its day ('YYYY-MM-DD') and title. */
export type PracticeStudy = {
  studyId: string;
  date: string;
  title: string;
  /** A special's label ("Christmas"), or null for a daily study (6.1g). */
  specialLabel: string | null;
};
/**
 * A top-level post with its replies, oldest reply first (one level deep, R6). Prayer requests
 * also carry their "I prayed" count, and "I did it" shares their study (null for other kinds, or
 * if the server left it out).
 */
export type Thread = GroupPost & {
  replies: GroupPost[];
  prayed: Prayed | null;
  practice: PracticeStudy | null;
};
export type FeedPage = { threads: Thread[]; nextBefore: string | null };

export function toPosts(rows: unknown): GroupPost[] {
  return z
    .array(postRow)
    .parse(rows)
    .map((row) => ({
      id: row.id,
      groupId: row.group_id,
      authorId: row.author_id,
      kind: row.kind,
      studyId: row.study_id,
      parentId: row.parent_id,
      body: row.body,
      createdAt: row.created_at,
      editedAt: row.edited_at,
      removedAt: row.removed_at ?? null,
      hiddenAt: row.hidden_at ?? null,
    }));
}

/** Puts each reply under its parent; replies whose parent isn't in `parents` are left out. */
export function toThreads(
  parents: GroupPost[],
  replies: GroupPost[],
  prayed: Map<string, Prayed> = new Map(),
  practice: Map<string, PracticeStudy> = new Map(),
): Thread[] {
  return parents.map((parent) => ({
    ...parent,
    replies: replies
      .filter((reply) => reply.parentId === parent.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
    prayed: prayed.get(parent.id) ?? null,
    practice: practice.get(parent.id) ?? null,
  }));
}

const practiceStudyRow = z.object({
  post_id: z.string().uuid(),
  study_id: z.string().uuid(),
  study_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  title: z.string(),
  // 6.1g. Optional so a backend without that migration still loads.
  special_label: z.string().nullable().optional(),
});

export function toPracticeStudies(rows: unknown): Map<string, PracticeStudy> {
  return new Map(
    z
      .array(practiceStudyRow)
      .parse(rows)
      .map((row) => [
        row.post_id,
        {
          studyId: row.study_id,
          date: row.study_date,
          title: row.title,
          specialLabel: row.special_label ?? null,
        },
      ]),
  );
}

const prayedRow = z.object({
  post_id: z.string().uuid(),
  prayed_count: z.number().int().min(0),
  prayed_by_me: z.boolean(),
});

export function toPrayed(rows: unknown): Map<string, Prayed> {
  return new Map(
    z
      .array(prayedRow)
      .parse(rows)
      .map((row) => [row.post_id, { count: row.prayed_count, mine: row.prayed_by_me }]),
  );
}

/**
 * The pages as one list, newest first. A refresh can make pages overlap (new posts push older
 * ones down while the later pages keep their cursors), so each post appears once.
 */
export function mergeFeed(pages: FeedPage[] | undefined): Thread[] {
  const seen = new Set<string>();
  const threads: Thread[] = [];
  for (const page of pages ?? []) {
    for (const thread of page.threads) {
      if (seen.has(thread.id)) continue;
      seen.add(thread.id);
      threads.push(thread);
    }
  }
  return threads;
}

async function fetchFeedPage(
  client: AppSupabaseClient,
  groupId: string,
  kind: PostKind,
  before: string | null,
): Promise<FeedPage> {
  let query = client
    .from('group_posts')
    .select(POST_COLUMNS)
    .eq('group_id', groupId)
    .in('kind', kindsInTab(kind))
    .is('parent_id', null);
  if (before) query = query.lt('created_at', before);
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(FEED_PAGE_SIZE);
  if (error) throw error;
  const parents = toPosts(data);
  if (parents.length === 0) return { threads: [], nextBefore: null };
  const replies = await client
    .from('group_posts')
    .select(POST_COLUMNS)
    .in(
      'parent_id',
      parents.map((p) => p.id),
    )
    .order('created_at', { ascending: true });
  if (replies.error) throw replies.error;
  let prayed = new Map<string, Prayed>();
  if (kind === 'prayer') {
    const counts = await client.rpc('prayer_counts', { p_post_ids: parents.map((p) => p.id) });
    if (counts.error) throw counts.error;
    prayed = toPrayed(counts.data);
  }
  let practice = new Map<string, PracticeStudy>();
  const shares = parents.filter((p) => p.kind === 'practice').map((p) => p.id);
  if (shares.length > 0) {
    const studies = await client.rpc('practice_post_studies', { p_post_ids: shares });
    if (studies.error) throw studies.error;
    practice = toPracticeStudies(studies.data);
  }
  return {
    threads: toThreads(parents, toPosts(replies.data), prayed, practice),
    nextBefore:
      parents.length < FEED_PAGE_SIZE ? null : (parents[parents.length - 1]?.createdAt ?? null),
  };
}

/**
 * One tab of the discussion, newest first, a page of top-level posts at a time with replies.
 * While the tab has unread posts (`hasUnread`), what's kept is out of date whatever its age, so
 * opening it fetches again instead of reusing the last 30 seconds' copy: a post can arrive while
 * nothing listens live (another tab, the app in the background) and only the counts hear of it.
 */
export function useGroupFeed(groupId: string, kind: PostKind, enabled = true, hasUnread = false) {
  const { client } = useAuth();
  const userId = useUserId();
  return useInfiniteQuery({
    queryKey: groupsKeys.feedTab(userId, groupId, kind),
    queryFn: ({ pageParam }) => fetchFeedPage(client, groupId, kind, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextBefore,
    enabled,
    ...(hasUnread ? { staleTime: 0 } : {}),
    retry: shouldRetryGroups,
  });
}

/**
 * Live updates: Realtime sends a change on this group's posts to each subscriber whose RLS
 * allows the row (SPEC §5), and the feed refetches. A post that's deleted or hidden no longer
 * passes RLS, so Realtime can't send that change; the feed catches up on its next refetch (pull to
 * refresh, coming back to the screen, or any other change).
 */
export function useGroupFeedLive(groupId: string, enabled: boolean) {
  const { client } = useAuth();
  const userId = useUserId();
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const channel = client
      .channel(`group-posts:${groupId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'group_posts', filter: `group_id=eq.${groupId}` },
        () => {
          void queryClient.invalidateQueries({ queryKey: groupsKeys.feed(userId, groupId) });
          // A new poster may have joined since the member list loaded.
          void queryClient.invalidateQueries({ queryKey: groupsKeys.members(userId, groupId) });
        },
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [client, enabled, groupId, queryClient, userId]);
}

/** One post the caller can see, or null (gone, hidden, or by someone they blocked). */
export function useGroupPost(postId: string | null) {
  const { client } = useAuth();
  const userId = useUserId();
  return useQuery({
    queryKey: groupsKeys.post(userId, postId ?? 'none'),
    queryFn: async (): Promise<GroupPost | null> => {
      const { data, error } = await client
        .from('group_posts')
        .select(POST_COLUMNS)
        .eq('id', postId ?? '')
        .maybeSingle();
      if (error) throw error;
      return data === null ? null : (toPosts([data])[0] ?? null);
    },
    enabled: postId !== null,
    retry: shouldRetryGroups,
  });
}

/**
 * Posts linked to a study are interactions (R2), so My Studies changes with them; deleting an
 * "I did it" changes the count too (6.1f).
 */
function invalidatePosts(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: libraryKeys.all });
  void queryClient.invalidateQueries({ queryKey: practiceKeys.all });
  // An "I did it" edited or deleted in a group changes it in the journal too (6.1o).
  void queryClient.invalidateQueries({ queryKey: journalKeys.all });
  return invalidateGroups(queryClient);
}

export type NewPost = {
  groupId: string;
  kind: PostKind;
  body: string;
  studyId: string | null;
  parentId: string | null;
};

/** create_group_post (SPEC §6). Resolves with the new post's id. */
export function useCreatePost() {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (post: NewPost): Promise<string> => {
      const { data, error } = await client.rpc('create_group_post', {
        p_group_id: post.groupId,
        p_kind: post.kind,
        p_body: post.body,
        p_study_id: post.studyId ?? undefined,
        p_parent_id: post.parentId ?? undefined,
      });
      if (error) throw error;
      return z.string().uuid().parse(data);
    },
    onSuccess: () => invalidatePosts(queryClient),
  });
}

/** edit_group_post: the author, within 15 minutes, the words only. */
export function useEditPost() {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ postId, body }: { postId: string; body: string }) => {
      const { error } = await client.rpc('edit_group_post', { p_post_id: postId, p_body: body });
      if (error) throw error;
    },
    onSuccess: () => invalidatePosts(queryClient),
  });
}

/**
 * delete_group_post. The author's own post goes for everyone, with its replies. Someone else's
 * post, deleted by the group's owner or an admin, stays as a placeholder with its replies (6.1b).
 * Either way the feed shows it at once.
 */
export function useDeletePost() {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ postId }: { postId: string; own: boolean }) => {
      const { error } = await client.rpc('delete_group_post', { p_post_id: postId });
      if (error) throw error;
    },
    onSuccess: (_data, { postId, own }) => {
      queryClient.setQueriesData<InfiniteData<FeedPage, string | null>>(
        { queryKey: [...groupsKeys.all, 'feed'] },
        (data) => (own ? withoutPost(data, postId) : withRemoved(data, postId)),
      );
      return invalidatePosts(queryClient);
    },
  });
}

/** Feed pages without one post, so a deleted post leaves at once. */
export function withoutPost(
  data: InfiniteData<FeedPage, string | null> | undefined,
  postId: string,
): InfiniteData<FeedPage, string | null> | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      threads: page.threads
        .filter((thread) => thread.id !== postId)
        .map((thread) => ({
          ...thread,
          replies: thread.replies.filter((reply) => reply.id !== postId),
        })),
    })),
  };
}

/** Feed pages with one post turned into a placeholder, as the server now has it. */
export function withRemoved(
  data: InfiniteData<FeedPage, string | null> | undefined,
  postId: string,
): InfiniteData<FeedPage, string | null> | undefined {
  if (!data) return data;
  const removed = <T extends GroupPost>(post: T): T =>
    post.id === postId
      ? { ...post, body: '', studyId: null, removedAt: post.removedAt ?? post.createdAt }
      : post;
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      threads: page.threads.map((thread) => ({
        ...removed(thread),
        prayed: thread.id === postId ? null : thread.prayed,
        practice: thread.id === postId ? null : thread.practice,
        replies: thread.replies.map(removed),
      })),
    })),
  };
}

/** Feed pages with one prayer request's "I prayed" changed. */
export function withPrayed(
  data: InfiniteData<FeedPage, string | null> | undefined,
  postId: string,
  change: (prayed: Prayed) => Prayed,
): InfiniteData<FeedPage, string | null> | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      threads: page.threads.map((thread) =>
        thread.id === postId
          ? { ...thread, prayed: change(thread.prayed ?? { count: 0, mine: false }) }
          : thread,
      ),
    })),
  };
}

type FeedData = InfiniteData<FeedPage, string | null>;

/**
 * "I prayed" (set_prayed): marks or unmarks the caller on a prayer request. Shows the change at
 * once, then the server's count; goes back if the save fails (the screen says why). Saves run
 * one at a time, in order, so quick taps settle on the last one.
 */
export function useSetPrayed(groupId: string) {
  const { client } = useAuth();
  const userId = useUserId();
  const queryClient = useQueryClient();
  const key = groupsKeys.feedTab(userId, groupId, 'prayer');
  return useMutation({
    mutationFn: async ({ postId, prayed }: { postId: string; prayed: boolean }) => {
      const { data, error } = await client.rpc('set_prayed', {
        p_post_id: postId,
        p_prayed: prayed,
      });
      if (error) throw error;
      return z.number().int().min(0).parse(data);
    },
    scope: { id: `set-prayed-${groupId}` },
    onMutate: async ({ postId, prayed }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<FeedData>(key);
      queryClient.setQueryData<FeedData>(key, (data) =>
        withPrayed(data, postId, (now) =>
          now.mine === prayed
            ? now
            : { mine: prayed, count: Math.max(0, now.count + (prayed ? 1 : -1)) },
        ),
      );
      return { previous };
    },
    onError: (_error, _vars, context) => {
      queryClient.setQueryData(key, context?.previous);
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onSuccess: (count, { postId, prayed }) => {
      queryClient.setQueryData<FeedData>(key, (data) =>
        withPrayed(data, postId, () => ({ count, mine: prayed })),
      );
    },
  });
}

// ---- Blocking (R6) ---------------------------------------------------------------------------

/** The people the caller has blocked (their own rows only, by RLS). */
export function useMyBlocks() {
  const { client } = useAuth();
  const userId = useUserId();
  return useQuery({
    queryKey: groupsKeys.blocks(userId),
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await client.from('user_blocks').select('blocked_id');
      if (error) throw error;
      return z
        .array(z.object({ blocked_id: z.string().uuid() }))
        .parse(data)
        .map((row) => row.blocked_id);
    },
    retry: shouldRetryGroups,
  });
}

/** Block or unblock someone. Blocking hides everything they write from the caller (R6). */
export function useSetBlocked() {
  const { client } = useAuth();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ personId, blocked }: { personId: string; blocked: boolean }) => {
      const { error } = blocked
        ? await client.from('user_blocks').insert({ blocker_id: userId, blocked_id: personId })
        : await client.from('user_blocks').delete().eq('blocked_id', personId);
      // Blocking twice is the same as blocking once.
      if (error && !(blocked && (error as { code?: string }).code === '23505')) throw error;
    },
    // 6.1ab: Profile → Blocked people too.
    onSuccess: () => Promise.all([invalidateGroups(queryClient), invalidateSafety(queryClient)]),
  });
}

// ---- Mute (R9; task 5.3) -----------------------------------------------------------------------

/** The caller's own switches on their membership row (only these columns are granted). */
type MemberFlag = 'muted' | 'notify_practice';

function useMemberFlag(groupId: string, column: MemberFlag, enabled: boolean) {
  const { client } = useAuth();
  const userId = useUserId();
  return useQuery({
    queryKey: groupsKeys.memberFlag(userId, groupId, column),
    queryFn: async (): Promise<boolean | null> => {
      const { data, error } = await client
        .from('group_members')
        .select(column)
        .eq('group_id', groupId)
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw error;
      return data === null ? null : (z.record(z.string(), z.boolean()).parse(data)[column] ?? null);
    },
    enabled,
    retry: shouldRetryGroups,
  });
}

/** The group's membership row wasn't changed: RLS filtered it (no longer a member). */
export class MuteNotSavedError extends Error {
  constructor() {
    super('NOT_MEMBER');
    this.name = 'MuteNotSavedError';
  }
}

/**
 * Sets one of the caller's own switches for a group (only their own row may change, by RLS and
 * the column grants). Shows the change at once and goes back if the save fails.
 */
function useSetMemberFlag(groupId: string, column: MemberFlag) {
  const { client } = useAuth();
  const userId = useUserId();
  const queryClient = useQueryClient();
  const key = groupsKeys.memberFlag(userId, groupId, column);
  return useMutation({
    mutationFn: async (value: boolean): Promise<boolean> => {
      const { data, error } = await client
        .from('group_members')
        .update(column === 'muted' ? { muted: value } : { notify_practice: value })
        .eq('group_id', groupId)
        .eq('user_id', userId)
        .select(column)
        .maybeSingle();
      if (error) throw error;
      if (data === null) throw new MuteNotSavedError();
      const saved = z.record(z.string(), z.boolean()).parse(data)[column];
      if (saved === undefined) throw new MuteNotSavedError();
      return saved;
    },
    scope: { id: `group-${column}-${groupId}` },
    onMutate: async (value) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<boolean | null>(key);
      queryClient.setQueryData(key, value);
      return { previous };
    },
    onError: (_error, _value, context) => {
      queryClient.setQueryData(key, context?.previous ?? null);
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onSuccess: (value) => queryClient.setQueryData(key, value),
  });
}

/**
 * Whether the caller has muted this group's notifications: their own `group_members.muted`
 * (RLS shows members of the caller's groups; the filter keeps their own row). Null when they
 * aren't a member.
 */
export function useMyGroupMute(groupId: string, enabled = true) {
  return useMemberFlag(groupId, 'muted', enabled);
}

/** Mutes or unmutes a group for the caller. */
export function useSetGroupMute(groupId: string) {
  return useSetMemberFlag(groupId, 'muted');
}

/**
 * Whether the caller hears about "I did it" shares in this group (6.1f, R13): their own
 * `group_members.notify_practice`, on by default. Null when they aren't a member.
 */
export function useMyGroupPracticeNotify(groupId: string, enabled = true) {
  return useMemberFlag(groupId, 'notify_practice', enabled);
}

/** Turns "I did it" notifications for a group on or off, for the caller. */
export function useSetGroupPracticeNotify(groupId: string) {
  return useSetMemberFlag(groupId, 'notify_practice');
}

// ---- Membership and owner tools (R5) ---------------------------------------------------------

function useGroupRpc<TArgs>(
  call: (
    client: AppSupabaseClient,
    args: TArgs,
  ) => PromiseLike<{
    error: unknown;
  }>,
) {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: TArgs) => {
      const { error } = await call(client, args);
      if (error) throw error;
    },
    onSuccess: () => invalidateGroups(queryClient),
  });
}

/**
 * leave_group. The last member leaving deletes the group, so when that's the owner (the only one
 * who can be last) and the group has a picture, the picture is cleared first (6.1c, R10).
 */
export const useLeaveGroup = () =>
  useGroupRpc(async (client, args: { groupId: string; clearImage: boolean }) => {
    if (args.clearImage) await clearGroupImage(client, args.groupId);
    return client.rpc('leave_group', { p_group_id: args.groupId });
  });

/** update_group (owner or admin): name and description. */
export const useUpdateGroup = () =>
  useGroupRpc((client, args: { groupId: string; name: string; description: string }) =>
    client.rpc('update_group', {
      p_group_id: args.groupId,
      p_name: args.name,
      p_description: args.description,
    }),
  );

/** set_group_password (owner or admin): null removes it. People already in the group stay. */
export const useSetGroupPassword = () =>
  useGroupRpc((client, args: { groupId: string; password: string | null }) =>
    client.rpc('set_group_password', {
      p_group_id: args.groupId,
      // The generated type has no null; the server takes null as "remove".
      p_password: args.password as string,
    }),
  );

/** delete_group (owner). A picture is cleared first, so its file goes with the group (6.1c). */
export const useDeleteGroup = () =>
  useGroupRpc(async (client, args: { groupId: string; hasImage: boolean }) => {
    if (args.hasImage) await clearGroupImage(client, args.groupId);
    return client.rpc('delete_group', { p_group_id: args.groupId });
  });

/** remove_group_member: the owner removes anyone; an admin removes members only (6.1b). */
export const useRemoveMember = () =>
  useGroupRpc((client, args: { groupId: string; personId: string }) =>
    client.rpc('remove_group_member', { p_group_id: args.groupId, p_user_id: args.personId }),
  );

/** transfer_group_ownership (owner): the caller becomes an admin (6.1b). */
export const useTransferOwnership = () =>
  useGroupRpc((client, args: { groupId: string; personId: string }) =>
    client.rpc('transfer_group_ownership', {
      p_group_id: args.groupId,
      p_new_owner: args.personId,
    }),
  );

/** set_group_admin (owner): makes a member an admin, or an admin a member again (6.1b). */
export const useSetGroupAdmin = () =>
  useGroupRpc((client, args: { groupId: string; personId: string; admin: boolean }) =>
    client.rpc('set_group_admin', {
      p_group_id: args.groupId,
      p_user_id: args.personId,
      p_admin: args.admin,
    }),
  );
