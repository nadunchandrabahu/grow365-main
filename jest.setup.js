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

// react-native-pager-view is a native view. The stand-in renders every page (so tests can see
// all three), starts on `initialPage`, and reports page changes through onPageSelected like the
// real one: tests fire `pageSelected`, and `ref.setPage(n)` selects page n.
jest.mock('react-native-pager-view', () => {
  const React = require('react');
  const { View } = require('react-native');
  const PagerView = React.forwardRef(function PagerView(props, ref) {
    const select = (position) => props.onPageSelected?.({ nativeEvent: { position } });
    React.useImperativeHandle(ref, () => ({
      setPage: select,
      setPageWithoutAnimation: select,
      setScrollEnabled: () => {},
    }));
    return React.createElement(View, props, props.children);
  });
  return { __esModule: true, default: PagerView };
});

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

// @expo/ui's time picker is a native view (task 5.3). The stand-in renders a View that keeps its
// props, so tests can "pick" a time by firing its onValueChange (or onDismiss).
jest.mock('@expo/ui/community/datetime-picker', () => {
  const React = require('react');
  const { View } = require('react-native');
  const DateTimePicker = (props) => React.createElement(View, props);
  return { __esModule: true, DateTimePicker, default: DateTimePicker };
});
