import { InlineVideoCard } from '@/features/links/components/InlineVideoCard';
import { InstagramPlayer } from '@/features/links/components/InstagramPlayer';

type Props = {
  /** The post's code and the video's width / height, as link-preview saved them. */
  code: string;
  aspect: number;
  title: string | null;
  /** Instagram's poster: a signed link that expires, so the card has its own poster too. */
  imageUrl: string | null;
  /** The link as written in the post, for "Watch on Instagram" (Instagram's app opens it). */
  url: string;
  /** Which card this is, so only one video plays at a time. */
  playerKey: string;
  /** The feed post it's in: it then starts on its own, with sound, when it scrolls into view. */
  feedPostId?: string;
  testID: string;
};

/**
 * An Instagram reel or video in Lou's updates (the human's request, 2026-12-15): plays right here
 * in Instagram's own embed (InstagramPlayer); "Watch on Instagram" is the way out when it won't.
 */
export function InstagramCard({ code, ...card }: Props) {
  return (
    <InlineVideoCard
      site="Instagram"
      {...card}
      renderPlayer={(_size, testID) => <InstagramPlayer code={code} testID={testID} />}
    />
  );
}
