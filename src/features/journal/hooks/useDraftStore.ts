import { useMemo } from 'react';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { deviceDraftStorage } from '@/features/journal/lib/deviceDrafts';
import { createDraftStore, type DraftStore } from '@/features/journal/lib/drafts';

/** This account's journal drafts on this phone; null when signed out. */
export function useDraftStore(): DraftStore | null {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  return useMemo(
    () => (userId === null ? null : createDraftStore(deviceDraftStorage(), userId)),
    [userId],
  );
}
