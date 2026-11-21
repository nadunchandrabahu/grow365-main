import type { WebViewProps } from 'react-native-webview';

/**
 * Safety and behaviour settings for every study WebView (.claude/rules/reader.md, SPEC §7).
 *
 * originWhitelist is ['*'] on purpose. react-native-webview hands any URL outside the whitelist
 * straight to Linking.openURL before onShouldStartLoadWithRequest runs. With ['https://*'],
 * intent:, http: and other links would open without passing decideNavigation(). With ['*'],
 * every navigation reaches decideNavigation(), which only lets the https study load.
 */
export const READER_WEBVIEW_PROPS = {
  originWhitelist: ['*'],
  mixedContentMode: 'never' as const,
  allowFileAccess: false,
  allowFileAccessFromFileURLs: false,
  allowUniversalAccessFromFileURLs: false,
  allowsLinkPreview: false,
  setSupportMultipleWindows: false,
  javaScriptCanOpenWindowsAutomatically: false,
  allowsBackForwardNavigationGestures: false,
  allowsInlineMediaPlayback: true,
  mediaPlaybackRequiresUserAction: true,
  // Shared cookies so Adobe's cookie banner is dismissed once.
  sharedCookiesEnabled: true,
  thirdPartyCookiesEnabled: true,
  // Our injected script runs in the main frame only, never in Adobe's frames.
  injectedJavaScriptForMainFrameOnly: true,
  webviewDebuggingEnabled: __DEV__,
} satisfies Partial<WebViewProps>;
