import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useEffect, useId } from 'react';
import { AppState } from 'react-native';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { groupsKeys, shouldRetryGroups, useUserId } from '@/features/groups/api/groups';
import { POST_KINDS, type PostKind } from '@/features/groups/lib/postKind';
import { notificationTarget } from '@/features/notifications/lib/notificationTarget';
import type { AppSupabaseClient } from '@/lib/supabase';

/**
 * Unread counts (6.1i, SPEC R15). The server keeps when each member last looked at each tab of a
 * group, and counts what's new since: posts and replies by others that they can see, in the tab
 * they belong to, up to 100 a tab. Tiles in My groups show a group's three tabs added up, each tab
 * shows its own, and the Groups tab in the bottom bar shows every group that isn't muted.
 */

/** The server's name for each tab (`group_reads.tab`). */
export const UNREAD_TAB: Record<PostKind, 'discussion' | 'questions' | 'prayer'> = {
  message: 'discussion',
  question: 'questions',
  prayer: 'prayer',
};

export type GroupUnread = {
  counts: Record<PostKind, number>;
  /** The three tabs added up. */
  total: number;
  /** The person muted the group's notifications: its count shows in grey and leaves the tab bar's. */
  muted: boolean;
};

/** Each group's counts, by group id. */
export type UnreadByGroup = Record<string, GroupUnread>;

const count = z.number().int().nonnegative().catch(0);
const unreadRow = z.object({
  group_id: z.string().uuid(),
  discussion: count,
  questions: count,
  prayer: count,
  muted: z.boolean().catch(false),
});

export function toUnreadByGroup(rows: unknown): UnreadByGroup {
  const result: UnreadByGroup = {};
  for (const row of z.array(unreadRow).parse(rows)) {
    const counts = { message: row.discussion, question: row.questions, prayer: row.prayer };
    result[row.group_id] = {
      counts,
      total: counts.message + counts.question + counts.prayer,
      muted: row.muted,
    };
  }
  return result;
}

/** How a count reads on a badge: up to 99, then "99+". */
export function unreadBadgeText(total: number): string {
  return total > 99 ? '99+' : String(total);
}

/** What a screen reader hears for a count. */
export function unreadLabel(total: number): string {
  return total > 99 ? 'more than 99 unread' : `${total} unread`;
}

/** The Groups tab's number: every group that isn't muted, added up. */
export function tabBarTotal(unread: UnreadByGroup | undefined): number {
  return Object.values(unread ?? {}).reduce(
    (sum, group) => (group.muted ? sum : sum + group.total),
    0,
  );
}

async function fetchUnread(client: AppSupabaseClient): Promise<UnreadByGroup> {
  const { data, error } = await client.rpc('group_unread_counts');
  if (error) throw error;
  return toUnreadByGroup(data ?? []);
}

/** Every group's unread counts. Fresh for 15 seconds: Realtime and pushes refresh it sooner. */
export function useGroupUnread(enabled = true) {
  const { client, session } = useAuth();
  const userId = useUserId();
  return useQuery({
    queryKey: groupsKeys.unread(userId),
    queryFn: () => fetchUnread(client),
    // Never asked for while signing out (the tab bar stays up for a moment after the session goes).
    enabled: enabled && session !== null,
    staleTime: 15_000,
    retry: shouldRetryGroups,
  });
}

/** One group's counts, or null while they load (or if they couldn't). */
export function useOneGroupUnread(groupId: string): GroupUnread | null {
  return useGroupUnread().data?.[groupId] ?? null;
}

/** When the person last looked at each tab of a group (an ISO time), by post kind (6.1y). */
export type ReadMarks = Record<PostKind, string>;

const markRows = z.array(
  z.object({ tab: z.enum(['discussion', 'questions', 'prayer']), read_at: z.string() }),
);

export function toReadMarks(rows: unknown): ReadMarks {
  const byTab = new Map(markRows.parse(rows).map((row) => [row.tab, row.read_at]));
  const marks = {} as ReadMarks;
  for (const kind of POST_KINDS) {
    const at = byTab.get(UNREAD_TAB[kind]);
    if (at === undefined) throw new Error(`no read mark for ${UNREAD_TAB[kind]}`);
    marks[kind] = at;
  }
  return marks;
}

/**
 * The person's read marks in one group as they open it (6.1y): what was new to them then keeps its
 * orange dot until they leave the group, though the tab on screen is marked read straight away.
 * Taken once per visit (each mounted group screen has its own key, never refreshed) and not
 * retried: if they can't load, every dot is the line's colour.
 */
export function useGroupReadMarks(groupId: string) {
  const { client, session } = useAuth();
  const userId = useUserId();
  const visit = useId();
  return useQuery({
    queryKey: groupsKeys.readMarks(userId, groupId, visit),
    queryFn: async () => {
      const { data, error } = await client.rpc('group_read_marks', { p_group_id: groupId });
      if (error) throw error;
      return toReadMarks(data ?? []);
    },
    enabled: session !== null,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
}

/** Sets one tab of one group to zero in the cached counts. */
function clearTab(unread: UnreadByGroup | undefined, groupId: string, kind: PostKind) {
  const group = unread?.[groupId];
  if (!unread || !group || group.counts[kind] === 0) return unread;
  const counts = { ...group.counts, [kind]: 0 };
  return {
    ...unread,
    [groupId]: { ...group, counts, total: POST_KINDS.reduce((sum, k) => sum + counts[k], 0) },
  };
}

/**
 * Marks one tab of a group as read (mark_group_read). Its count drops to zero on screen at once;
 * the counts are asked for again afterwards, so a failed mark (offline) brings it back.
 */
export function useMarkGroupRead(groupId: string) {
  const { client } = useAuth();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (kind: PostKind) => {
      const { error } = await client.rpc('mark_group_read', {
        p_group_id: groupId,
        p_tab: UNREAD_TAB[kind],
      });
      if (error) throw error;
    },
    onMutate: async (kind) => {
      await queryClient.cancelQueries({ queryKey: groupsKeys.unread(userId) });
      queryClient.setQueryData<UnreadByGroup>(groupsKeys.unread(userId), (unread) =>
        clearTab(unread, groupId, kind),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: groupsKeys.unread(userId) }),
  });
}

/**
 * While `enabled`, a new post in any of the person's groups refreshes the counts. Realtime only
 * sends rows the person may read (SPEC §5), so this hears their groups and nobody else's.
 */
export function useGroupUnreadLive(enabled: boolean) {
  const { client } = useAuth();
  const userId = useUserId();
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const channel = client
      .channel(`group-unread:${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'group_posts' },
        (payload: { new?: { group_id?: unknown } }) => {
          void queryClient.invalidateQueries({ queryKey: groupsKeys.unread(userId) });
          // That group's posts are out of date too: opening it again refetches them, even within
          // the 30 seconds its feed would otherwise be reused.
          const groupId = payload.new?.group_id;
          if (typeof groupId === 'string') {
            void queryClient.invalidateQueries({ queryKey: groupsKeys.feed(userId, groupId) });
          }
        },
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [client, enabled, queryClient, userId]);
}

/**
 * Keeps the counts behind the Groups tab's badge current while the app runs: asked again when the
 * app comes back to the front, and when a group push arrives while it's open.
 */
export function useGroupUnreadRefresh() {
  const { session } = useAuth();
  const userId = useUserId();
  const queryClient = useQueryClient();
  const signedIn = session !== null;
  useEffect(() => {
    if (!signedIn) return;
    const refresh = () =>
      void queryClient.invalidateQueries({ queryKey: groupsKeys.unread(userId) });
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    const pushes = Notifications.addNotificationReceivedListener((notification) => {
      if (notificationTarget(notification.request.content.data)?.kind === 'group-post') refresh();
    });
    return () => {
      appState.remove();
      pushes.remove();
    };
  }, [queryClient, signedIn, userId]);
}
