import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { removeReportedGroupImageFile } from '@/features/groups/api/groupImage';
import { groupsKeys } from '@/features/groups/api/groups';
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
    }));
}

/** "1 open report", "3 open reports". */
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
 * resolve_report: dismiss, hide the reported post (post reports), remove a reported group's
 * picture (group reports, 6.1c), or mark it handled. For a picture, `imagePath` is the file to
 * remove once the server has cleared it (best effort, as for every old picture).
 */
export function useResolveReport() {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      reportId,
      action,
      imagePath = null,
    }: {
      reportId: string;
      action: ResolveAction;
      imagePath?: string | null;
    }) => {
      const { error } = await client.rpc('resolve_report', {
        p_report_id: reportId,
        p_action: action,
      });
      if (error) throw error;
      if (action === 'remove_group_image') await removeReportedGroupImageFile(client, imagePath);
    },
    onSuccess: () => {
      // A hidden post leaves every feed; a removed picture leaves every list.
      void queryClient.invalidateQueries({ queryKey: groupsKeys.all });
      return queryClient.invalidateQueries({ queryKey: moderationKeys.all });
    },
  });
}
