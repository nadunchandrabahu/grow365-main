// Native-module boundaries for Jest (see .claude/rules/app-code.md: mock native modules at the
// boundary, never the logic under test).
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Reanimated runs animations on the native UI thread, which Jest doesn't have. Its official mock
// fails to load with this version (see src/test/reanimatedMock.js), so a small boundary mock
// stands in. expo-router/testing-library re-mocks Reanimated with `react-native-reanimated/mock`
// (falling back to {} when that throws), so that path points at the same stand-in.
jest.mock('react-native-reanimated', () => require('./src/test/reanimatedMock'));
jest.mock('react-native-reanimated/mock', () => require('./src/test/reanimatedMock'));

// react-native-webview is a native view. The stand-in renders a View with the same props, so
// tests can read what the reader passes (source, safety settings) and play the page's part by
// calling its handlers: onMessage, onLoadEnd, onError, onShouldStartLoadWithRequest.
jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const WebView = React.forwardRef(function WebView(props, ref) {
    React.useImperativeHandle(ref, () => ({ injectJavaScript: () => {}, reload: () => {} }));
    return React.createElement(View, props);
  });
  return { __esModule: true, WebView, default: WebView };
});

// @sentry/react-native is a native SDK (task 6.3) whose core ships ES modules Jest can't load.
// Only init is used (src/lib/crashReporting.ts, which has its own tests of the options it passes).
jest.mock('@sentry/react-native', () => ({ __esModule: true, init: jest.fn() }));

// expo-haptics is a native module (task 2.6). Tests read the calls from this stand-in.
jest.mock('expo-haptics', () => ({
  __esModule: true,
  notificationAsync: jest.fn(async () => undefined),
  impactAsync: jest.fn(async () => undefined),
  selectionAsync: jest.fn(async () => undefined),
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
}));

// expo-notifications is a native module (task 5.3). A stateful stand-in: permission, channels,
// scheduled notifications and taps; tests drive it through `__mock`. jest.afterEnv.js resets it
// before every test.
jest.mock('expo-notifications', () => require('./src/test/notificationsMock'));

// expo-camera is a native module (task 6.1d, the invite QR scanner). A stateful stand-in for the
// permission; CameraView renders a View so tests can call its onBarcodeScanned.
jest.mock('expo-camera', () => require('./src/test/cameraMock'));

// @expo/ui's time picker is a native view (task 5.3). The stand-in renders a View that keeps its
// props, so tests can "pick" a time by firing its onValueChange (or onDismiss).
jest.mock('@expo/ui/community/datetime-picker', () => {
  const React = require('react');
  const { View } = require('react-native');
  const DateTimePicker = (props) => React.createElement(View, props);
  return { __esModule: true, DateTimePicker, default: DateTimePicker };
});

// Google sign-in (task 6.1) is a Nitro native module. The stand-in keeps the library's pure
// helpers and status codes; its native calls are jest mocks that tests drive (by default the
// person picks an account and Google returns an ID token).
jest.mock('react-native-nitro-google-signin', () => {
  const statusCodes = {
    ONE_TAP_START_FAILED: 'ONE_TAP_START_FAILED',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
    IN_PROGRESS: 'IN_PROGRESS',
    SIGN_IN_REQUIRED: 'SIGN_IN_REQUIRED',
    SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
    DEVELOPER_ERROR: 'DEVELOPER_ERROR',
    SIGN_OUT_FAILED: 'SIGN_OUT_FAILED',
    REVOKE_ACCESS_FAILED: 'REVOKE_ACCESS_FAILED',
  };
  class GoogleSignInError extends Error {
    constructor(code, message) {
      super(message ?? code);
      this.name = 'GoogleSignInError';
      this.code = code;
    }
  }
  const success = {
    type: 'success',
    data: {
      idToken: 'google-id-token',
      user: { id: 'g-1', email: 'alice@test.local', name: 'Alice Google' },
    },
  };
  return {
    __esModule: true,
    statusCodes,
    GoogleSignInError,
    isSuccessResponse: (r) => r?.type === 'success',
    isCancelledResponse: (r) => r?.type === 'cancelled',
    isNoSavedCredentialFoundResponse: (r) => r?.type === 'noSavedCredentialFound',
    isErrorWithCode: (e) => typeof e === 'object' && e !== null && typeof e.code === 'string',
    GoogleOneTapSignIn: {
      configure: jest.fn(),
      checkPlayServices: jest.fn(async () => undefined),
      signIn: jest.fn(async () => success),
      createAccount: jest.fn(async () => success),
      presentExplicitSignIn: jest.fn(async () => success),
      signOut: jest.fn(async () => undefined),
    },
  };
});
