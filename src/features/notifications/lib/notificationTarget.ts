import { z } from 'zod';

import { POST_KINDS } from '@/features/groups/lib/postKind';

/**
 * Where a tapped notification leads (R9). The data comes from our own notifications (the local
 * reminder, and group pushes from task 5.4), but it still crosses a boundary, so it's validated:
 * anything unexpected opens nothing. A group push says which tab to open (`tab`, 2026-12-02);
 * older pushes without it, or with a tab this app doesn't know, open the group's first tab.
 */
const targetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('daily-reminder') }),
  z.object({
    kind: z.literal('group-post'),
    groupId: z.string().uuid(),
    tab: z.enum(POST_KINDS).optional().catch(undefined),
  }),
  // 6.1ab: a moderator decided on something the person reported → Profile → Your reports.
  z.object({ kind: z.literal('report-decided') }),
]);

export type NotificationTarget = z.infer<typeof targetSchema>;

export function notificationTarget(data: unknown): NotificationTarget | null {
  const parsed = targetSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}
