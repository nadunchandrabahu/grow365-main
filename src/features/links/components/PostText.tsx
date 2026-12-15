import type { StyleProp, TextStyle } from 'react-native';

import { useLinkPreview } from '@/features/links/api/linkPreviews';
import { ClapperCard } from '@/features/links/components/ClapperCard';
import { LinkedText } from '@/features/links/components/LinkedText';
import { FacebookCard } from '@/features/links/components/FacebookCard';
import { InstagramCard } from '@/features/links/components/InstagramCard';
import { LinkPreviewCard } from '@/features/links/components/LinkPreviewCard';
import { YouTubeCard } from '@/features/links/components/YouTubeCard';
import { firstLink, isPreviewable, youtubeVideoId } from '@/features/links/lib/links';

type Props = {
  text: string;
  testID: string;
  style?: StyleProp<TextStyle>;
  /**
   * Lou's updates (2026-12-15): the first link also shows as a video or a page card under the
   * words, and when the words end with it, the link itself isn't repeated above the card.
   */
  rich?: boolean;
  /** The post, so its video is told apart from the same video in another post. */
  postId: string;
};

/** A post's words: links tappable everywhere; in Lou's updates, a video or page card too. */
export function PostText({ text, testID, style, rich = false, postId }: Props) {
  const link = rich ? firstLink(text) : null;
  const videoId = link === null ? null : youtubeVideoId(link);
  const preview = useLinkPreview(
    link !== null && videoId === null && isPreviewable(link) ? link : null,
  );
  const page = preview.data ?? null;
  const attached = link !== null && (videoId !== null || page !== null);
  return (
    <>
      <LinkedText
        text={text}
        testID={`${testID}-text`}
        style={style}
        hideTrailing={attached ? link : null}
      />
      {link !== null && videoId !== null ? (
        <YouTubeCard
          videoId={videoId}
          url={link}
          playerKey={`${postId}:${link}`}
          feedPostId={postId}
          testID={`${testID}-video`}
        />
      ) : link !== null && page?.facebookVideoId != null && page.videoAspect != null ? (
        <FacebookCard
          videoId={page.facebookVideoId}
          aspect={page.videoAspect}
          title={page.title}
          imageUrl={page.imageUrl}
          url={link}
          playerKey={`${postId}:${link}`}
          feedPostId={postId}
          testID={`${testID}-video`}
        />
      ) : link !== null && page?.clapperVideoUrl != null && page.videoAspect != null ? (
        <ClapperCard
          file={page.clapperVideoUrl}
          aspect={page.videoAspect}
          title={page.title}
          imageUrl={page.imageUrl}
          url={link}
          playerKey={`${postId}:${link}`}
          feedPostId={postId}
          testID={`${testID}-video`}
        />
      ) : link !== null && page?.instagramCode != null && page.videoAspect != null ? (
        <InstagramCard
          code={page.instagramCode}
          aspect={page.videoAspect}
          title={page.title}
          imageUrl={page.imageUrl}
          url={link}
          playerKey={`${postId}:${link}`}
          feedPostId={postId}
          testID={`${testID}-video`}
        />
      ) : page !== null ? (
        <LinkPreviewCard preview={page} testID={`${testID}-preview`} />
      ) : null}
    </>
  );
}
