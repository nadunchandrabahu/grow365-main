import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { isOfflineError } from '@/lib/errors';
import { clockTimeText, parseClockTime, type ClockTime } from '@/lib/dates';
import type { AppSupabaseClient } from '@/lib/supabase';

/**
 * The caller's notification settings (R9, SPEC §4 notification_prefs; task 5.3). Read and
 * upserted straight to the table under own-row RLS. No row yet means the R9 defaults.
 */

/** One query-key factory per feature (CLAUDE.md). */
export const notificationKeys = {
  all: ['notifications'] as const,
  prefs: (userId: string) => [...notificationKeys.all, 'prefs', userId] as const,
  offer: (userId: string) => [...notificationKeys.all, 'offer', userId] as const,
};

export type NotificationPrefs = {
  reminderEnabled: boolean;
  /** On the phone's clock. */
  reminderTime: ClockTime;
  groupMessages: boolean;
  groupQuestions: boolean;
  groupPrayer: boolean;
  /** "I did it" shares in the person's groups (6.1f, R13). */
  groupPractice: boolean;
  /** 6.1ab: a push when a moderator decides on something the person reported. */
  reportUpdates: boolean;
};

/** R9: the reminder is off (07:00) until the person turns it on; group activity is on. */
export const DEFAULT_PREFS: NotificationPrefs = {
  reminderEnabled: false,
  reminderTime: { hour: 7, minute: 0 },
  groupMessages: true,
  groupQuestions: true,
  groupPrayer: true,
  groupPractice: true,
  reportUpdates: true,
};

const PREFS_COLUMNS =
  'daily_reminder_enabled, daily_reminder_time, group_messages, group_questions, group_prayer, group_practice, report_updates';

const prefsRow = z.object({
  daily_reminder_enabled: z.boolean(),
  daily_reminder_time: z.string(),
  group_messages: z.boolean(),
  group_questions: z.boolean(),
  group_prayer: z.boolean(),
  // Absent from a server before 6.1f: on, the default.
  group_practice: z.boolean().optional(),
  // Absent from a server before 6.1ab: on, the default.
  report_updates: z.boolean().optional(),
});

export function toNotificationPrefs(row: unknown): NotificationPrefs {
  if (row === null || row === undefined) return DEFAULT_PREFS;
  const parsed = prefsRow.parse(row);
  return {
    reminderEnabled: parsed.daily_reminder_enabled,
    reminderTime: parseClockTime(parsed.daily_reminder_time) ?? DEFAULT_PREFS.reminderTime,
    groupMessages: parsed.group_messages,
    groupQuestions: parsed.group_questions,
    groupPrayer: parsed.group_prayer,
    groupPractice: parsed.group_practice ?? true,
    reportUpdates: parsed.report_updates ?? true,
  };
}

type PrefsColumns = Partial<{
  daily_reminder_enabled: boolean;
  daily_reminder_time: string;
  group_messages: boolean;
  group_questions: boolean;
  group_prayer: boolean;
  group_practice: boolean;
  report_updates: boolean;
}>;

/** Only the settings that changed go to the server, so two quick changes can't undo each other. */
export function toPrefsColumns(patch: Partial<NotificationPrefs>): PrefsColumns {
  const columns: PrefsColumns = {};
  if (patch.reminderEnabled !== undefined) columns.daily_reminder_enabled = patch.reminderEnabled;
  if (patch.reminderTime !== undefined)
    columns.daily_reminder_time = clockTimeText(patch.reminderTime);
  if (patch.groupMessages !== undefined) columns.group_messages = patch.groupMessages;
  if (patch.groupQuestions !== undefined) columns.group_questions = patch.groupQuestions;
  if (patch.groupPrayer !== undefined) columns.group_prayer = patch.groupPrayer;
  if (patch.groupPractice !== undefined) columns.group_practice = patch.groupPractice;
  if (patch.reportUpdates !== undefined) columns.report_updates = patch.reportUpdates;
  return columns;
}

async function fetchPrefs(client: AppSupabaseClient, userId: string): Promise<NotificationPrefs> {
  const { data, error } = await client
    .from('notification_prefs')
    .select(PREFS_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return toNotificationPrefs(data);
}

/** A save that RLS filtered out returns no row rather than an error: treat it as a failure. */
export class PrefsNotSavedError extends Error {
  constructor() {
    super('PREFS_NOT_SAVED');
    this.name = 'PrefsNotSavedError';
  }
}

async function savePrefs(
  client: AppSupabaseClient,
  userId: string,
  patch: Partial<NotificationPrefs>,
): Promise<NotificationPrefs> {
  const { data, error } = await client
    .from('notification_prefs')
    .upsert({ user_id: userId, ...toPrefsColumns(patch) }, { onConflict: 'user_id' })
    .select(PREFS_COLUMNS)
    .single();
  if (error) throw error;
  if (data === null) throw new PrefsNotSavedError();
  return toNotificationPrefs(data);
}

/** Offline won't fix itself in a second, so don't retry it; other failures get one retry. */
function shouldRetry(failures: number, error: unknown): boolean {
  return !isOfflineError(error) && failures < 1;
}

export function useNotificationPrefs() {
  const { client, session } = useAuth();
  const userId = session?.user.id ?? 'signed-out';
  return useQuery({
    queryKey: notificationKeys.prefs(userId),
    queryFn: () => fetchPrefs(client, userId),
    enabled: session !== null,
    retry: shouldRetry,
  });
}

/**
 * Saves a change. The screen shows it at once (optimistic); if the save fails it goes back to
 * what the server has, and the caller shows why. Saves run one at a time, in order.
 */
export function useSaveNotificationPrefs() {
  const { client, session } = useAuth();
  const queryClient = useQueryClient();
  const userId = session?.user.id ?? 'signed-out';
  const key = notificationKeys.prefs(userId);
  return useMutation({
    mutationFn: (patch: Partial<NotificationPrefs>) => savePrefs(client, userId, patch),
    scope: { id: 'notification-prefs' },
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<NotificationPrefs>(key);
      queryClient.setQueryData<NotificationPrefs>(key, {
        ...(previous ?? DEFAULT_PREFS),
        ...patch,
      });
      return { previous };
    },
    onError: (_error, _patch, context) => {
      queryClient.setQueryData(key, context?.previous);
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onSuccess: (saved) => queryClient.setQueryData(key, saved),
  });
}
