import { Image } from 'expo-image';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import { Icon } from '@/components/Icon';
import { useLinkPreview } from '@/features/links/api/linkPreviews';
import { YouTubePlayer } from '@/features/links/components/YouTubePlayer';
import { youtubeThumbnail } from '@/features/links/lib/links';
import { openOutside } from '@/features/links/lib/openLink';
import { PLAYER_MIN_HEIGHT, watchUrl } from '@/features/links/lib/player';
import { useVideoStore } from '@/features/links/lib/videoStore';
import { useTheme, withAlpha } from '@/theme';

type Props = {
  videoId: string;
  /** The link as written in the post (its saved preview has the title and channel). */
  url: string;
  /** Which card this is, so only one video plays at a time. */
  playerKey: string;
  testID: string;
};

const PLAYER_ENTERING = FadeIn.duration(200).reduceMotion(ReduceMotion.System);

/**
 * A YouTube link in Lou's updates (the human's request, 2026-12-15): the video's picture with a
 * play button; a tap plays it right here. Under it, the title and channel and a full-screen button
 * that carries on from the same moment. Nothing is drawn over the playing video (YouTube's rule).
 * Leaving the screen stops it.
 */
export function YouTubeCard({ videoId, url, playerKey, testID }: Props) {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  const router = useRouter();
  const focused = useIsFocused();
  const preview = useLinkPreview(url).data ?? null;
  const play = useVideoStore((state) => state.play);
  const stop = useVideoStore((state) => state.stop);
  const playing = useVideoStore((state) => state.playing === playerKey) && focused;
  const [failed, setFailed] = useState(false);
  // Where the video is (from the player), and where a new play starts: from where it stopped.
  const seconds = useRef(0);
  const [startAt, setStartAt] = useState(0);

  // A card that scrolls away for good, or a post that's deleted, stops its video.
  useEffect(() => () => stop(playerKey), [playerKey, stop]);

  const title = preview?.kind === 'video' ? preview.title : null;
  const channel = preview?.kind === 'video' ? preview.description : null;
  const fullScreen = () => {
    stop(playerKey);
    router.push({
      pathname: '/video/[id]',
      params: { id: videoId, t: String(seconds.current), ...(title ? { title } : {}) },
    });
  };

  return (
    <View
      testID={testID}
      style={[
        styles.card,
        { borderRadius: radii.lg, borderColor: colors.border, backgroundColor: colors.surface },
      ]}
    >
      <View style={[styles.media, { backgroundColor: colors.scrim }]}>
        {failed ? (
          <View
            testID={`${testID}-unavailable`}
            style={[styles.center, { padding: spacing.lg, gap: spacing.md }]}
          >
            <Text style={[typography.body, styles.centerText, { color: colors.onScrim }]}>
              This video can’t play in the app.
            </Text>
            <Pressable
              testID={`${testID}-youtube`}
              accessibilityRole="link"
              accessibilityLabel="Watch on YouTube"
              onPress={() => openOutside(watchUrl(videoId, seconds.current))}
              style={({ pressed }) => [
                styles.pill,
                {
                  minHeight: minTouchTarget,
                  paddingHorizontal: spacing.lg,
                  borderRadius: radii.pill,
                  borderColor: colors.onScrim,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Text style={[typography.label, { color: colors.onScrim }]}>Watch on YouTube</Text>
            </Pressable>
          </View>
        ) : playing ? (
          <Animated.View entering={PLAYER_ENTERING} style={StyleSheet.absoluteFill}>
            <YouTubePlayer
              videoId={videoId}
              start={startAt}
              testID={`${testID}-player`}
              onTime={(time) => {
                seconds.current = time;
              }}
              onError={() => {
                setFailed(true);
                stop(playerKey);
              }}
            />
          </Animated.View>
        ) : (
          <Pressable
            testID={`${testID}-play`}
            accessibilityRole="button"
            accessibilityLabel={title ? `Play video: ${title}` : 'Play video'}
            onPress={() => {
              setStartAt(seconds.current);
              play(playerKey);
            }}
            style={({ pressed }) => [StyleSheet.absoluteFill, { opacity: pressed ? 0.85 : 1 }]}
          >
            <Image
              source={{ uri: youtubeThumbnail(videoId) }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={150}
              accessible={false}
            />
            <View style={styles.center}>
              <View style={[styles.playBadge, { backgroundColor: withAlpha(colors.scrim, 0.72) }]}>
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
            {channel ? `YouTube · ${channel}` : 'YouTube'}
          </Text>
        </View>
        <Pressable
          testID={`${testID}-full-screen`}
          accessibilityRole="button"
          accessibilityLabel="Watch full screen"
          onPress={fullScreen}
          style={({ pressed }) => [
            styles.center,
            { width: minTouchTarget, height: minTouchTarget, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Icon
            name={{ ios: 'arrow.up.left.and.arrow.down.right', android: 'open_in_full' }}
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
  // 16:9, but never under YouTube's 200 high.
  media: { width: '100%', aspectRatio: 16 / 9, minHeight: PLAYER_MIN_HEIGHT },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  playBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: { borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  footer: { flexDirection: 'row', alignItems: 'center' },
});
