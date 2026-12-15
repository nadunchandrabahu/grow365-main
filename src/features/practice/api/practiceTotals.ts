import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { shouldRetryGroups, useUserId } from '@/features/groups/api/groups';
import { practiceKeys } from '@/features/practice/api/practice';
import { deviceTimeZone, localDate, now } from '@/lib/dates';

/**
 * "Did its today" on Lou's updates (the human's request, 2026-12-15; SPEC R16): how many "Did
 * it"s everyone has said, per day, each on its sayer's own date. Numbers only.
 */
export type DayTotal = { day: string; total: number; isToday: boolean };
export type PracticeTotals = {
  /** The caller's last seven days, oldest first, ending on their today. */
  days: DayTotal[];
  today: DayTotal;
  /** The seven days added up. */
  week: number;
};

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const count = z.number().int().nonnegative();

const totalsResult = z
  .array(z.object({ day: isoDay, total: count, is_today: z.boolean() }))
  .min(1)
  .max(31);

/** practice_totals' rows → the card's numbers. */
export function toPracticeTotals(data: unknown): PracticeTotals {
  const days = totalsResult
    .parse(data)
    .map((row) => ({ day: row.day, total: row.total, isToday: row.is_today }));
  const today = days.find((d) => d.isToday) ?? days[days.length - 1];
  if (!today) throw new Error('practice_totals returned no days');
  return { days, today, week: days.reduce((sum, d) => sum + d.total, 0) };
}

/** A change Realtime delivers from practice_day_totals: one day's new total. */
export const liveTotal = z.object({ day: isoDay, total: count });
export type LiveTotal = z.infer<typeof liveTotal>;

/**
 * Puts a live total into the card's numbers. A day outside the seven (someone already on
 * tomorrow in UTC+14) changes nothing: the same object comes back.
 */
export function applyLiveTotal(totals: PracticeTotals, change: LiveTotal): PracticeTotals {
  const index = totals.days.findIndex((d) => d.day === change.day);
  const current = totals.days[index];
  if (!current || current.total === change.total) return totals;
  const days = totals.days.map((d, i) => (i === index ? { ...d, total: change.total } : d));
  const today = days.find((d) => d.isToday) ?? totals.today;
  return { days, today, week: days.reduce((sum, d) => sum + d.total, 0) };
}

/** The phone's local day: a new day asks the server again. */
function today(): string {
  return localDate(now(), deviceTimeZone());
}

/** The caller's last seven days of everyone's "Did it"s. */
export function usePracticeTotals(enabled = true) {
  const { client } = useAuth();
  const userId = useUserId();
  return useQuery({
    queryKey: practiceKeys.totals(userId, today()),
    queryFn: async (): Promise<PracticeTotals> => {
      const { data, error } = await client.rpc('practice_totals');
      if (error) throw error;
      return toPracticeTotals(data);
    },
    enabled,
    retry: shouldRetryGroups,
  });
}

/**
 * Keeps the totals moving while the card is on screen (`enabled`): every change anyone's "Did
 * it" makes arrives through Realtime and goes straight into the numbers, and coming back to the
 * app asks again (changes missed while away). True once the live link is up, so the card can
 * say "Live".
 */
export function usePracticeTotalsLive(enabled: boolean): boolean {
  const { client } = useAuth();
  const userId = useUserId();
  const queryClient = useQueryClient();
  const [joined, setJoined] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const key = practiceKeys.totalsFor(userId);
    const channel = client
      .channel(`practice-totals:${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'practice_day_totals' },
        (payload: { new?: unknown }) => {
          const change = liveTotal.safeParse(payload.new);
          if (!change.success) return;
          queryClient.setQueriesData<PracticeTotals>({ queryKey: key }, (old) =>
            old ? applyLiveTotal(old, change.data) : old,
          );
        },
      )
      .subscribe((status: string) => setJoined(status === 'SUBSCRIBED'));
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void queryClient.invalidateQueries({ queryKey: key });
    });
    return () => {
      appState.remove();
      setJoined(false);
      void client.removeChannel(channel);
    };
  }, [client, enabled, queryClient, userId]);
  return enabled && joined;
}
