import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { invalidateGroups, shouldRetryGroups, useUserId } from '@/features/groups/api/groups';
import { libraryKeys } from '@/features/library/api/library';

/** One query-key factory per feature (CLAUDE.md). */
export const practiceKeys = {
  all: ['practice'] as const,
  count: (userId: string) => [...practiceKeys.all, 'count', userId] as const,
};

/** The note's limits, as the server checks them (private.valid_practice_note, R13). */
export const PRACTICE_NOTE_MAX = 1000;

/** The note: required, not only spaces, at most 1,000 characters (R13). */
export const practiceNoteSchema = z
  .string()
  .trim()
  .min(1, 'Say how you put it into practice.')
  .max(
    PRACTICE_NOTE_MAX,
    `Keep it to ${PRACTICE_NOTE_MAX.toLocaleString('en')} characters or fewer.`,
  );

const countResult = z.number().int().nonnegative();

/** How many times the caller has said "I did it" (practice_count, R13). */
export function usePracticeCount() {
  const { client } = useAuth();
  const userId = useUserId();
  return useQuery({
    queryKey: practiceKeys.count(userId),
    queryFn: async () => {
      const { data, error } = await client.rpc('practice_count');
      if (error) throw error;
      return countResult.parse(data);
    },
    retry: shouldRetryGroups,
  });
}

export type NewPractice = { studyId: string; note: string; groupIds: string[] };
export type RecordedPractice = { practiceId: string; count: number };

const recordResult = z
  .array(z.object({ practice_id: z.string().uuid(), practice_count: countResult }))
  .length(1);

/**
 * record_practice (R13): keeps the note, posts it to each chosen group's Discussion and returns
 * the caller's new count. The count, the groups' feeds and My Studies (a share links the study)
 * are asked again.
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
    onSuccess: ({ count }) => {
      // The answer is the new count, so it shows at once; the refetch confirms it.
      queryClient.setQueryData(practiceKeys.count(userId), count);
      void queryClient.invalidateQueries({ queryKey: practiceKeys.all });
      void queryClient.invalidateQueries({ queryKey: libraryKeys.all });
      return invalidateGroups(queryClient);
    },
  });
}
