import type { Href } from 'expo-router';

/**
 * The Profile route (`src/app/(app)/profile/index.tsx`). The cast works around a Windows-only bug
 * in Expo's typed-route generator (@expo/router-server `typed-routes/generate.js`): it removes a
 * trailing `/index` before turning `\` into `/`, so on Windows the type says `/profile/index`.
 * The router itself resolves `/profile` (tests assert the pathname). Drop the cast once fixed.
 */
export const PROFILE_HREF = '/profile' as Href;
