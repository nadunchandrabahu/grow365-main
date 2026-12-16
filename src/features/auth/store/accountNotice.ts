import { create } from 'zustand';

/**
 * A one-off message for the Welcome screen after the session ends on purpose (task 1.5:
 * "Your account has been deleted."; 6.1aa: closed, and how to restore it). Set it just before signing out; Welcome shows it and clears
 * it when it closes, so it appears once. Never holds personal data.
 */
export type AccountNotice = 'accountDeleted' | 'accountClosed';

type AccountNoticeState = {
  notice: AccountNotice | null;
  show: (notice: AccountNotice) => void;
  clear: () => void;
};

export const useAccountNotice = create<AccountNoticeState>((set) => ({
  notice: null,
  show: (notice) => set({ notice }),
  clear: () => set({ notice: null }),
}));
