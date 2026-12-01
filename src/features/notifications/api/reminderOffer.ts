import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { notificationKeys } from '@/features/notifications/api/prefs';
import {
  closeOffer,
  markOfferDue,
  readOffer,
  type OfferKind,
} from '@/features/notifications/lib/reminderOfferStore';

const offerKey = (kind: OfferKind, userId: string) =>
  kind === 'reminder'
    ? notificationKeys.offer(userId)
    : ([...notificationKeys.all, 'group-push-offer', userId] as const);

function useOffer(kind: OfferKind) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  return useQuery({
    queryKey: offerKey(kind, userId ?? 'signed-out'),
    queryFn: () => (userId === null ? Promise.resolve(null) : readOffer(kind, userId)),
    enabled: userId !== null,
    staleTime: Infinity,
  });
}

function useMarkOfferDue(kind: OfferKind) {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const userId = session?.user.id ?? null;
  return useCallback(() => {
    if (userId === null) return;
    void markOfferDue(kind, userId).then((offer) =>
      queryClient.setQueryData(offerKey(kind, userId), offer),
    );
  }, [kind, queryClient, userId]);
}

function useCloseOffer(kind: OfferKind) {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const userId = session?.user.id ?? null;
  return useCallback(() => {
    if (userId === null) return;
    queryClient.setQueryData(offerKey(kind, userId), 'done');
    void closeOffer(kind, userId);
  }, [kind, queryClient, userId]);
}

/** Whether Home should offer the daily reminder (R9; task 5.3). */
export const useReminderOffer = () => useOffer('reminder');
/** For the reader: the person finished a study, so the offer is due (once per account). */
export const useMarkReminderOfferDue = () => useMarkOfferDue('reminder');
/** The person answered the offer: never show it again. */
export const useCloseReminderOffer = () => useCloseOffer('reminder');

/** Whether a group should offer pushes for new posts (R9; task 5.4). */
export const useGroupPushOffer = () => useOffer('group-push');
/** For joining or starting a group: the group-push offer is due (once per account). */
export const useMarkGroupPushOfferDue = () => useMarkOfferDue('group-push');
export const useCloseGroupPushOffer = () => useCloseOffer('group-push');
