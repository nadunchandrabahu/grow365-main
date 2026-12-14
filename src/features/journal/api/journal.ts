import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  keepPreviousData,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { libraryKeys } from '@/features/library/api/library';
import { isOfflineError } from '@/lib/errors';
import type { AppSupabaseClient } from '@/lib/supabase';

/** One query-key factory per feature (CLAUDE.md). */
export const journalKeys = {
  all: ['journal'] as const,
  /** Notes and "I did it"s together (6.1o), one list per filter. */
  feed: (userId: string, filter: JournalFilter) =>
    [...journalKeys.all, 'feed', userId, filter] as const,
  entry: (userId: string, entryId: string) =>
    [...journalKeys.all, 'entry', userId, entryId] as const,
  practice: (userId: string, practiceId: string) =>
    [...journalKeys.all, 'practice', userId, practiceId] as const,
};

/** What Entries shows (6.1o): everything, only notes, or only "I did it"s. */
export type JournalFilter = 'all' | 'note' | 'practice';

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

// journal_feed() rows (6.1o, SPEC §6): the person's notes and "I did it"s, newest first.
const sharedGroup = z.object({ id: z.string().uuid(), name: z.string() });
const feedRow = z.object({
  kind: z.enum(['note', 'practice']),
  id: z.string().uuid(),
  body: z.string(),
  study_id: z.string().uuid().nullable(),
  study_title: z.string().nullable(),
  study_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  special_label: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  shared_groups: z.array(sharedGroup).nullable(),
});
const feedRows = z.array(feedRow);

export type SharedGroup = z.infer<typeof sharedGroup>;

export type JournalFeedStudy = JournalStudyLink & { specialLabel: string | null };

/**
 * One line in Entries (6.1o): a note the person wrote, or an "I did it" they saved. An "I did it"
 * names the groups it's showing in (none when it was kept private, or every group's copy has
 * gone); a note has none.
 */
export type JournalItem = {
  kind: 'note' | 'practice';
  id: string;
  body: string;
  study: JournalFeedStudy | null;
  createdAt: string;
  updatedAt: string;
  groups: SharedGroup[];
};

export function toJournalItems(rows: unknown): JournalItem[] {
  return feedRows.parse(rows).map((row) => ({
    kind: row.kind,
    id: row.id,
    body: row.body,
    study: row.study_id
      ? {
          id: row.study_id,
          title: row.study_title,
          date: row.study_date,
          specialLabel: row.special_label,
        }
      : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    groups: row.shared_groups ?? [],
  }));
}

/** The cursor for the page after `page`, or undefined when `page` was the last one. */
export function nextJournalCursor(
  page: { createdAt: string; id: string }[],
): JournalCursor | undefined {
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
  filter: JournalFilter,
  cursor: JournalCursor | null,
): Promise<JournalItem[]> {
  const { data, error } = await client.rpc('journal_feed', {
    p_kind: filter === 'all' ? undefined : filter,
    p_before_created_at: cursor?.createdAt,
    p_before_id: cursor?.id,
    p_limit: JOURNAL_PAGE_SIZE,
  });
  if (error) throw error;
  return toJournalItems(data);
}

async function fetchJournalPractice(
  client: AppSupabaseClient,
  practiceId: string,
): Promise<JournalItem | null> {
  const { data, error } = await client.rpc('journal_feed', {
    p_id: practiceId,
    p_kind: 'practice',
  });
  if (error) throw error;
  return toJournalItems(data)[0] ?? null;
}

/** The items already loaded in any of Entries' lists, to open one at once. */
function cachedItem(
  queryClient: QueryClient,
  userId: string,
  kind: JournalItem['kind'],
  id: string,
): JournalItem | undefined {
  const lists = queryClient.getQueriesData<InfiniteData<JournalItem[]>>({
    queryKey: [...journalKeys.all, 'feed', userId],
  });
  for (const [, list] of lists) {
    const found = list?.pages.flat().find((item) => item.kind === kind && item.id === id);
    if (found) return found;
  }
  return undefined;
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

/** The caller's notes and "I did it"s (6.1o), newest first, a page at a time. */
export function useJournalFeed(filter: JournalFilter = 'all') {
  const { client } = useAuth();
  const userId = useUserId();
  return useInfiniteQuery({
    queryKey: journalKeys.feed(userId, filter),
    queryFn: ({ pageParam }) => fetchJournalPage(client, filter, pageParam),
    // Switching the filter keeps the last list (and its chips) on screen until the new one comes.
    placeholderData: keepPreviousData,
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
    initialData: (): JournalEntry | undefined => {
      if (entryId === null) return undefined;
      const item = cachedItem(queryClient, userId, 'note', entryId);
      return item
        ? {
            id: item.id,
            body: item.body,
            study: item.study
              ? { id: item.study.id, title: item.study.title, date: item.study.date }
              : null,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
          }
        : undefined;
    },
    initialDataUpdatedAt: 0,
  });
}

/**
 * One "I did it" for its page in the journal (6.1o). Starts from the copy already in Entries, then
 * confirms it with the server. `null` when it doesn't exist (deleted, or not the caller's).
 */
export function useJournalPractice(practiceId: string) {
  const { client } = useAuth();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: journalKeys.practice(userId, practiceId),
    queryFn: () => fetchJournalPractice(client, practiceId),
    enabled: practiceId !== '',
    retry: shouldRetryJournal,
    initialData: () => cachedItem(queryClient, userId, 'practice', practiceId),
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
