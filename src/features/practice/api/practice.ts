import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { invalidateGroups, shouldRetryGroups, useUserId } from '@/features/groups/api/groups';
import { journalKeys } from '@/features/journal/api/journal';
import { libraryKeys } from '@/features/library/api/library';
import { deviceTimeZone, localDate, now } from '@/lib/dates';

/** One query-key factory per feature (CLAUDE.md). */
export const practiceKeys = {
  all: ['practice'] as const,
  /** Per local day, so a new day asks the server again whether today's is done (6.1h). */
  status: (userId: string, day: string) => [...practiceKeys.all, 'status', userId, day] as const,
  /** Everyone's "Did it"s per day (Lou's updates, 2026-12-15), per account and local day. */
  totalsFor: (userId: string) => [...practiceKeys.all, 'totals', userId] as const,
  totals: (userId: string, day: string) => [...practiceKeys.totalsFor(userId), day] as const,
};

/** The phone's local day, the status's key. */
function today(): string {
  return localDate(now(), deviceTimeZone());
}

/** The note's limits, as the server checks them (private.valid_practice_note, R13). */
export const PRACTICE_NOTE_MAX = 1000;

/** The note: optional (2026-12-15; blank is saved as no words), at most 1,000 characters (R13). */
export const practiceNoteSchema = z
  .string()
  .trim()
  .max(
    PRACTICE_NOTE_MAX,
    `Keep it to ${PRACTICE_NOTE_MAX.toLocaleString('en')} characters or fewer.`,
  );

const countResult = z.number().int().nonnegative();

const statusResult = z
  .array(
    z.object({
      practice_count: countResult,
      done_today: z.boolean(),
      today_study_id: z.string().uuid().nullable(),
    }),
  )
  .length(1);

/**
 * The caller's "I did it" count, whether today's is done (practice_status, R13, 6.1h), and the
 * study it was for (6.1k; null when none is done, or its study has gone).
 */
export type PracticeStatus = { count: number; doneToday: boolean; todayStudyId: string | null };

/**
 * Where one study's "I did it" stands once today's is done (6.1k): `done` for the study it was
 * for ("Done today" with a tick), `used` for every other one (greyed out), null while it isn't.
 */
export function doneTodayFor(
  status: PracticeStatus | undefined,
  studyId: string,
): 'done' | 'used' | null {
  if (!status?.doneToday) return null;
  return status.todayStudyId === studyId ? 'done' : 'used';
}

function usePracticeStatusQuery<T>(select: (status: PracticeStatus) => T) {
  const { client } = useAuth();
  const userId = useUserId();
  return useQuery({
    queryKey: practiceKeys.status(userId, today()),
    queryFn: async (): Promise<PracticeStatus> => {
      const { data, error } = await client.rpc('practice_status');
      if (error) throw error;
      const [row] = statusResult.parse(data);
      if (!row) throw new Error('practice_status returned no row');
      return {
        count: row.practice_count,
        doneToday: row.done_today,
        todayStudyId: row.today_study_id,
      };
    },
    select,
    retry: shouldRetryGroups,
  });
}

const whole = (status: PracticeStatus) => status;
const countOf = (status: PracticeStatus) => status.count;

/** The count and whether today's "I did it" is done: one a day (6.1h). */
export function usePracticeStatus() {
  return usePracticeStatusQuery(whole);
}

/** How many times the caller has said "I did it" (R13). */
export function usePracticeCount() {
  return usePracticeStatusQuery(countOf);
}

export type NewPractice = { studyId: string; note: string; groupIds: string[] };
export type RecordedPractice = { practiceId: string; count: number };

const recordResult = z
  .array(z.object({ practice_id: z.string().uuid(), practice_count: countResult }))
  .length(1);

/**
 * record_practice (R13): keeps the note, posts it to each chosen group's Discussion and returns
 * the caller's new count. The count, the groups' feeds, My Studies (a share links the study) and
 * the journal (every "I did it" is saved there, 6.1o) are asked again.
 */
export function useRecordPractice() {
  const { client } = useAuth();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ studyId, note, groupIds }: NewPractice): Promise<RecordedPractice> => {
      const { data, error } = await client.rpc('record_practice', {
        p_study_id: studyId,
        p_note: note.trim(),
        p_group_ids: groupIds,
      });
      if (error) throw error;
      const [row] = recordResult.parse(data);
      if (!row) throw new Error('record_practice returned no row');
      return { practiceId: row.practice_id, count: row.practice_count };
    },
    onSuccess: ({ count }, { studyId }) => {
      // The answer is the new count, and today's is now done, so both show at once; the
      // refetch confirms them.
      queryClient.setQueryData<PracticeStatus>(practiceKeys.status(userId, today()), {
        count,
        doneToday: true,
        todayStudyId: studyId,
      });
      void queryClient.invalidateQueries({ queryKey: practiceKeys.all });
      void queryClient.invalidateQueries({ queryKey: libraryKeys.all });
      void queryClient.invalidateQueries({ queryKey: journalKeys.all });
      return invalidateGroups(queryClient);
    },
  });
}

/**
 * delete_practice (R13, 6.1o: from its page in the journal): takes an "I did it" off the count,
 * out of every group it was shared with and out of the journal. Resolves with the new count.
 * Already gone counts as done.
 */
export function useDeletePractice() {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (practiceId: string): Promise<void> => {
      const { error } = await client.rpc('delete_practice', { p_practice_id: practiceId });
      if (error && error.message !== 'NOT_FOUND') throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: practiceKeys.all });
      void queryClient.invalidateQueries({ queryKey: libraryKeys.all });
      void queryClient.invalidateQueries({ queryKey: journalKeys.all });
      return invalidateGroups(queryClient);
    },
  });
}
