import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { removeReportedGroupImageFile } from '@/features/groups/api/groupImage';
import { groupsKeys } from '@/features/groups/api/groups';
import { invalidateSafety } from '@/features/safety/api/safety';
import { isOfflineError } from '@/lib/errors';

/**
 * The moderation queue (task 4.4, R6). Moderators are `profiles.is_moderator` (set by the ministry
 * in the dashboard). The server decides everything: list_open_reports and resolve_report raise
 * NOT_ALLOWED for anyone else, so the app only hides the way in from people who aren't moderators.
 */
export const moderationKeys = {
  all: ['moderation'] as const,
  isModerator: (userId: string) => [...moderationKeys.all, 'is-moderator', userId] as const,
  reports: (userId: string) => [...moderationKeys.all, 'reports', userId] as const,
};

const reportRow = z.object({
  id: z.string().uuid(),
  reporter_id: z.string().uuid(),
  target_type: z.enum(['post', 'user', 'group']),
  target_id: z.string().uuid(),
  target_text: z.string().nullable(),
  reason: z.string(),
  created_at: z.string(),
  // 6.1ab: one row per reported thing.
  report_count: z.number().int().min(1),
  reasons: z.array(z.string()),
  group_id: z.string().uuid().nullable(),
  group_name: z.string().nullable(),
  author_name: z.string().nullable(),
});

export type ReportKind = 'post' | 'user' | 'group';
export type OpenReport = {
  id: string;
  kind: ReportKind;
  targetId: string;
  /** The post's words, the person's name or the group's name; null once it's gone. */
  targetText: string | null;
  reason: string;
  createdAt: string;
  /** How many people reported it (6.1ab: one decision settles them all). */
  reportCount: number;
  /** Every open report's reason, oldest first. */
  reasons: string[];
  /** A post's group, or the reported group. */
  groupName: string | null;
  /** Who wrote a reported post. */
  authorName: string | null;
};

export function toOpenReports(rows: unknown): OpenReport[] {
  return z
    .array(reportRow)
    .parse(rows)
    .map((row) => ({
      id: row.id,
      kind: row.target_type,
      targetId: row.target_id,
      targetText: row.target_text,
      reason: row.reason,
      createdAt: row.created_at,
      reportCount: row.report_count,
      reasons: row.reasons.length > 0 ? row.reasons : [row.reason],
      groupName: row.group_name,
      authorName: row.author_name,
    }));
}

/** "1 open report", "3 open reports" (one per reported thing since 6.1ab). */
export function openReportsLabel(count: number): string {
  return count === 1 ? '1 open report' : `${count} open reports`;
}

function shouldRetry(failures: number, error: unknown): boolean {
  return !isOfflineError(error) && failures < 1;
}

/** Whether the signed-in person is a moderator (their own profile row, by RLS). */
export function useIsModerator() {
  const { client, session } = useAuth();
  const userId = session?.user.id ?? 'signed-out';
  return useQuery({
    queryKey: moderationKeys.isModerator(userId),
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await client
        .from('profiles')
        .select('is_moderator')
        .eq('id', userId)
        .maybeSingle();
      if (error) throw error;
      return z.object({ is_moderator: z.boolean() }).nullable().parse(data)?.is_moderator ?? false;
    },
    enabled: session !== null,
    retry: shouldRetry,
  });
}

/** list_open_reports(): oldest first. Moderators only. */
export function useOpenReports(enabled = true) {
  const { client, session } = useAuth();
  const userId = session?.user.id ?? 'signed-out';
  return useQuery({
    queryKey: moderationKeys.reports(userId),
    queryFn: async () => {
      const { data, error } = await client.rpc('list_open_reports');
      if (error) throw error;
      return toOpenReports(data);
    },
    enabled,
    retry: shouldRetry,
  });
}

export type ResolveAction = 'dismiss' | 'hide_post' | 'actioned' | 'remove_group_image';

/**
 * resolve_report: keep it up (dismiss: `note`, the reason, is required), remove the reported post
 * (post reports), remove a reported group's picture (group reports, 6.1c), or mark it dealt with.
 * `note` is the message every person who reported it sees (6.1ab); one decision settles them all.
 * For a picture, `imagePath` is the file to remove once the server has cleared it (best effort, as
 * for every old picture).
 */
export function useResolveReport() {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      reportId,
      action,
      note,
      imagePath = null,
    }: {
      reportId: string;
      action: ResolveAction;
      note: string | null;
      imagePath?: string | null;
    }) => {
      const { error } = await client.rpc('resolve_report', {
        p_report_id: reportId,
        p_action: action,
        p_note: note ?? '',
      });
      if (error) throw error;
      if (action === 'remove_group_image') await removeReportedGroupImageFile(client, imagePath);
    },
    onSuccess: () => {
      // A hidden post leaves every feed; a removed picture leaves every list; a moderator's own
      // reports may have been settled too.
      void queryClient.invalidateQueries({ queryKey: groupsKeys.all });
      void invalidateSafety(queryClient);
      return queryClient.invalidateQueries({ queryKey: moderationKeys.all });
    },
  });
}
