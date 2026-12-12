// Metro (task 6.3): Expo's default config, with Sentry's serializer added so every bundle carries
// debug IDs that match its uploaded source maps (crash reports then point at our source lines).
// Plain CommonJS: Metro loads this file directly.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
