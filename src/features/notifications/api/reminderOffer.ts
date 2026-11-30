import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { notificationKeys } from '@/features/notifications/api/prefs';
import {
  closeReminderOffer,
  markReminderOfferDue,
  readReminderOffer,
} from '@/features/notifications/lib/reminderOfferStore';

/** Whether Home should offer the daily reminder (R9; task 5.3). */
export function useReminderOffer() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  return useQuery({
    queryKey: notificationKeys.offer(userId ?? 'signed-out'),
    queryFn: () => (userId === null ? Promise.resolve(null) : readReminderOffer(userId)),
    enabled: userId !== null,
    staleTime: Infinity,
  });
}

/** For the reader: the person finished a study, so the offer is due (once per account). */
export function useMarkReminderOfferDue() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const userId = session?.user.id ?? null;
  return useCallback(() => {
    if (userId === null) return;
    void markReminderOfferDue(userId).then((offer) =>
      queryClient.setQueryData(notificationKeys.offer(userId), offer),
    );
  }, [queryClient, userId]);
}

/** The person answered the offer: never show it again. */
export function useCloseReminderOffer() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const userId = session?.user.id ?? null;
  return useCallback(() => {
    if (userId === null) return;
    queryClient.setQueryData(notificationKeys.offer(userId), 'done');
    void closeReminderOffer(userId);
  }, [queryClient, userId]);
}
