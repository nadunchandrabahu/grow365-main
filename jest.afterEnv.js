/* global beforeEach */
// Runs after Jest's globals exist (beforeEach), unlike jest.setup.js.

// The expo-notifications stand-in keeps state between calls (task 5.3); start every test clean.
beforeEach(() => {
  require('expo-notifications').__mock.reset();
  require('expo-camera').__mock.reset();
});
