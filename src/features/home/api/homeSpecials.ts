import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { homeKeys, shouldRetryHome } from '@/features/home/api/homeStudies';
import type { AppSupabaseClient } from '@/lib/supabase';

// home_specials() rows (SPEC §6, 6.1g). Validated: the app depends on this shape.
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const homeSpecialRow = z.object({
  id: z.string().uuid(),
  study_date: isoDate,
  special_label: z.string(),
  title: z.string(),
  cover_path: z.string().nullable(),
  scripture_ref: z.string().nullable(),
  summary: z.string().nullable(),
  opens_on: isoDate,
  closes_on: isoDate,
  is_open: z.boolean(),
});
const homeSpecialRows = z.array(homeSpecialRow);

/** A special open today: its own card after Tomorrow (R14). */
export type HomeSpecial = {
  id: string;
  /** The Form's Special answer ("Christmas"); show it with `specialBadge`. */
  label: string;
  studyDate: string;
  /** The last day it's open (inclusive). */
  closesOn: string;
  title: string;
  scriptureRef: string | null;
  summary: string | null;
  coverUrl: string | null;
};

/** The next special to open, for the empty card ("Next: Easter, from …"). */
export type NextSpecial = { label: string; opensOn: string };

export type HomeSpecials = { open: HomeSpecial[]; next: NextSpecial | null };

/** Server rows → the open specials (in the server's order: nearest date first) and the next one. */
export function toHomeSpecials(rows: unknown, coverUrl: (path: string) => string): HomeSpecials {
  const parsed = homeSpecialRows.parse(rows ?? []);
  const open = parsed
    .filter((row) => row.is_open)
    .map((row) => ({
      id: row.id,
      label: row.special_label,
      studyDate: row.study_date,
      closesOn: row.closes_on,
      title: row.title,
      scriptureRef: row.scripture_ref,
      summary: row.summary?.trim() || null,
      coverUrl: row.cover_path ? coverUrl(row.cover_path) : null,
    }));
  const upcoming = parsed.find((row) => !row.is_open);
  return {
    open,
    next: upcoming ? { label: upcoming.special_label, opensOn: upcoming.opens_on } : null,
  };
}

export async function fetchHomeSpecials(client: AppSupabaseClient): Promise<HomeSpecials> {
  const { data, error } = await client.rpc('home_specials');
  if (error) throw error;
  return toHomeSpecials(
    data,
    (path) => client.storage.from('study-covers').getPublicUrl(path).data.publicUrl,
  );
}

/** The special cards on Home. Keeps the last good data when a refresh fails (offline). */
export function useHomeSpecials() {
  const { client, session } = useAuth();
  const userId = session?.user.id ?? 'signed-out';
  return useQuery({
    queryKey: homeKeys.specials(userId),
    queryFn: () => fetchHomeSpecials(client),
    retry: shouldRetryHome,
  });
}
