import { ClapperPlayer } from '@/features/links/components/ClapperPlayer';
import { InlineVideoCard } from '@/features/links/components/InlineVideoCard';

type Props = {
  /** The video's .mp4 on myclapper.com and its width / height, as link-preview saved them. */
  file: string;
  aspect: number;
  title: string | null;
  /** Clapper's poster (a plain picture on myclapper.com). */
  imageUrl: string | null;
  /** The link as written in the post, for "Watch on Clapper" (Clapper's app opens it). */
  url: string;
  /** Which card this is, so only one video plays at a time. */
  playerKey: string;
  /** The feed post it's in: it then starts on its own, with sound, when it scrolls into view. */
  feedPostId?: string;
  testID: string;
};

/**
 * A Clapper video in Lou's updates (the human's request, 2026-12-15): plays right here from
 * Clapper's own file (ClapperPlayer); "Watch on Clapper" opens it in Clapper.
 */
export function ClapperCard({ file, imageUrl, ...card }: Props) {
  return (
    <InlineVideoCard
      site="Clapper"
      imageUrl={imageUrl}
      {...card}
      renderPlayer={(_size, testID) => (
        <ClapperPlayer file={file} poster={imageUrl} testID={testID} />
      )}
    />
  );
}
