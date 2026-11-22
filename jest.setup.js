// Native-module boundaries for Jest (see .claude/rules/app-code.md: mock native modules at the
// boundary, never the logic under test).
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
