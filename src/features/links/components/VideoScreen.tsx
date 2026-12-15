import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { YouTubePlayer } from '@/features/links/components/YouTubePlayer';
import { openOutside } from '@/features/links/lib/openLink';
import { PLAYER_MIN_HEIGHT, watchUrl } from '@/features/links/lib/player';
import { useTheme } from '@/theme';

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/** The route's params, checked: a video id, where to start, and the title if known. */
export function videoParams(params: { id?: unknown; t?: unknown; title?: unknown }) {
  const id = typeof params.id === 'string' && VIDEO_ID.test(params.id) ? params.id : null;
  const t = typeof params.t === 'string' && /^\d{1,6}$/.test(params.t) ? Number(params.t) : 0;
  const title =
    typeof params.title === 'string' && params.title.trim() !== ''
      ? params.title.trim().slice(0, 300)
      : null;
  return { id, start: t, title };
}

/**
 * A Lou's updates video full screen (the human's request, 2026-12-15), opened from the card's
 * full-screen button as /video/<id>?t=<seconds>: dark, the player across the middle, carrying on
 * from where the card was. Close (or Back) goes back to the update. Controls sit above the
 * player, never on it (YouTube's rule).
 */
export function VideoScreen() {
  const { colors, spacing, typography, minTouchTarget } = useTheme();
  const router = useRouter();
  const { id, start, title } = videoParams(useLocalSearchParams());
  const [failed, setFailed] = useState(false);
  const seconds = useRef(start);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/groups'));

  return (
    <SafeAreaView testID="video-screen" style={[styles.fill, { backgroundColor: colors.scrim }]}>
      <StatusBar style="light" />
      <View style={[styles.bar, { paddingHorizontal: spacing.sm, gap: spacing.sm }]}>
        <Pressable
          testID="video-close"
          accessibilityRole="button"
          accessibilityLabel="Close video"
          onPress={close}
          style={({ pressed }) => [
            styles.center,
            { width: minTouchTarget, height: minTouchTarget, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Icon
            name={{ ios: 'xmark', android: 'close' }}
            size={24}
            tintColor={colors.onScrim}
            fallback={null}
          />
        </Pressable>
        {title ? (
          <Text
            numberOfLines={1}
            accessibilityRole="header"
            style={[typography.label, styles.fill, { color: colors.onScrim }]}
          >
            {title}
          </Text>
        ) : null}
      </View>
      <View style={[styles.fill, styles.center]}>
        {id === null || failed ? (
          <View
            testID="video-unavailable"
            style={[styles.center, { padding: spacing.xl, gap: spacing.lg }]}
          >
            <Text style={[typography.body, styles.centerText, { color: colors.onScrim }]}>
              {id === null ? 'This video can’t be found.' : 'This video can’t play in the app.'}
            </Text>
            {id !== null ? (
              <Pressable
                testID="video-youtube"
                accessibilityRole="link"
                accessibilityLabel="Watch on YouTube"
                onPress={() => openOutside(watchUrl(id, seconds.current))}
                style={({ pressed }) => [
                  styles.pill,
                  {
                    minHeight: minTouchTarget,
                    paddingHorizontal: spacing.lg,
                    borderColor: colors.onScrim,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                <Text style={[typography.label, { color: colors.onScrim }]}>Watch on YouTube</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={styles.player}>
            <YouTubePlayer
              videoId={id}
              start={start}
              testID="video-player"
              onTime={(time) => {
                seconds.current = time;
              }}
              onError={() => setFailed(true)}
            />
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center' },
  player: { width: '100%', aspectRatio: 16 / 9, minHeight: PLAYER_MIN_HEIGHT },
  pill: { borderWidth: 1, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
