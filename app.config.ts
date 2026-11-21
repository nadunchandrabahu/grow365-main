import type { ConfigContext, ExpoConfig } from 'expo/config';

import withCleartextAllowlist from './plugins/with-cleartext-allowlist';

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

  const expoConfig: ExpoConfig = {
    ...config,
    name,
    slug: 'grow365',
    owner: 'nadunchandrabahu',
    version: '1.0.0',
    orientation: 'portrait',
    icon: './assets/images/icon.png',
    scheme,
    userInterfaceStyle: 'automatic',
    ios: {
      bundleIdentifier: id,
      icon: './assets/expo.icon',
    },
    android: {
      package: id,
      adaptiveIcon: {
        backgroundColor: '#E6F4FE',
        foregroundImage: './assets/images/android-icon-foreground.png',
        backgroundImage: './assets/images/android-icon-background.png',
        monochromeImage: './assets/images/android-icon-monochrome.png',
      },
      predictiveBackGestureEnabled: false,
    },
    web: {
      output: 'server',
      favicon: './assets/images/favicon.png',
    },
    plugins: [
      'expo-router',
      'expo-dev-client',
      [
        'expo-splash-screen',
        {
          backgroundColor: '#208AEF',
          image: './assets/images/splash-icon.png',
          imageWidth: 76,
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

  return variant === 'e2e'
    ? withCleartextAllowlist(expoConfig, { hosts: [...E2E_CLEARTEXT_HOSTS] })
    : expoConfig;
};
