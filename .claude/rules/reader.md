---
paths:
  - "src/features/reader/**"
  - "src/app/(app)/study/**"
---

# Study reader rules (react-native-webview)

The reader shows a third-party web page inside the app. Treat the page as untrusted.

Loading
- Source: the study's `express_url` from the server, plus `?page-mode=static` when `app_config.reader_mode` is `static`. Never build URLs from user input.
- Show the cover image as a skeleton until the page's first content arrives (not `onLoadEnd`, which waits 30–60 s for every image and tracker); show error and offline states with Retry on `onError` / `onHttpError`.

Navigation
- `onShouldStartLoadWithRequest` allows only main-frame loads of the study URL (same origin and path, optional `page-mode` query). Everything else: return false and open it with `Linking.openURL` (http/https, `mailto:`, `tel:`). Unit-test this function with real URLs from the sample page (social links, Adobe legal links, the malformed `http://grow@grow365.net/` link).
- `setSupportMultipleWindows={false}`, `javaScriptCanOpenWindowsAutomatically={false}`, `allowsBackForwardNavigationGestures={false}`.

Safety
- `originWhitelist={['*']}` (all navigations must reach the allowlist; react-native-webview opens anything outside the whitelist itself), use `READER_WEBVIEW_PROPS` from `src/features/reader/lib/webviewProps.ts`. `mixedContentMode="never"`, `allowFileAccess={false}`, `allowsLinkPreview={false}`.
- Never inject tokens, user data or Supabase details into the page, and never expose functions to it.
- `onMessage`: parse with zod against the message shapes we inject (today `{ type: 'content' }`, `{ type: 'tap' }` and, from 6.1f, `{ type: 'section', practice: boolean }`); ignore anything else silently.
- `webviewDebuggingEnabled` only in development builds.

Behaviour
- `allowsInlineMediaPlayback`, `mediaPlaybackRequiresUserAction`, shared cookies on (iOS `sharedCookiesEnabled`, Android `thirdPartyCookiesEnabled`) so Adobe's cookie banner is dismissed once.
- Don't change the page's content or hide Adobe's elements unless SPEC open question 9 has been answered yes.
- View tracking per SPEC R3: foreground seconds after load, paused on background (AppState) and blur; report every 15 s and on exit through `record_study_view`.

Tests
- Unit tests for the URL allowlist, message parser and timer (with a fake clock).
- A Maestro flow that opens today's study, waits for content, screenshots it and goes back.
