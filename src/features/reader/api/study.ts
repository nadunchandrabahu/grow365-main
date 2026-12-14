import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { readerUrl } from '@/features/reader/lib/readerUrl';
import { isOfflineError } from '@/lib/errors';
import type { AppSupabaseClient } from '@/lib/supabase';

/** One query-key factory per feature (CLAUDE.md). */
export const readerKeys = {
  all: ['reader'] as const,
  study: (userId: string, studyId: string) =>
    [...readerKeys.all, 'study', userId, studyId] as const,
};

// get_study() rows (SPEC §6). Validated: the reader loads the URL it's given, so it must be https.
const httpsUrl = z
  .string()
  .url()
  .refine((value) => value.startsWith('https://'), 'The study page must be https');

const getStudyRows = z
  .array(
    z.object({
      id: z.string().uuid(),
      study_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      title: z.string(),
      cover_path: z.string().nullable(),
      express_url: httpsUrl,
      scripture_ref: z.string().nullable(),
      reader_mode: z.string(),
      // 6.1g. Optional so a backend without that migration still loads.
      special_label: z.string().nullable().optional(),
    }),
  )
  .length(1);

export type ReaderStudy = {
  id: string;
  title: string;
  date: string;
  scriptureRef: string | null;
  coverUrl: string | null;
  /** The study's own page (the navigation allowlist's reference). */
  studyUrl: string;
  /** What the WebView loads: studyUrl in the server's reader mode. */
  pageUrl: string;
  /** A special's label ("Christmas"), or null for a daily study (6.1g, R14). */
  specialLabel: string | null;
};

export function toReaderStudy(rows: unknown, coverUrl: (path: string) => string): ReaderStudy {
  const [row] = getStudyRows.parse(rows);
  if (!row) throw new Error('get_study returned no row');
  return {
    id: row.id,
    title: row.title,
    date: row.study_date,
    scriptureRef: row.scripture_ref,
    coverUrl: row.cover_path ? coverUrl(row.cover_path) : null,
    studyUrl: row.express_url,
    pageUrl: readerUrl(row.express_url, row.reader_mode),
    specialLabel: row.special_label ?? null,
  };
}

async function fetchStudy(client: AppSupabaseClient, studyId: string): Promise<ReaderStudy> {
  const { data, error } = await client.rpc('get_study', { p_study_id: studyId });
  if (error) throw error;
  return toReaderStudy(
    data,
    (path) => client.storage.from('study-covers').getPublicUrl(path).data.publicUrl,
  );
}

/** Offline won't fix itself in a second, and a study the person can't open won't either. */
export function shouldRetryStudy(failures: number, error: unknown): boolean {
  const notAccessible =
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    error.message === 'STUDY_NOT_ACCESSIBLE';
  return !isOfflineError(error) && !notAccessible && failures < 1;
}

/** The study the reader opens, checked by the server (R1/R2). */
export function useStudy(studyId: string) {
  const { client, session } = useAuth();
  const userId = session?.user.id ?? 'signed-out';
  return useQuery({
    queryKey: readerKeys.study(userId, studyId),
    queryFn: () => fetchStudy(client, studyId),
    retry: shouldRetryStudy,
  });
}

/** What the server says after a report: is the view completed, and the streak (R3, R4). */
export type ViewReport = { completed: boolean; currentStreak: number };

const viewReportRows = z
  .array(z.object({ completed: z.boolean(), current_streak: z.number().int().min(0) }))
  .length(1);

/** R3: adds foreground seconds to the caller's view. Returns completion and the current streak. */
export async function recordStudyView(
  client: AppSupabaseClient,
  studyId: string,
  seconds: number,
): Promise<ViewReport> {
  const { data, error } = await client.rpc('record_study_view', {
    p_study_id: studyId,
    p_seconds: seconds,
  });
  if (error) throw error;
  const [row] = viewReportRows.parse(data);
  if (!row) throw new Error('record_study_view returned no row');
  return { completed: row.completed, currentStreak: row.current_streak };
}
