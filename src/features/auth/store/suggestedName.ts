import { create } from 'zustand';

/**
 * Apple shares the person's name only at their first sign-in, and never inside the ID token.
 * Held here (memory only) so the Terms screen can suggest it; cleared once used, when that Apple
 * sign-in fails, and at sign-out (AuthProvider), so it is never offered to another account.
 */
type SuggestedNameState = { name: string | null; set: (name: string | null) => void };
export const useSuggestedName = create<SuggestedNameState>((set) => ({
  name: null,
  set: (name) => set({ name }),
}));
