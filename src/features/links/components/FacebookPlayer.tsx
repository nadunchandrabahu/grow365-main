import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

import { openOutside } from '@/features/links/lib/openLink';
import {
  decideFacebookNavigation,
  FACEBOOK_START_SCRIPT,
  FACEBOOK_VIEWPORT_SCRIPT,
  facebookPlayerUrl,
} from '@/features/links/lib/facebook';
import { useTheme } from '@/theme';

type Props = {
  /** The video's numeric id (facebook.ts refuses anything else). */
  videoId: string;
  width: number;
  height: number;
  testID: string;
};

/**
 * Facebook's embedded player page in a WebView (2026-12-15; src/features/links/lib/facebook.ts).
 * It fills its parent, which is sized to the video. Like the study reader and the YouTube player,
 * the page is untrusted: no app data goes in, nothing comes out (no messages are read), and a tap
 * on Facebook's name or logo opens Facebook outside the app. The only script added just starts the
 * video. The player's own full-screen button works. Private browsing, so Facebook keeps no
 * cookies on the phone between plays.
 */
export function FacebookPlayer({ videoId, width, height, testID }: Props) {
  const { colors } = useTheme();
  // Built once: a resize mustn't reload a playing video.
  const [uri] = useState(() => facebookPlayerUrl(videoId, width, height));
  return (
    <WebView
      testID={testID}
      accessibilityLabel="Facebook video player"
      source={{ uri }}
      // Facebook ignores its own autoplay setting: start the video once the page has it.
      injectedJavaScript={FACEBOOK_START_SCRIPT}
      injectedJavaScriptBeforeContentLoaded={FACEBOOK_VIEWPORT_SCRIPT}
      // Drawn in its own layer, so it's clipped like any view when it scrolls under the header.
      androidLayerType="hardware"
      // Lay Facebook's page out at the player's own width, not a 980 px desktop page shrunk to fit.
      scalesPageToFit={false}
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
        const decision = decideFacebookNavigation(request.url, request.isTopFrame, uri);
        if (decision === 'outside') openOutside(request.url);
        return decision === 'allow';
      }}
      onOpenWindow={(event) => openOutside(event.nativeEvent.targetUrl)}
    />
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
