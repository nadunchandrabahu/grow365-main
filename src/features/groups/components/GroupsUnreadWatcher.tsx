import { useEffect } from 'react';

import { tabBarTotal, useGroupUnread, useGroupUnreadRefresh } from '@/features/groups/api/unread';
import { useTabBarUnreadStore } from '@/features/groups/lib/tabBarUnread';

/**
 * Keeps the Groups tab's unread number current (6.1i): fetches every group's counts once the tabs
 * are up, and again when the app comes back to the front or a group push arrives, and hands the
 * total (groups that aren't muted) to the tab bar. Shows nothing; leaving clears the number.
 */
export function GroupsUnreadWatcher() {
  const { data } = useGroupUnread();
  useGroupUnreadRefresh();
  const setTotal = useTabBarUnreadStore((state) => state.setTotal);
  const total = tabBarTotal(data);
  useEffect(() => {
    setTotal(total);
  }, [setTotal, total]);
  useEffect(() => () => setTotal(0), [setTotal]);
  return null;
}
