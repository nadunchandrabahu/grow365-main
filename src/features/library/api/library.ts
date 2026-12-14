import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { isOfflineError } from '@/lib/errors';
import type { AppSupabaseClient } from '@/lib/supabase';

/** One query-key factory per feature (CLAUDE.md). */
export const libraryKeys = {
  all: ['library'] as const,
  list: (userId: string) => [...libraryKeys.all, 'list', userId] as const,
};

// my_library() rows (SPEC §6, task 3.3). Validated: the app depends on this shape.
const libraryRow = z.object({
  study_id: z.string().uuid(),
  study_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  title: z.string(),
  cover_path: z.string().nullable(),
  bookmarked: z.boolean(),
  journal_count: z.number().int().min(0),
  post_count: z.number().int().min(0),
  accessible: z.boolean(),
  // 6.1g. Optional so a backend without that migration still loads.
  special_label: z.string().nullable().optional(),
});
const libraryRows = z.array(libraryRow);

/** A study in My Studies: one the person bookmarked or wrote about (R2). */
export type LibraryStudy = {
  id: string;
  date: string;
  title: string;
  coverUrl: string | null;
  bookmarked: boolean;
  journalCount: number;
  postCount: number;
  /** The server's R1/R2 decision: false only behind the paywall (Phase 7). */
  accessible: boolean;
  /** A special's label ("Christmas"), or null for a daily study (6.1g, R14). */
  specialLabel: string | null;
};

export function toLibraryStudies(
  rows: unknown,
  coverUrl: (path: string) => string,
): LibraryStudy[] {
  return libraryRows.parse(rows).map((row) => ({
    id: row.study_id,
    date: row.study_date,
    title: row.title,
    coverUrl: row.cover_path ? coverUrl(row.cover_path) : null,
    bookmarked: row.bookmarked,
    journalCount: row.journal_count,
    postCount: row.post_count,
    accessible: row.accessible,
    specialLabel: row.special_label ?? null,
  }));
}

/** True when the study is in the library for another reason than its bookmark. */
export function keptWithoutBookmark(study: LibraryStudy): boolean {
  return study.journalCount + study.postCount > 0;
}

/** The library after the person adds or removes a bookmark (what the server will return). */
export function withBookmark(
  library: LibraryStudy[],
  study: Pick<LibraryStudy, 'id' | 'date' | 'title' | 'coverUrl' | 'specialLabel'>,
  bookmarked: boolean,
): LibraryStudy[] {
  const existing = library.find((item) => item.id === study.id);
  if (bookmarked) {
    if (existing) {
      return library.map((item) => (item.id === study.id ? { ...item, bookmarked: true } : item));
    }
    const added: LibraryStudy = {
      // Only the library's fields (the reader passes its whole study).
      id: study.id,
      date: study.date,
      title: study.title,
      coverUrl: study.coverUrl,
      bookmarked: true,
      journalCount: 0,
      postCount: 0,
      // It can only be bookmarked while it's open to the person.
      accessible: true,
      specialLabel: study.specialLabel,
    };
    // Newest study first, like the server; on one date the daily study before a special (6.1g).
    return [...library, added].sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        Number(a.specialLabel !== null) - Number(b.specialLabel !== null),
    );
  }
  if (!existing) return library;
  if (!keptWithoutBookmark(existing)) return library.filter((item) => item.id !== study.id);
  return library.map((item) => (item.id === study.id ? { ...item, bookmarked: false } : item));
}

/** Offline won't fix itself in a second, so don't retry it; other failures get one retry. */
export function shouldRetryLibrary(failures: number, error: unknown): boolean {
  return !isOfflineError(error) && failures < 1;
}

async function fetchLibrary(client: AppSupabaseClient): Promise<LibraryStudy[]> {
  const { data, error } = await client.rpc('my_library');
  if (error) throw error;
  return toLibraryStudies(
    data,
    (path) => client.storage.from('study-covers').getPublicUrl(path).data.publicUrl,
  );
}

function useUserId() {
  const { session } = useAuth();
  return session?.user.id ?? 'signed-out';
}

/** My Studies: every study the person has bookmarked or written about, newest first. */
export function useMyLibrary() {
  const { client } = useAuth();
  const userId = useUserId();
  return useQuery({
    queryKey: libraryKeys.list(userId),
    queryFn: () => fetchLibrary(client),
    retry: shouldRetryLibrary,
  });
}

export type BookmarkInput = {
  study: Pick<LibraryStudy, 'id' | 'date' | 'title' | 'coverUrl' | 'specialLabel'>;
  bookmarked: boolean;
};

/**
 * Adds (add_bookmark, which checks access) or removes (owner-only RLS delete) the bookmark.
 * The library changes at once and goes back if the server says no.
 */
export function useSetBookmark() {
  const { client } = useAuth();
  const userId = useUserId();
  const queryClient = useQueryClient();
  const key = libraryKeys.list(userId);
  return useMutation({
    mutationFn: async ({ study, bookmarked }: BookmarkInput) => {
      if (bookmarked) {
        const { error } = await client.rpc('add_bookmark', { p_study_id: study.id });
        if (error) throw error;
        return;
      }
      const { error } = await client.from('bookmarks').delete().eq('study_id', study.id);
      if (error) throw error;
    },
    onMutate: async ({ study, bookmarked }: BookmarkInput) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<LibraryStudy[]>(key);
      if (previous) queryClient.setQueryData(key, withBookmark(previous, study, bookmarked));
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: libraryKeys.all }),
  });
}
