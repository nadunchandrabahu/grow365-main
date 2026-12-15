import { create } from 'zustand';

/**
 * Which inline video is playing, so only one plays at a time (YouTube's rules for embeds, and
 * kinder to ears): starting one stops the rest. Keyed by the card (post id + link).
 *
 * Videos in Lou's updates also start on their own as they scroll into view (the human's request,
 * 2026-12-15: "if the user scrolls to the next post, the previous post … stops playing and the new
 * screen's post if it has a video starts playing"), with sound (the human's choice, changed from
 * muted the same evening). The feed says which posts are in view, top first (`setVisible`); the
 * cards in it say which post they belong to (`join` / `leave`). The topmost one in view plays;
 * a video that scrolls out of view stops. A video someone stopped (e.g. "Watch on …") doesn't
 * start again until it has left the view. With Reduce Motion nothing starts on its own.
 */
type VideoState = {
  playing: string | null;
  /** Feed cards that may start on their own: card key → post id. */
  feedCards: Readonly<Record<string, string>>;
  /** The feed's posts in view, top first. */
  visible: readonly string[];
  /** Whether videos in view start on their own (off with Reduce Motion). */
  autoplay: boolean;
  /** A card someone stopped: it waits for a tap until it has left the view. */
  held: string | null;
  /** A tap on the card. */
  play: (key: string) => void;
  /** Stops this card's video, or any when no key is given. */
  stop: (key?: string) => void;
  join: (key: string, postId: string) => void;
  leave: (key: string) => void;
  setVisible: (postIds: readonly string[], autoplay: boolean) => void;
};

type Picked = Pick<VideoState, 'playing' | 'held'>;

/** What should play once the view or the cards in it have changed. */
export function pickVideo(
  state: Pick<VideoState, 'playing' | 'held' | 'feedCards' | 'visible' | 'autoplay'>,
): Picked {
  const inView = Object.entries(state.feedCards)
    .filter(([, postId]) => state.visible.includes(postId))
    .sort(
      ([a, pa], [b, pb]) =>
        state.visible.indexOf(pa) - state.visible.indexOf(pb) || a.localeCompare(b),
    )
    .map(([key]) => key);
  const held = state.held !== null && inView.includes(state.held) ? state.held : null;
  const next = inView.find((key) => key !== held) ?? null;
  const start = (): Picked =>
    state.autoplay && next !== null ? { playing: next, held } : { playing: null, held };
  if (state.playing === null) return start();
  // A video outside the feed (the composer, full screen) is left alone.
  if (state.feedCards[state.playing] === undefined) {
    return { playing: state.playing, held };
  }
  // Still in view: it carries on, whether it started on its own or with a tap.
  if (inView.includes(state.playing)) return { playing: state.playing, held };
  return start();
}

export const useVideoStore = create<VideoState>((set) => ({
  playing: null,
  feedCards: {},
  visible: [],
  autoplay: false,
  held: null,
  play: (key) => set({ playing: key, held: null }),
  stop: (key) =>
    set((state) =>
      key === undefined || state.playing === key
        ? { playing: null, held: state.playing ?? state.held }
        : state,
    ),
  join: (key, postId) =>
    set((state) => {
      const feedCards = { ...state.feedCards, [key]: postId };
      return { feedCards, ...pickVideo({ ...state, feedCards }) };
    }),
  leave: (key) =>
    set((state) => {
      const { [key]: _gone, ...feedCards } = state.feedCards;
      const playing = state.playing === key ? null : state.playing;
      return { feedCards, ...pickVideo({ ...state, feedCards, playing }) };
    }),
  setVisible: (postIds, autoplay) =>
    set((state) => ({
      visible: postIds,
      autoplay,
      ...pickVideo({ ...state, visible: postIds, autoplay }),
    })),
}));
