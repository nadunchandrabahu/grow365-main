import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { isOfflineError } from '@/lib/errors';
import type { AppSupabaseClient } from '@/lib/supabase';

/** One query-key factory per feature (CLAUDE.md). */
export const streakKeys = {
  all: ['streak'] as const,
  mine: (userId: string) => [...streakKeys.all, 'mine', userId] as const,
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
