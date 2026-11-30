import { z } from 'zod';

/**
 * Where a tapped notification leads (R9). The data comes from our own notifications (the local
 * reminder, and group pushes from task 5.4), but it still crosses a boundary, so it's validated:
 * anything unexpected opens nothing.
 */
const targetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('daily-reminder') }),
  z.object({ kind: z.literal('group-post'), groupId: z.string().uuid() }),
]);

export type NotificationTarget = z.infer<typeof targetSchema>;

export function notificationTarget(data: unknown): NotificationTarget | null {
  const parsed = targetSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}
