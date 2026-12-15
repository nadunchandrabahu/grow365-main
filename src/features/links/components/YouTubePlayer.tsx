import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

import { openOutside } from '@/features/links/lib/openLink';
import {
  decidePlayerNavigation,
  parsePlayerMessage,
  playerBaseUrl,
  playerHtml,
} from '@/features/links/lib/player';
import { useTheme } from '@/theme';

type Props = {
  videoId: string;
  /** Seconds to start from. */
  start?: number;
  testID: string;
  onTime?: (seconds: number) => void;
  /** YouTube said the video can't play here (private, removed, or not embeddable). */
  onError?: (code: number) => void;
};

/**
 * YouTube's own player in a WebView (src/features/links/lib/player.ts has the rules). It fills
 * its parent; the parent keeps it at least 200 high and draws nothing over it. Like the study
 * reader, the page is untrusted: no app data goes in, and only the zod-checked time and error
 * messages come out. YouTube's own full-screen button works too.
 */
export function YouTubePlayer({ videoId, start = 0, testID, onTime, onError }: Props) {
  const { colors } = useTheme();
  // Built once: a new `start` or theme mustn't reload a playing video (a new video is a new card).
  const [baseUrl] = useState(playerBaseUrl);
  const [html] = useState(() => playerHtml(videoId, start, colors.scrim));
  return (
    <WebView
      testID={testID}
      accessibilityLabel="Video player"
      source={{ html, baseUrl }}
      style={[styles.fill, { backgroundColor: colors.scrim }]}
      originWhitelist={['*']}
      javaScriptEnabled
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      allowsFullscreenVideo
      allowsAirPlayForMediaPlayback
      allowsPictureInPictureMediaPlayback
      mixedContentMode="never"
      allowFileAccess={false}
      allowFileAccessFromFileURLs={false}
      allowUniversalAccessFromFileURLs={false}
      allowsLinkPreview={false}
      setSupportMultipleWindows={false}
      javaScriptCanOpenWindowsAutomatically={false}
      allowsBackForwardNavigationGestures={false}
      scrollEnabled={false}
      bounces={false}
      webviewDebuggingEnabled={__DEV__}
      onShouldStartLoadWithRequest={(request) => {
        const decision = decidePlayerNavigation(request.url, request.isTopFrame, baseUrl);
        if (decision === 'outside') openOutside(request.url);
        return decision === 'allow';
      }}
      onOpenWindow={(event) => openOutside(event.nativeEvent.targetUrl)}
      onMessage={(event) => {
        const message = parsePlayerMessage(event.nativeEvent.data);
        if (message?.type === 'time') onTime?.(message.seconds);
        else if (message?.type === 'error') onError?.(message.code);
      }}
    />
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
