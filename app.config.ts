import { existsSync } from 'node:fs';
import type { ConfigContext, ExpoConfig } from 'expo/config';

import withCleartextAllowlist from './plugins/with-cleartext-allowlist';
import withGoogleSignInPods from './plugins/with-google-signin-pods';

/**
 * APP_VARIANT picks the identity (DECISIONS D13). Every EAS profile sets it
 * explicitly (enforced by src/__tests__/eas-json.test.ts). Local commands
 * (`npx expo start`, `npx expo run:android`) leave it unset and get development.
 * `e2e` is the Android test APK: preview identity, cleartext only to 10.0.2.2.
 */
const VARIANTS = {
  development: { name: 'Grow365 Dev', id: 'net.grow365.app.dev', scheme: 'grow365-dev' },
  preview: { name: 'Grow365 Preview', id: 'net.grow365.app.preview', scheme: 'grow365-preview' },
  production: { name: 'Grow365', id: 'net.grow365.app', scheme: 'grow365' },
  e2e: { name: 'Grow365 E2E', id: 'net.grow365.app.preview', scheme: 'grow365-preview' },
} as const;

type AppVariant = keyof typeof VARIANTS;

const EAS_PROJECT_ID = '91ca160d-caab-4c9d-a607-6210ff87e3ac';

const BRAND_BLUE = '#004080';

/** Why the camera is asked for (iOS shows it in the permission prompt; task 6.1d). */
export const CAMERA_TEXT = 'Grow365 uses the camera only to scan a group’s invite QR code.';

/** Android crop screen of the photo picker: white controls on a brand-blue toolbar. */
const CROP_COLORS = {
  cropToolbarColor: BRAND_BLUE,
  cropToolbarIconColor: '#FFFFFF',
  cropToolbarActionTextColor: '#FFFFFF',
  cropBackButtonIconColor: '#FFFFFF',
};

/**
 * The app icon: Lou's "365 and a drop" artwork, the exact picture (new-icon.svg, 2026-12-17,
 * SPEC §8). Every file comes from `scripts/make-icons.cjs` (Lou's file in
 * assets/images/app-icon/source/);
 * src/__tests__/app-config.test.ts checks sizes and transparency.
 */
const ICONS = {
  icon: './assets/images/app-icon/icon.png',
  androidForeground: './assets/images/app-icon/android-foreground.png',
  androidBackground: './assets/images/app-icon/android-background.png',
  androidMonochrome: './assets/images/app-icon/android-monochrome.png',
  splash: './assets/images/app-icon/splash.png',
  favicon: './assets/images/app-icon/favicon.png',
  notification: './assets/images/app-icon/notification-icon.png',
} as const;
/** The middle of the icon's blue ground (make-icons prints it), for launchers that use a colour. */
const ICON_BLUE = '#1487DF';

/** Firebase's Android config for push (task 5.4), if this machine or EAS build has it. */
function googleServicesFile(): { googleServicesFile?: string } {
  const fromEas = process.env.GOOGLE_SERVICES_JSON;
  if (fromEas) return { googleServicesFile: fromEas };
  return existsSync('./google-services.json')
    ? { googleServicesFile: './google-services.json' }
    : {};
}

/**
 * Crash reporting (task 6.3): Sentry's config plugin. Source maps and native debug files upload
 * during a build only when SENTRY_AUTH_TOKEN is set (an EAS secret, never in the repo); local and
 * test builds have no token, so they skip the upload instead of failing. The organisation and
 * project slugs are not secret and come from SENTRY_ORG and SENTRY_PROJECT.
 */
export function sentryPlugin(vars: Record<string, string | undefined>): [string, object] {
  return [
    '@sentry/react-native/expo',
    {
      url: 'https://sentry.io/',
      organization: vars.SENTRY_ORG || undefined,
      project: vars.SENTRY_PROJECT || undefined,
      disableAutoUpload: !vars.SENTRY_AUTH_TOKEN,
    },
  ];
}

/**
 * Google sign-in on iOS (task 6.1) returns to the app through the reversed iOS client ID as a
 * URL scheme. It comes from the same public variable the app reads; without it the plugin is
 * left out (Android needs no plugin: the Web client ID is passed at runtime) and the app hides
 * the Google button on iOS.
 */
export function googleSignInPlugin(
  iosClientId: string | undefined,
): [string, { iosUrlScheme: string }] | null {
  const match = /^([0-9]+-[a-z0-9]+)\.apps\.googleusercontent\.com$/.exec(
    iosClientId?.trim() ?? '',
  );
  return match
    ? [
        'react-native-nitro-google-signin',
        { iosUrlScheme: `com.googleusercontent.apps.${match[1]}` },
      ]
    : null;
}

/** The only host the e2e APK may reach over plain http (emulator → PC). */
export const E2E_CLEARTEXT_HOSTS = ['10.0.2.2'] as const;

function readVariant(raw: string | undefined): AppVariant {
  const value = raw?.trim() || 'development';
  if (!Object.hasOwn(VARIANTS, value)) {
    throw new Error(
      `Unknown APP_VARIANT "${value}". Use one of: ${Object.keys(VARIANTS).join(', ')}.`,
    );
  }
  return value as AppVariant;
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const variant = readVariant(process.env.APP_VARIANT);
  const { name, id, scheme } = VARIANTS[variant];
  const googlePlugin = googleSignInPlugin(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID);

  const expoConfig: ExpoConfig = {
    ...config,
    name,
    slug: 'grow365',
    owner: 'nadunchandrabahu',
    version: '3.8.0',
    orientation: 'portrait',
    icon: ICONS.icon,
    scheme,
    userInterfaceStyle: 'automatic',
    ios: {
      bundleIdentifier: id,
      icon: ICONS.icon,
      // Sign in with Apple (task 6.1): the capability must also be on the App ID (EAS syncs it).
      usesAppleSignIn: true,
    },
    android: {
      package: id,
      // Test APKs (docs/TEST_BUILDS.md): +1 with each sideloaded build. EAS builds use the
      // remote versionCode instead (appVersionSource: "remote").
      versionCode: 15,
      // Android push (task 5.4): Firebase's config, from the gitignored file locally or the EAS
      // file variable GOOGLE_SERVICES_JSON in cloud builds. Left out when neither exists (CI, a
      // fresh clone), so builds still work without push.
      ...googleServicesFile(),
      adaptiveIcon: {
        backgroundColor: ICON_BLUE,
        backgroundImage: ICONS.androidBackground,
        foregroundImage: ICONS.androidForeground,
        monochromeImage: ICONS.androidMonochrome,
      },
      predictiveBackGestureEnabled: false,
      // Photos come through the system photo picker, which needs no permission
      // (STORE_COMPLIANCE.md). Block these in case a library adds them.
      // expo-image-picker also declares the old storage permissions; the photo picker (and its
      // fallback on older Android) works without them, so they're blocked too (task 5.1).
      blockedPermissions: [
        'android.permission.READ_MEDIA_IMAGES',
        'android.permission.READ_MEDIA_VIDEO',
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
        // The daily reminder is best-effort (task 5.3): Android may deliver it a few minutes
        // late, and Google Play limits exact alarms to alarm-clock and calendar apps.
        'android.permission.SCHEDULE_EXACT_ALARM',
        'android.permission.USE_EXACT_ALARM',
      ],
    },
    web: {
      output: 'server',
      favicon: ICONS.favicon,
    },
    plugins: [
      'expo-router',
      'expo-dev-client',
      // expo-status-bar 58.0.6 ships a config plugin (start style and visibility). No options:
      // the app sets the style at runtime from the theme. Listed because `expo install --fix`
      // can't edit this TypeScript config itself.
      'expo-status-bar',
      // Keeps SecureStore (the session key) out of Android Auto Backup. No biometrics are
      // used, so no Face ID usage text is added to iOS.
      ['expo-secure-store', { faceIDPermission: false }],
      // Profile photo (task 5.1, R8): the system photo picker only. No microphone, so it's
      // blocked on Android and its usage text left out on iOS. The picker on iOS 14+ needs no
      // library permission; the text is there for older paths. The picker never opens the camera,
      // but the scanner below needs it (task 6.1d), so the picker gets the same camera text
      // rather than `false` (which would block the camera on Android and drop the iOS text).
      [
        'expo-image-picker',
        {
          photosPermission: 'Grow365 uses a photo you choose as your profile picture.',
          cameraPermission: CAMERA_TEXT,
          microphonePermission: false,
          colors: CROP_COLORS,
          dark: { colors: CROP_COLORS },
        },
      ],
      // Group invites (task 6.1d): the in-app QR scanner. Camera only: no microphone on either
      // platform, so no RECORD_AUDIO and no iOS microphone text.
      [
        'expo-camera',
        {
          cameraPermission: CAMERA_TEXT,
          microphonePermission: false,
          recordAudioAndroid: false,
        },
      ],
      // Notifications (task 5.3, R9): the daily reminder (local) and, from 5.4, group pushes.
      // Android shows the white tree tinted brand blue. Permission is asked in context, never at
      // launch; on Android 13+ that's POST_NOTIFICATIONS, which the library declares.
      [
        'expo-notifications',
        {
          icon: ICONS.notification,
          color: BRAND_BLUE,
          enableBackgroundRemoteNotifications: false,
        },
      ],
      // Sign in with Apple (task 6.1, iOS only): adds the entitlement.
      'expo-apple-authentication',
      sentryPlugin(process.env),
      ...(googlePlugin ? [googlePlugin] : []),
      [
        'expo-splash-screen',
        {
          backgroundColor: BRAND_BLUE,
          image: ICONS.splash,
          imageWidth: 200,
          dark: { backgroundColor: BRAND_BLUE, image: ICONS.splash },
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
      reactCompiler: true,
    },
    extra: {
      ...config.extra,
      appVariant: variant,
      eas: { projectId: EAS_PROJECT_ID },
    },
  };

  // iOS: Google sign-in's pods need modular headers in every build, with or without the
  // Google plugin above (otherwise `pod install` fails).
  const withPods = withGoogleSignInPods(expoConfig);
  return variant === 'e2e'
    ? withCleartextAllowlist(withPods, { hosts: [...E2E_CLEARTEXT_HOSTS] })
    : withPods;
};
