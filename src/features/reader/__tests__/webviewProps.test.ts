import { READER_WEBVIEW_PROPS } from '@/features/reader/lib/webviewProps';

describe('READER_WEBVIEW_PROPS', () => {
  it('routes every navigation through decideNavigation (no automatic Linking hand-off)', () => {
    expect(READER_WEBVIEW_PROPS.originWhitelist).toEqual(['*']);
  });

  it('applies the safety settings from the reader rules', () => {
    expect(READER_WEBVIEW_PROPS).toMatchObject({
      mixedContentMode: 'never',
      allowFileAccess: false,
      allowFileAccessFromFileURLs: false,
      allowUniversalAccessFromFileURLs: false,
      allowsLinkPreview: false,
      setSupportMultipleWindows: false,
      javaScriptCanOpenWindowsAutomatically: false,
      allowsBackForwardNavigationGestures: false,
      injectedJavaScriptForMainFrameOnly: true,
    });
  });

  it('keeps cookies so the cookie banner stays dismissed, and media inline', () => {
    expect(READER_WEBVIEW_PROPS).toMatchObject({
      sharedCookiesEnabled: true,
      thirdPartyCookiesEnabled: true,
      allowsInlineMediaPlayback: true,
      mediaPlaybackRequiresUserAction: true,
    });
  });

  it('only allows WebView debugging in development', () => {
    expect(READER_WEBVIEW_PROPS.webviewDebuggingEnabled).toBe(__DEV__);
  });
});
