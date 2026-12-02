import { useRouter } from 'expo-router';
import { useEffect } from 'react';

import { usePendingInvite } from '@/features/groups/lib/pendingInvite';

/**
 * Opens a remembered invite (task 6.1d) on top of the tabs: the group's page, where Join asks for
 * the password on locked groups (or the group home for a member). Mounted in the tabs layout, so
 * it only runs once the person is signed in and past Finish sign-up. Back returns to the tabs.
 */
export function InviteOpener() {
  const router = useRouter();
  const groupId = usePendingInvite((state) => state.groupId);
  useEffect(() => {
    if (groupId === null) return;
    usePendingInvite.getState().clear();
    router.push({ pathname: '/groups/[id]', params: { id: groupId } });
  }, [groupId, router]);
  return null;
}
