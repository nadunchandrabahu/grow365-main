import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { isOfflineError } from '@/lib/errors';
import type { AppSupabaseClient } from '@/lib/supabase';

/** One query-key factory per feature (CLAUDE.md). */
export const streakKeys = {
  all: ['streak'] as const,
  mine: (userId: string) => [...streakKeys.all, 'mine', userId] as const,
  /** The studies in the current streak (6.1ai). Under `all`, so the reader refreshes it too. */
  days: (userId: string) => [...streakKeys.all, 'days', userId] as const,
  /** The studies in the longest streak ever (6.1aj). Under `all` too. */
  longestDays: (userId: string) => [...streakKeys.all, 'longest-days', userId] as const,
};

// get_my_streak() rows (SPEC §6, R4): always exactly one row.
const streakRows = z
  .array(
    z.object({
      current: z.number().int().min(0),
      longest: z.number().int().min(0),
      today_completed: z.boolean(),
    }),
  )
  .length(1);

export type Streak = { current: number; longest: number; todayCompleted: boolean };

export function toStreak(rows: unknown): Streak {
  const [row] = streakRows.parse(rows);
  // `.length(1)` guarantees the row; this keeps TypeScript strict without a non-null assertion.
  if (!row) throw new Error('get_my_streak returned no row');
  return { current: row.current, longest: row.longest, todayCompleted: row.today_completed };
}

async function fetchStreak(client: AppSupabaseClient): Promise<Streak> {
  const { data, error } = await client.rpc('get_my_streak');
  if (error) throw error;
  return toStreak(data);
}

/** Offline won't fix itself in a second, so don't retry it; other failures get one retry. */
export function shouldRetryStreak(failures: number, error: unknown): boolean {
  return !isOfflineError(error) && failures < 1;
}

// my_streak_days() rows (SPEC §6, 6.1ai): the studies in the current streak, newest first.
const streakDayRows = z.array(
  z.object({
    study_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    study_id: z.string().uuid(),
    title: z.string(),
    scripture_ref: z.string().nullable(),
    cover_path: z.string().nullable(),
    can_open: z.boolean(),
  }),
);

export type StreakDay = {
  /** The day the study was for (R1a), not the day it was read. */
  date: string;
  studyId: string;
  title: string;
  scriptureRef: string | null;
  coverUrl: string | null;
  /** Whether the reader would open it now (R1 window, or R2 through a save, entry or post). */
  canOpen: boolean;
};

export function toStreakDays(rows: unknown, coverUrl: (path: string) => string): StreakDay[] {
  return streakDayRows.parse(rows).map((row) => ({
    date: row.study_date,
    studyId: row.study_id,
    title: row.title,
    scriptureRef: row.scripture_ref?.trim() || null,
    coverUrl: row.cover_path ? coverUrl(row.cover_path) : null,
    canOpen: row.can_open,
  }));
}

async function fetchStreakDays(
  client: AppSupabaseClient,
  rpc: 'my_streak_days' | 'my_longest_streak_days',
): Promise<StreakDay[]> {
  const { data, error } = await client.rpc(rpc);
  if (error) throw error;
  return toStreakDays(
    data,
    (path) => client.storage.from('study-covers').getPublicUrl(path).data.publicUrl,
  );
}

/** The studies in the caller's current streak, newest first (the streak page, 6.1ai). */
export function useStreakDays() {
  const { client, session } = useAuth();
  const userId = session?.user.id ?? 'signed-out';
  return useQuery({
    queryKey: streakKeys.days(userId),
    queryFn: () => fetchStreakDays(client, 'my_streak_days'),
    retry: shouldRetryStreak,
  });
}

/**
 * The studies in the caller's longest streak ever, newest first (6.1aj): on a tie the later run,
 * so while the current streak is the record, these are its days.
 */
export function useLongestStreakDays() {
  const { client, session } = useAuth();
  const userId = session?.user.id ?? 'signed-out';
  return useQuery({
    queryKey: streakKeys.longestDays(userId),
    queryFn: () => fetchStreakDays(client, 'my_longest_streak_days'),
    retry: shouldRetryStreak,
  });
}

/** The caller's streak (R4). The reader invalidates it when a view completes. */
export function useStreak() {
  const { client, session } = useAuth();
  const userId = session?.user.id ?? 'signed-out';
  return useQuery({
    queryKey: streakKeys.mine(userId),
    queryFn: () => fetchStreak(client),
    retry: shouldRetryStreak,
  });
}
