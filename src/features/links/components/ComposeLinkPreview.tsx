import { StyleSheet, Text, View } from 'react-native';

import { useDebouncedValue } from '@/features/groups/hooks/useDebouncedValue';
import { useFetchLinkPreview } from '@/features/links/api/linkPreviews';
import { ClapperCard } from '@/features/links/components/ClapperCard';
import { FacebookCard } from '@/features/links/components/FacebookCard';
import { InstagramCard } from '@/features/links/components/InstagramCard';
import { LinkPreviewCard, LinkPreviewSkeleton } from '@/features/links/components/LinkPreviewCard';
import { YouTubeCard } from '@/features/links/components/YouTubeCard';
import { firstLink, isPreviewable, youtubeVideoId } from '@/features/links/lib/links';
import { useTheme } from '@/theme';

/** How long the words must stay still before the link is read (typing a link changes it). */
export const LINK_SETTLE_MS = 600;

/**
 * Writing an update in Lou's updates (the human's request, 2026-12-15): the first link in the
 * words, as everyone will see it. The server reads the page (and saves the preview) once the
 * words have settled; a YouTube link shows its video at once.
 */
export function ComposeLinkPreview({ body }: { body: string }) {
  const { colors, spacing, typography } = useTheme();
  const link = useDebouncedValue(firstLink(body), LINK_SETTLE_MS);
  const videoId = link === null ? null : youtubeVideoId(link);
  const fetched = useFetchLinkPreview(link !== null && isPreviewable(link) ? link : null);
  if (link === null) return null;

  const note = (text: string) => (
    <Text testID="compose-url-note" style={[typography.caption, { color: colors.textMuted }]}>
      {text}
    </Text>
  );
  return (
    <View testID="compose-url-preview" style={[styles.box, { gap: spacing.sm }]}>
      <Text style={[typography.label, { color: colors.text }]}>How the link will look</Text>
      {videoId !== null ? (
        <YouTubeCard
          videoId={videoId}
          url={link}
          playerKey={`compose:${link}`}
          testID="compose-url-video"
        />
      ) : !isPreviewable(link) ? (
        note('Links that start with http:// have no preview. It will still be a link.')
      ) : fetched.isPending ? (
        <LinkPreviewSkeleton testID="compose-url-loading" label="Getting a preview…" />
      ) : fetched.isError ? (
        note('We couldn’t get a preview. The link will still work.')
      ) : fetched.data?.facebookVideoId != null && fetched.data.videoAspect != null ? (
        <FacebookCard
          videoId={fetched.data.facebookVideoId}
          aspect={fetched.data.videoAspect}
          title={fetched.data.title}
          imageUrl={fetched.data.imageUrl}
          url={link}
          playerKey={`compose:${link}`}
          testID="compose-url-video"
        />
      ) : fetched.data?.clapperVideoUrl != null && fetched.data.videoAspect != null ? (
        <ClapperCard
          file={fetched.data.clapperVideoUrl}
          aspect={fetched.data.videoAspect}
          title={fetched.data.title}
          imageUrl={fetched.data.imageUrl}
          url={link}
          playerKey={`compose:${link}`}
          testID="compose-url-video"
        />
      ) : fetched.data?.instagramCode != null && fetched.data.videoAspect != null ? (
        <InstagramCard
          code={fetched.data.instagramCode}
          aspect={fetched.data.videoAspect}
          title={fetched.data.title}
          imageUrl={fetched.data.imageUrl}
          url={link}
          playerKey={`compose:${link}`}
          testID="compose-url-video"
        />
      ) : fetched.data ? (
        <LinkPreviewCard preview={fetched.data} testID="compose-url-card" />
      ) : (
        note('This page has no preview. The link will still work.')
      )}
    </View>
  );
}

const styles = StyleSheet.create({ box: { alignSelf: 'stretch' } });
