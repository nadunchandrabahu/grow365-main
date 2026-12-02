import { create } from 'zustand';

/**
 * An invite link that arrived and hasn't been opened yet (task 6.1d). `+native-intent` remembers
 * it, and InviteOpener opens the group once the person is signed in and past Finish sign-up. So
 * a link opened while signed out leads to the group right after sign-in. It lives only in memory:
 * if the app is closed first, the invite is dropped (opening the link again works). Holds a group
 * id only, never personal data.
 */
type PendingInviteState = {
  groupId: string | null;
  remember: (groupId: string) => void;
  clear: () => void;
};

export const usePendingInvite = create<PendingInviteState>((set) => ({
  groupId: null,
  remember: (groupId) => set({ groupId }),
  clear: () => set({ groupId: null }),
}));
