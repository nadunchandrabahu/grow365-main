import { Image } from 'expo-image';
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import { brandHeroBackground } from '@/components/BrandHero';
import { Icon } from '@/components/Icon';
import { facebookMediaSize } from '@/features/links/lib/facebook';
import { openOutside } from '@/features/links/lib/openLink';
import { useInlineVideo } from '@/features/links/lib/useInlineVideo';
import { useTheme, withAlpha } from '@/theme';

export type VideoSize = { width: number; height: number };

type Props = {
  /** Where the video lives: names the card ("Facebook · Reel") and its way out ("Watch on …"). */
  site: 'Facebook' | 'Clapper' | 'Instagram';
  /** The video's width / height, as link-preview saved it. */
  aspect: number;
  title: string | null;
  /** The site's poster. It may fail (Facebook's are signed links that expire): the card has its own. */
  imageUrl: string | null;
  /** The link as written in the post, for "Watch on …" (the site's app opens it). */
  url: string;
  /** The player, sized to the video; shown once it plays. */
  renderPlayer: (size: VideoSize, testID: string) => ReactNode;
  /** Which card this is, so only one video plays at a time. */
  playerKey: string;
  /** The feed post it's in: it then starts on its own, with sound, when it scrolls into view. */
  feedPostId?: string;
  testID: string;
};

const PLAYER_ENTERING = FadeIn.duration(200).reduceMotion(ReduceMotion.System);
/** A reel is at most this share of the screen's height, so one reel never fills the screen. */
const MAX_HEIGHT_SHARE = 0.5;

/**
 * A video from another site that plays in Lou's updates (the human's requests, 2026-12-15:
 * Facebook videos and reels, then Clapper and Instagram). The poster with a play button; a tap plays it right
 * here, and in Lou's updates it starts on its own, with sound, as it scrolls into view. An upright video stands tall and centred on a soft, blurred copy of its poster. Under it,
 * the title and "Watch on <site>", which is also the way out when a video won't play in the app.
 * Leaving the screen stops it.
 */
export function InlineVideoCard({
  site,
  aspect,
  title,
  imageUrl,
  url,
  renderPlayer,
  playerKey,
  feedPostId,
  testID,
}: Props) {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  const window = useWindowDimensions();
  const { playing, play, stop } = useInlineVideo(playerKey, feedPostId);
  const [cardWidth, setCardWidth] = useState(Math.round(window.width * 0.75));
  const [posterFailed, setPosterFailed] = useState(false);

  const size = facebookMediaSize(cardWidth, aspect, window.height * MAX_HEIGHT_SHARE);
  const tall = aspect < 1;
  const poster = imageUrl !== null && !posterFailed ? imageUrl : null;

  return (
    <View
      testID={testID}
      style={[
        styles.card,
        { borderRadius: radii.lg, borderColor: colors.border, backgroundColor: colors.surface },
      ]}
    >
      <View
        onLayout={(event) => setCardWidth(Math.round(event.nativeEvent.layout.width))}
        style={[styles.media, { height: size.height, backgroundColor: colors.scrim }]}
      >
        {poster !== null && size.width < cardWidth ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Image
              source={{ uri: poster }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              blurRadius={28}
              accessible={false}
            />
            <View
              style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(colors.scrim, 0.55) }]}
            />
          </View>
        ) : null}
        <View style={{ width: size.width, height: size.height }}>
          {playing ? (
            <Animated.View entering={PLAYER_ENTERING} style={StyleSheet.absoluteFill}>
              {renderPlayer(size, `${testID}-player`)}
            </Animated.View>
          ) : (
            <Pressable
              testID={`${testID}-play`}
              accessibilityRole="button"
              accessibilityLabel={title ? `Play video: ${title}` : `Play ${site} video`}
              onPress={play}
              style={({ pressed }) => [StyleSheet.absoluteFill, { opacity: pressed ? 0.85 : 1 }]}
            >
              {poster !== null ? (
                <Image
                  source={{ uri: poster }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  transition={150}
                  accessible={false}
                  onError={() => setPosterFailed(true)}
                />
              ) : (
                // Our own poster: no picture saved, or the site's has expired.
                <View
                  testID={`${testID}-poster`}
                  style={[
                    StyleSheet.absoluteFill,
                    { experimental_backgroundImage: brandHeroBackground(colors) },
                  ]}
                />
              )}
              <View style={styles.center}>
                <View
                  style={[styles.playBadge, { backgroundColor: withAlpha(colors.scrim, 0.72) }]}
                >
                  <Icon
                    name={{ ios: 'play.fill', android: 'play_arrow' }}
                    size={30}
                    tintColor={colors.onScrim}
                    fallback={null}
                  />
                </View>
              </View>
            </Pressable>
          )}
        </View>
      </View>
      <View
        style={[
          styles.footer,
          { paddingLeft: spacing.md, paddingVertical: spacing.sm, gap: spacing.xs },
        ]}
      >
        <View style={[styles.fill, { gap: spacing.xxs }]}>
          {title ? (
            <Text numberOfLines={2} style={[typography.label, { color: colors.text }]}>
              {title}
            </Text>
          ) : null}
          <Text numberOfLines={1} style={[typography.caption, { color: colors.textMuted }]}>
            {site !== 'Clapper' && tall ? `${site} · Reel` : `${site} · Video`}
          </Text>
        </View>
        <Pressable
          testID={`${testID}-${site.toLowerCase()}`}
          accessibilityRole="link"
          accessibilityLabel={`Watch on ${site}`}
          onPress={() => {
            stop();
            openOutside(url);
          }}
          style={({ pressed }) => [
            styles.center,
            { width: minTouchTarget, height: minTouchTarget, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Icon
            name={{ ios: 'arrow.up.right.square', android: 'open_in_new' }}
            size={20}
            tintColor={colors.icon}
            fallback={null}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  card: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  media: { width: '100%', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  playBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { flexDirection: 'row', alignItems: 'center' },
});
