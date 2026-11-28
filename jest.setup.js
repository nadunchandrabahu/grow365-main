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
