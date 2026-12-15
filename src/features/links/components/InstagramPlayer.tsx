import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

import {
  decideInstagramNavigation,
  INSTAGRAM_START_SCRIPT,
  instagramPlayerUrl,
  instagramStyleScript,
} from '@/features/links/lib/instagram';
import { openOutside } from '@/features/links/lib/openLink';
import { useTheme } from '@/theme';

type Props = {
  /** The post's code (instagram.ts refuses anything else). */
  code: string;
  testID: string;
};

/**
 * Instagram's embed page for a post, in a WebView (2026-12-15; src/features/links/lib/instagram.ts).
 * It fills its parent, which is sized to the video, and the video fills it. Like the study reader
 * and the other players, the page is untrusted: no app data goes in, nothing comes out (no messages
 * are read), and anything that would take the view away opens outside the app. The scripts added
 * only lay the page out for the phone and start the video. Private browsing, so Instagram keeps no
 * cookies on the phone between plays.
 */
export function InstagramPlayer({ code, testID }: Props) {
  const { colors } = useTheme();
  // Built once: a re-render mustn't reload a playing video.
  const [uri] = useState(() => instagramPlayerUrl(code));
  const [style] = useState(() => instagramStyleScript(colors.scrim));
  return (
    <WebView
      testID={testID}
      accessibilityLabel="Instagram video player"
      source={{ uri }}
      injectedJavaScriptBeforeContentLoaded={style}
      // Start the video, with sound, as soon as the page has it.
      injectedJavaScript={INSTAGRAM_START_SCRIPT}
      // Drawn in its own layer, so it's clipped like any view when it scrolls under the header.
      androidLayerType="hardware"
      // Lay the page out at the player's own width, not a 980 px desktop page shrunk to fit.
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
        const decision = decideInstagramNavigation(request.url, request.isTopFrame, uri);
        if (decision === 'outside') openOutside(request.url);
        return decision === 'allow';
      }}
      onOpenWindow={(event) => openOutside(event.nativeEvent.targetUrl)}
    />
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
