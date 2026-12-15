import { FacebookPlayer } from '@/features/links/components/FacebookPlayer';
import { InlineVideoCard } from '@/features/links/components/InlineVideoCard';

type Props = {
  /** The video's numeric id and width / height, as link-preview saved them. */
  videoId: string;
  aspect: number;
  title: string | null;
  /** Facebook's poster: a signed link that expires, so the card has its own poster too. */
  imageUrl: string | null;
  /** The link as written in the post, for "Watch on Facebook" (Facebook's app opens it). */
  url: string;
  /** Which card this is, so only one video plays at a time. */
  playerKey: string;
  /** The feed post it's in: it then starts on its own, with sound, when it scrolls into view. */
  feedPostId?: string;
  testID: string;
};

/**
 * A Facebook video or reel in Lou's updates (the human's request, 2026-12-15): plays right here in
 * Facebook's own player (FacebookPlayer); "Watch on Facebook" is the way out when it won't.
 */
export function FacebookCard({ videoId, ...card }: Props) {
  return (
    <InlineVideoCard
      site="Facebook"
      {...card}
      renderPlayer={(size, testID) => (
        <FacebookPlayer videoId={videoId} width={size.width} height={size.height} testID={testID} />
      )}
    />
  );
}
