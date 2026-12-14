import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { addDays, deviceTimeZone, localDate, now, type RelativeDay } from '@/lib/dates';
import { isOfflineError } from '@/lib/errors';
import type { AppSupabaseClient } from '@/lib/supabase';

/** One query-key factory per feature (CLAUDE.md). */
export const homeKeys = {
  all: ['home'] as const,
  studies: (userId: string) => [...homeKeys.all, 'studies', userId] as const,
  /** The special study cards (6.1g, R14). */
  specials: (userId: string) => [...homeKeys.all, 'specials', userId] as const,
};

// home_studies() rows (SPEC §6). Validated: the app depends on this shape.
const homeStudyRow = z.object({
  id: z.string().uuid(),
  study_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  relative_day: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
  title: z.string(),
  cover_path: z.string().nullable(),
  express_url: z.string(),
  scripture_ref: z.string().nullable(),
  // Added 2026-12-01 (home cards). Optional so a backend without that migration still loads.
  summary: z.string().nullable().optional(),
});
const homeStudyRows = z.array(homeStudyRow);

export type HomeStudy = {
  id: string;
  title: string;
  scriptureRef: string | null;
  /** The optional short summary from the Form (at most 300 characters there); null when empty. */
  summary: string | null;
  coverUrl: string | null;
};

export type HomePage = { relativeDay: RelativeDay; date: string; study: HomeStudy | null };

/**
 * Server rows → exactly three pages (yesterday, today, tomorrow); a day without a study keeps its
 * page with `study: null`. "Today" comes from the server's rows when there are any (it uses the
 * profile timezone); otherwise from the phone (`deviceToday`).
 */
export function toHomePages(
  rows: unknown,
  deviceToday: string,
  coverUrl: (path: string) => string,
): HomePage[] {
  const parsed = homeStudyRows.parse(rows);
  const anchor = parsed[0];
  const today = anchor ? addDays(anchor.study_date, -anchor.relative_day) : deviceToday;
  return ([-1, 0, 1] as const).map((relativeDay) => {
    const found = parsed.find((r) => r.relative_day === relativeDay);
    return {
      relativeDay,
      date: addDays(today, relativeDay),
      study: found
        ? {
            id: found.id,
            title: found.title,
            scriptureRef: found.scripture_ref,
            summary: found.summary?.trim() || null,
            coverUrl: found.cover_path ? coverUrl(found.cover_path) : null,
          }
        : null,
    };
  });
}

export async function fetchHomePages(client: AppSupabaseClient): Promise<HomePage[]> {
  const { data, error } = await client.rpc('home_studies');
  if (error) throw error;
  return toHomePages(
    data,
    localDate(now(), deviceTimeZone()),
    (path) => client.storage.from('study-covers').getPublicUrl(path).data.publicUrl,
  );
}

/** Offline won't fix itself in a second, so don't retry it; other failures get one retry. */
export function shouldRetryHome(failures: number, error: unknown): boolean {
  return !isOfflineError(error) && failures < 1;
}

/** The three home pages. Keeps the last good data when a refresh fails (offline). */
export function useHomePages() {
  const { client, session } = useAuth();
  const userId = session?.user.id ?? 'signed-out';
  return useQuery({
    queryKey: homeKeys.studies(userId),
    queryFn: () => fetchHomePages(client),
    retry: shouldRetryHome,
  });
}
