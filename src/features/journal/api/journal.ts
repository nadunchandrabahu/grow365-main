import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { libraryKeys } from '@/features/library/api/library';
import { isOfflineError } from '@/lib/errors';
import type { AppSupabaseClient } from '@/lib/supabase';

/** One query-key factory per feature (CLAUDE.md). */
export const journalKeys = {
  all: ['journal'] as const,
  list: (userId: string) => [...journalKeys.all, 'list', userId] as const,
  entry: (userId: string, entryId: string) =>
    [...journalKeys.all, 'entry', userId, entryId] as const,
};

/** R7: an entry is at most 10,000 characters (the server checks too). */
export const JOURNAL_MAX_LENGTH = 10_000;
export const JOURNAL_PAGE_SIZE = 30;

// list_journal_entries() rows (SPEC §6). Validated: the app depends on this shape.
const entryRow = z.object({
  id: z.string().uuid(),
  body: z.string(),
  study_id: z.string().uuid().nullable(),
  study_title: z.string().nullable(),
  study_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
const entryRows = z.array(entryRow);

export type JournalStudyLink = { id: string; title: string | null; date: string | null };

export type JournalEntry = {
  id: string;
  body: string;
  study: JournalStudyLink | null;
  createdAt: string;
  updatedAt: string;
};

export type JournalCursor = { createdAt: string; id: string };

export function toJournalEntries(rows: unknown): JournalEntry[] {
  return entryRows.parse(rows).map((row) => ({
    id: row.id,
    body: row.body,
    study: row.study_id ? { id: row.study_id, title: row.study_title, date: row.study_date } : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

/** The cursor for the page after `page`, or undefined when `page` was the last one. */
export function nextJournalCursor(page: JournalEntry[]): JournalCursor | undefined {
  const last = page.at(-1);
  if (!last || page.length < JOURNAL_PAGE_SIZE) return undefined;
  return { createdAt: last.createdAt, id: last.id };
}

/** Offline won't fix itself in a second, so don't retry it; other failures get one retry. */
export function shouldRetryJournal(failures: number, error: unknown): boolean {
  return !isOfflineError(error) && failures < 1;
}

async function fetchJournalPage(
  client: AppSupabaseClient,
  cursor: JournalCursor | null,
): Promise<JournalEntry[]> {
  const { data, error } = await client.rpc('list_journal_entries', {
    p_before_created_at: cursor?.createdAt,
    p_before_id: cursor?.id,
    p_limit: JOURNAL_PAGE_SIZE,
  });
  if (error) throw error;
  return toJournalEntries(data);
}

async function fetchJournalEntry(
  client: AppSupabaseClient,
  entryId: string,
): Promise<JournalEntry | null> {
  const { data, error } = await client.rpc('list_journal_entries', { p_entry_id: entryId });
  if (error) throw error;
  return toJournalEntries(data)[0] ?? null;
}

function useUserId() {
  const { session } = useAuth();
  return session?.user.id ?? 'signed-out';
}

/** The caller's entries, newest first, a page at a time. */
export function useJournalEntries() {
  const { client } = useAuth();
  const userId = useUserId();
  return useInfiniteQuery({
    queryKey: journalKeys.list(userId),
    queryFn: ({ pageParam }) => fetchJournalPage(client, pageParam),
    initialPageParam: null as JournalCursor | null,
    getNextPageParam: (lastPage) => nextJournalCursor(lastPage),
    retry: shouldRetryJournal,
  });
}

/**
 * One entry for the editor. Starts from the copy already in the list (so opening an entry is
 * instant and works offline), then confirms it with the server. `null` when it doesn't exist.
 */
export function useJournalEntry(entryId: string | null) {
  const { client } = useAuth();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: journalKeys.entry(userId, entryId ?? 'none'),
    queryFn: () => fetchJournalEntry(client, entryId ?? ''),
    enabled: entryId !== null,
    retry: shouldRetryJournal,
    initialData: () => {
      if (entryId === null) return undefined;
      const list = queryClient.getQueryData<InfiniteData<JournalEntry[]>>(journalKeys.list(userId));
      return list?.pages.flat().find((entry) => entry.id === entryId);
    },
    initialDataUpdatedAt: 0,
  });
}

export type SaveJournalEntryInput = {
  entryId: string | null;
  body: string;
  studyId: string | null;
};

/** Creates (entryId null) or updates an entry. Resolves with the entry's id. */
export function useSaveJournalEntry() {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ entryId, body, studyId }: SaveJournalEntryInput): Promise<string> => {
      if (entryId === null) {
        const { data, error } = await client.rpc('create_journal_entry', {
          p_body: body,
          p_study_id: studyId ?? undefined,
        });
        if (error) throw error;
        return z.string().uuid().parse(data);
      }
      const { error } = await client.rpc('update_journal_entry', {
        p_entry_id: entryId,
        p_body: body,
        // null removes the link; the generated type doesn't model a nullable argument.
        p_study_id: studyId as string,
      });
      if (error) throw error;
      return entryId;
    },
    // Linked entries also put studies in My Studies (task 3.3).
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: journalKeys.all }),
        queryClient.invalidateQueries({ queryKey: libraryKeys.all }),
      ]),
  });
}

/** Deletes one of the caller's entries (owner-only RLS). Already gone counts as done. */
export function useDeleteJournalEntry() {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (entryId: string) => {
      const { error } = await client.from('journal_entries').delete().eq('id', entryId);
      if (error) throw error;
    },
    // Linked entries also put studies in My Studies (task 3.3).
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: journalKeys.all }),
        queryClient.invalidateQueries({ queryKey: libraryKeys.all }),
      ]),
  });
}
