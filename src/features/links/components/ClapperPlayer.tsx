import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

import { clapperPlayerHtml } from '@/features/links/lib/clapper';
import { openOutside } from '@/features/links/lib/openLink';
import { decidePlayerNavigation, playerBaseUrl } from '@/features/links/lib/player';
import { useTheme } from '@/theme';

type Props = {
  /** The video's .mp4 on myclapper.com (clapper.ts refuses anything else). */
  file: string;
  /** Clapper's poster, shown while the video loads. */
  poster: string | null;
  testID: string;
};

/**
 * A Clapper video playing in a bare HTML video player (2026-12-15; src/features/links/lib/clapper.ts).
 * It fills its parent, which is sized to the video. Like the other players, the page is untrusted:
 * no app data goes in and nothing comes out (no messages are read); the video's own controls do
 * pause, seek and full screen. Private browsing, so nothing is kept between plays.
 */
export function ClapperPlayer({ file, poster, testID }: Props) {
  const { colors } = useTheme();
  // Built once: a new theme mustn't reload a playing video.
  const [baseUrl] = useState(playerBaseUrl);
  const [html] = useState(() => clapperPlayerHtml(file, poster, colors.scrim));
  return (
    <WebView
      testID={testID}
      accessibilityLabel="Clapper video player"
      source={{ html, baseUrl }}
      // Drawn in its own layer, so it's clipped like any view when it scrolls under the header.
      androidLayerType="hardware"
      style={[styles.fill, { backgroundColor: colors.scrim }]}
      originWhitelist={['*']}
      javaScriptEnabled
      incognito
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
    />
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
