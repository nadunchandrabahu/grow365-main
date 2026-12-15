import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';

import { useVideoStore } from '@/features/links/lib/videoStore';

/**
 * A video card's part in "one video at a time" (videoStore.ts). A card in the feed (`feedPostId`)
 * also starts on its own, with sound, when its post is the topmost one in view, and stops when it
 * scrolls away (2026-12-15). Leaving the screen stops it.
 */
export function useInlineVideo(playerKey: string, feedPostId?: string) {
  const focused = useIsFocused();
  const play = useVideoStore((state) => state.play);
  const stop = useVideoStore((state) => state.stop);
  const join = useVideoStore((state) => state.join);
  const leave = useVideoStore((state) => state.leave);
  const playing = useVideoStore((state) => state.playing === playerKey) && focused;

  // A card that scrolls away for good, or a post that's deleted, stops its video.
  useEffect(() => {
    if (feedPostId === undefined) return () => stop(playerKey);
    join(playerKey, feedPostId);
    return () => leave(playerKey);
  }, [playerKey, feedPostId, join, leave, stop]);

  return {
    playing,
    play: () => play(playerKey),
    stop: () => stop(playerKey),
  };
}
