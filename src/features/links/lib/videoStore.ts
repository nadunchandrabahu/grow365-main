import { create } from 'zustand';

/**
 * Which inline video is playing, so only one plays at a time (YouTube's rules for embeds, and
 * kinder to ears): starting one stops the rest. Keyed by the card (post id + link).
 */
type VideoState = {
  playing: string | null;
  play: (key: string) => void;
  /** Stops this card's video, or any when no key is given. */
  stop: (key?: string) => void;
};

export const useVideoStore = create<VideoState>((set) => ({
  playing: null,
  play: (key) => set({ playing: key }),
  stop: (key) =>
    set((state) => (key === undefined || state.playing === key ? { playing: null } : state)),
}));
