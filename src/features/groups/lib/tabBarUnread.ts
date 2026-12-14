import { create } from 'zustand';

/**
 * The Groups tab's unread number (6.1i), written by `GroupsUnreadWatcher` from the fetched counts.
 * The tab bar's layout reads it here rather than holding a query: the layout outlives its screens
 * for a moment at sign-out, when every cached query is cleared, and a query there would wake it
 * then. Zero when signed out.
 */
export const useTabBarUnreadStore = create<{ total: number; setTotal: (total: number) => void }>(
  (set) => ({
    total: 0,
    setTotal: (total) => set((state) => (state.total === total ? state : { total })),
  }),
);
