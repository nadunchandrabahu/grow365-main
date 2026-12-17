import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { notificationTarget } from '@/features/notifications/lib/notificationTarget';
import { isOfflineError } from '@/lib/errors';

/**
 * Profile → Safety (6.1ab, SPEC R6): what the person reported and what the moderators decided
 * (`my_reports`, `mark_reports_seen`), and the people they blocked (`my_blocked_people`; unblocking
 * deletes their own `user_blocks` row, as from a member's sheet). The server decides everything:
 * each RPC answers only about the caller.
 */
export const safetyKeys = {
  all: ['safety'] as const,
  reports: (userId: string) => [...safetyKeys.all, 'reports', userId] as const,
  blocked: (userId: string) => [...safetyKeys.all, 'blocked', userId] as const,
};

/** Called after reporting, blocking or unblocking anywhere, so both lists catch up. */
export function invalidateSafety(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: safetyKeys.all });
}

function shouldRetry(failures: number, error: unknown): boolean {
  return !isOfflineError(error) && failures < 1;
}

function useUserId() {
  const { session } = useAuth();
  return session?.user.id ?? 'signed-out';
}

// ---- Your reports ---------------------------------------------------------------------------

export type ReportKind = 'post' | 'user' | 'group';
/**
 * What's left of the reported thing: `shown`; `hidden` (a moderator removed the post); `deleted`
 * (its author deleted it); `removed` (a group's owner or admin deleted it); `gone` (the account
 * or group no longer exists).
 */
export type TargetState = 'shown' | 'hidden' | 'deleted' | 'removed' | 'gone';
export type ReportOutcome = 'removed' | 'picture_removed' | 'action_taken' | 'kept';

export type MyReport = {
  id: string;
  kind: ReportKind;
  targetId: string;
  targetState: TargetState;
  /** The post's words, the person's name or the group's name, while there is one to show. */
  targetText: string | null;
  /** The group a reported post is in. */
  groupName: string | null;
  reason: string;
  /** null while a moderator hasn't decided. */
  outcome: ReportOutcome | null;
  /** The moderator's message to the people who reported it. */
  outcomeNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
  /** Decided and not yet seen in Your reports. */
  isNew: boolean;
};

const myReportRow = z.object({
  id: z.string().uuid(),
  target_type: z.enum(['post', 'user', 'group']),
  target_id: z.string().uuid(),
  target_state: z.enum(['shown', 'hidden', 'deleted', 'removed', 'gone']),
  target_text: z.string().nullable(),
  group_name: z.string().nullable(),
  reason: z.string(),
  status: z.enum(['open', 'actioned', 'dismissed']),
  outcome: z.enum(['removed', 'picture_removed', 'action_taken', 'kept']).nullable(),
  outcome_note: z.string().nullable(),
  created_at: z.string(),
  resolved_at: z.string().nullable(),
  is_new: z.boolean(),
});

export function toMyReports(rows: unknown): MyReport[] {
  return z
    .array(myReportRow)
    .parse(rows)
    .map((row) => ({
      id: row.id,
      kind: row.target_type,
      targetId: row.target_id,
      targetState: row.target_state,
      targetText: row.target_text,
      groupName: row.group_name,
      reason: row.reason,
      outcome: row.status === 'open' ? null : row.outcome,
      outcomeNote: row.outcome_note,
      createdAt: row.created_at,
      resolvedAt: row.resolved_at,
      isNew: row.is_new,
    }));
}

/** The caller's reports: under review first (newest first), then decided (latest first). */
export function useMyReports(enabled = true) {
  const { client, session } = useAuth();
  const userId = useUserId();
  return useQuery({
    queryKey: safetyKeys.reports(userId),
    queryFn: async () => {
      const { data, error } = await client.rpc('my_reports');
      if (error) throw error;
      return toMyReports(data);
    },
    enabled: enabled && session !== null,
    retry: shouldRetry,
  });
}

/** How many decisions the person hasn't seen yet (Profile's row and tab badge). */
export function newDecisionCount(reports: readonly MyReport[] | undefined): number {
  return reports?.filter((report) => report.isNew).length ?? 0;
}

/** "1 update", "3 updates"; "1 under review"; nothing when there's nothing to say. */
export function reportsRowValue(reports: readonly MyReport[] | undefined): string | undefined {
  if (!reports) return undefined;
  const fresh = newDecisionCount(reports);
  if (fresh > 0) return fresh === 1 ? '1 update' : `${fresh} updates`;
  const open = reports.filter((report) => report.outcome === null).length;
  if (open > 0) return `${open} under review`;
  return undefined;
}

/**
 * Keeps Profile's count and the tab badge current while the app runs: asked again when the app
 * comes back to the front, and when a "report reviewed" push arrives while it's open.
 */
export function useReportDecisionRefresh() {
  const { session } = useAuth();
  const userId = useUserId();
  const queryClient = useQueryClient();
  const signedIn = session !== null;
  useEffect(() => {
    if (!signedIn) return;
    const refresh = () =>
      void queryClient.invalidateQueries({ queryKey: safetyKeys.reports(userId) });
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    const pushes = Notifications.addNotificationReceivedListener((notification) => {
      if (notificationTarget(notification.request.content.data)?.kind === 'report-decided')
        refresh();
    });
    return () => {
      appState.remove();
      pushes.remove();
    };
  }, [queryClient, signedIn, userId]);
}

/**
 * Opening Your reports marks its decisions seen, so Profile's count and the tab badge go at once.
 * The screen remembers which were new when it opened and keeps their "New" tag while it's open.
 */
export function useMarkReportsSeen() {
  const { client } = useAuth();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await client.rpc('mark_reports_seen');
      if (error) throw error;
      return z.number().int().min(0).parse(data);
    },
    onSuccess: (changed) => {
      if (changed === 0) return;
      queryClient.setQueryData<MyReport[]>(safetyKeys.reports(userId), (reports) =>
        reports?.map((report) => ({ ...report, isNew: false })),
      );
    },
  });
}

// ---- Blocked people -------------------------------------------------------------------------

export type BlockedPerson = {
  id: string;
  name: string;
  avatarUrl: string | null;
  /** Their account is closed (6.1aa): they're away, and deleted after 30 days. */
  closed: boolean;
  blockedAt: string;
};

const blockedRow = z.object({
  person_id: z.string().uuid(),
  display_name: z.string(),
  avatar_path: z.string().nullable(),
  closed: z.boolean(),
  blocked_at: z.string(),
});

export function toBlockedPeople(
  rows: unknown,
  avatarUrl: (path: string) => string,
): BlockedPerson[] {
  return z
    .array(blockedRow)
    .parse(rows)
    .map((row) => ({
      id: row.person_id,
      name: row.display_name,
      avatarUrl: row.avatar_path ? avatarUrl(row.avatar_path) : null,
      closed: row.closed,
      blockedAt: row.blocked_at,
    }));
}

/** The people the caller blocked, newest first. */
export function useBlockedPeople(enabled = true) {
  const { client, session } = useAuth();
  const userId = useUserId();
  return useQuery({
    queryKey: safetyKeys.blocked(userId),
    queryFn: async () => {
      const { data, error } = await client.rpc('my_blocked_people');
      if (error) throw error;
      return toBlockedPeople(
        data,
        (path) => client.storage.from('avatars').getPublicUrl(path).data.publicUrl,
      );
    },
    enabled: enabled && session !== null,
    retry: shouldRetry,
  });
}

/**
 * Unblock someone from the list: their own row goes (RLS), they leave the list at once, and the
 * groups' feeds reload with that person's posts again. Goes back if it fails.
 */
export function useUnblock() {
  const { client } = useAuth();
  const userId = useUserId();
  const queryClient = useQueryClient();
  const key = safetyKeys.blocked(userId);
  return useMutation({
    mutationFn: async (personId: string) => {
      const { error } = await client.from('user_blocks').delete().eq('blocked_id', personId);
      if (error) throw error;
    },
    onMutate: async (personId) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<BlockedPerson[]>(key);
      queryClient.setQueryData<BlockedPerson[]>(key, (people) =>
        people?.filter((person) => person.id !== personId),
      );
      return { previous };
    },
    onError: (_error, _personId, context) => {
      queryClient.setQueryData(key, context?.previous);
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: safetyKeys.all }),
        // Feeds, unread counts and members' sheets (groupsKeys.all, without importing groups).
        queryClient.invalidateQueries({ queryKey: ['groups'] }),
      ]),
  });
}
