/**
 * @jest-environment node
 */
/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';

import type { ConfigContext, ExpoConfig } from 'expo/config';

import appConfig, {
  CAMERA_TEXT,
  E2E_CLEARTEXT_HOSTS,
  googleSignInPlugin,
  sentryPlugin,
} from '../../app.config';
import {
  buildNetworkSecurityConfig,
  setNetworkSecurityConfig,
} from '../../plugins/with-cleartext-allowlist';
import { addGoogleSignInPods } from '../../plugins/with-google-signin-pods';

const context = {
  config: {},
  projectRoot: process.cwd(),
  staticConfigPath: null,
  packageJsonPath: null,
} as unknown as ConfigContext;

function configFor(variant: string | undefined): ExpoConfig {
  const previous = process.env.APP_VARIANT;
  if (variant === undefined) delete process.env.APP_VARIANT;
  else process.env.APP_VARIANT = variant;
  try {
    return appConfig(context);
  } finally {
    if (previous === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = previous;
  }
}

// The plugin registers Android manifest and file mods on the config; no other
// part of the config adds Android mods, so their presence means it was applied.
function usesCleartextPlugin(config: ExpoConfig): boolean {
  const android = (config as { mods?: { android?: Record<string, unknown> } }).mods?.android;
  return typeof android?.manifest === 'function' && typeof android?.dangerous === 'function';
}

describe('app.config.ts variants', () => {
  it.each([
    ['production', 'Grow365', 'net.grow365.app', 'grow365'],
    ['preview', 'Grow365 Preview', 'net.grow365.app.preview', 'grow365-preview'],
    ['development', 'Grow365 Dev', 'net.grow365.app.dev', 'grow365-dev'],
  ])('%s has its own name, identifiers and scheme', (variant, name, id, scheme) => {
    const config = configFor(variant);
    expect(config.name).toBe(name);
    expect(config.ios?.bundleIdentifier).toBe(id);
    expect(config.android?.package).toBe(id);
    expect(config.scheme).toBe(scheme);
  });

  it('defaults to development when APP_VARIANT is unset or empty (local commands)', () => {
    expect(configFor(undefined).android?.package).toBe('net.grow365.app.dev');
    expect(configFor('').android?.package).toBe('net.grow365.app.dev');
  });

  it('rejects an unknown APP_VARIANT instead of guessing', () => {
    expect(() => configFor('staging')).toThrow(/APP_VARIANT/);
  });

  it('keeps the three installable identifiers distinct so they sit side by side', () => {
    const ids = ['development', 'preview', 'production'].map((v) => configFor(v).android?.package);
    expect(new Set(ids).size).toBe(3);
  });

  it('e2e uses the preview identity and is the only variant allowing cleartext', () => {
    const e2e = configFor('e2e');
    expect(e2e.android?.package).toBe('net.grow365.app.preview');
    expect(usesCleartextPlugin(e2e)).toBe(true);
    expect(E2E_CLEARTEXT_HOSTS).toEqual(['10.0.2.2']);
    for (const v of ['development', 'preview', 'production']) {
      expect(usesCleartextPlugin(configFor(v))).toBe(false);
    }
  });

  it('is owned by the nadunchandrabahu Expo account and linked to an EAS project', () => {
    const config = configFor('production');
    expect(config.owner).toBe('nadunchandrabahu');
    expect(config.slug).toBe('grow365');
    expect(config.extra?.eas?.projectId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('keeps the expo-router and dev-client friendly basics', () => {
    const config = configFor('development');
    expect(config.plugins).toContain('expo-router');
    expect(config.plugins).toContain('expo-dev-client');
    expect(config.experiments?.typedRoutes).toBe(true);
  });
});

describe('cleartext allowlist plugin', () => {
  it('builds a config that blocks cleartext except for the listed host', () => {
    const xml = buildNetworkSecurityConfig(['10.0.2.2']);
    expect(xml).toMatch(/<base-config cleartextTrafficPermitted="false"/);
    expect(xml).toMatch(
      /<domain-config cleartextTrafficPermitted="true">\s*<domain includeSubdomains="false">10\.0\.2\.2<\/domain>/,
    );
    expect(xml.match(/<domain /g)).toHaveLength(1);
  });

  it('refuses an empty or malformed host list', () => {
    expect(() => buildNetworkSecurityConfig([])).toThrow();
    expect(() => buildNetworkSecurityConfig(['10.0.2.2"/><x'])).toThrow();
  });

  it('points the application at the network security config and turns cleartext off', () => {
    const manifest = {
      manifest: {
        $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
        application: [{ $: { 'android:name': '.MainApplication' } }],
      },
    };
    const result = setNetworkSecurityConfig(manifest as never);
    const app = (result as typeof manifest).manifest.application[0].$ as Record<string, string>;
    expect(app['android:networkSecurityConfig']).toBe('@xml/network_security_config');
    expect(app['android:usesCleartextTraffic']).toBe('false');
  });
});

/** Width, height and PNG colour type (2 = RGB, 6 = RGBA) from the IHDR chunk. */
function pngInfo(relativePath: string) {
  const bytes = fs.readFileSync(path.join(process.cwd(), relativePath));
  expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), colorType: bytes[25] };
}

type SplashOptions = { backgroundColor?: string; image?: string; dark?: SplashOptions };

function splashOptions(config: ExpoConfig): SplashOptions {
  const entry = config.plugins?.find(
    (p): p is [string, SplashOptions] => Array.isArray(p) && p[0] === 'expo-splash-screen',
  );
  if (!entry) throw new Error('expo-splash-screen plugin missing');
  return entry[1];
}

describe('app identity (SPEC §8) and permissions', () => {
  const config = configFor('production');

  it('uses a square, full-bleed 1024 PNG without transparency as the app icon', () => {
    expect(config.icon).toBeDefined();
    expect(config.ios?.icon).toBe(config.icon);
    expect(pngInfo(config.icon as string)).toEqual({ width: 1024, height: 1024, colorType: 2 });
  });

  it('uses the app icon artwork (Lou’s 365 and drop, 2026-12-17), not the placeholders', () => {
    const files = [
      config.icon,
      config.android?.adaptiveIcon?.foregroundImage,
      config.android?.adaptiveIcon?.backgroundImage,
      config.android?.adaptiveIcon?.monochromeImage,
      splashOptions(config).image,
      config.web?.favicon,
    ];
    for (const file of files) expect(file).toMatch(/^\.\/assets\/images\/app-icon\/[a-z-]+\.png$/);
  });

  it('uses a transparent 1024 foreground and monochrome on the icon’s own blue ground for the Android adaptive icon', () => {
    const adaptive = config.android?.adaptiveIcon;
    // The ground is a gradient image; the colour is its middle blue, for launchers that want one.
    expect(adaptive?.backgroundColor).toBe('#1684E0');
    expect(pngInfo(adaptive?.backgroundImage as string)).toEqual({
      width: 1024,
      height: 1024,
      colorType: 2,
    });
    for (const file of [adaptive?.foregroundImage, adaptive?.monochromeImage]) {
      expect(pngInfo(file as string)).toEqual({ width: 1024, height: 1024, colorType: 6 });
    }
  });

  it('shows the splash image on brand blue in light and dark mode', () => {
    const splash = splashOptions(config);
    expect(splash.backgroundColor).toBe('#004080');
    expect(splash.dark?.backgroundColor).toBe('#004080');
    const info = pngInfo(splash.image as string);
    expect(info.colorType).toBe(6);
    expect(info.width).toBe(info.height);
  });

  it('has a favicon for web', () => {
    expect(pngInfo(config.web?.favicon as string)).toMatchObject({ width: 48, height: 48 });
  });

  it('blocks the broad media permissions; the system photo picker is enough', () => {
    for (const variant of ['development', 'preview', 'production', 'e2e']) {
      expect(configFor(variant).android?.blockedPermissions).toEqual(
        expect.arrayContaining([
          'android.permission.READ_MEDIA_IMAGES',
          'android.permission.READ_MEDIA_VIDEO',
          'android.permission.READ_EXTERNAL_STORAGE',
          'android.permission.WRITE_EXTERNAL_STORAGE',
        ]),
      );
    }
  });

  it('sets up notifications with a white 96 px icon tinted brand blue, and no exact alarms (task 5.3)', () => {
    const entry = config.plugins?.find(
      (p): p is [string, Record<string, unknown>] =>
        Array.isArray(p) && p[0] === 'expo-notifications',
    );
    expect(entry?.[1]).toMatchObject({ color: '#004080' });
    expect(pngInfo(entry?.[1].icon as string)).toEqual({ width: 96, height: 96, colorType: 6 });
    for (const variant of ['development', 'preview', 'production', 'e2e']) {
      expect(configFor(variant).android?.blockedPermissions).toEqual(
        expect.arrayContaining([
          'android.permission.SCHEDULE_EXACT_ALARM',
          'android.permission.USE_EXACT_ALARM',
        ]),
      );
    }
  });

  it('takes the Firebase Android config from the EAS file variable when set (task 5.4)', () => {
    const previous = process.env.GOOGLE_SERVICES_JSON;
    process.env.GOOGLE_SERVICES_JSON = '/eas/secrets/google-services.json';
    try {
      expect(configFor('production').android?.googleServicesFile).toBe(
        '/eas/secrets/google-services.json',
      );
    } finally {
      if (previous === undefined) delete process.env.GOOGLE_SERVICES_JSON;
      else process.env.GOOGLE_SERVICES_JSON = previous;
    }
  });

  it('adds Sentry’s plugin, uploading source maps only with an auth token (task 6.3)', () => {
    expect(config.plugins).toContainEqual(sentryPlugin(process.env));
    expect(sentryPlugin({})).toEqual([
      '@sentry/react-native/expo',
      {
        url: 'https://sentry.io/',
        organization: undefined,
        project: undefined,
        disableAutoUpload: true,
      },
    ]);
    expect(
      sentryPlugin({ SENTRY_ORG: 'grow', SENTRY_PROJECT: 'app', SENTRY_AUTH_TOKEN: 'token' })[1],
    ).toEqual({
      url: 'https://sentry.io/',
      organization: 'grow',
      project: 'app',
      disableAutoUpload: false,
    });
  });

  it('turns on Sign in with Apple for iOS (task 6.1)', () => {
    expect(config.ios?.usesAppleSignIn).toBe(true);
    expect(config.plugins).toContain('expo-apple-authentication');
  });

  it('adds the Google sign-in plugin only with an iOS client ID, using its reversed form (task 6.1)', () => {
    expect(googleSignInPlugin(undefined)).toBeNull();
    expect(googleSignInPlugin('')).toBeNull();
    expect(googleSignInPlugin('not-a-client-id')).toBeNull();
    expect(googleSignInPlugin(' 123456-abc123.apps.googleusercontent.com ')).toEqual([
      'react-native-nitro-google-signin',
      { iosUrlScheme: 'com.googleusercontent.apps.123456-abc123' },
    ]);
  });

  it('gives Google sign-in pods modular headers in every iOS build, once (pod install fix)', () => {
    const podfile = [
      "target 'Grow365Preview' do",
      '  config = use_native_modules!(config_command)',
      'end',
      '',
    ].join('\n');
    const patched = addGoogleSignInPods(podfile);
    for (const pod of ['AppCheckCore', 'GoogleUtilities', 'RecaptchaInterop']) {
      expect(patched).toContain(`pod '${pod}', :modular_headers => true`);
    }
    // Inside the target, before use_native_modules!.
    expect(patched.indexOf('AppCheckCore')).toBeLessThan(patched.indexOf('use_native_modules'));
    expect(patched.indexOf("target 'Grow365Preview'")).toBeLessThan(
      patched.indexOf('AppCheckCore'),
    );
    // Running again (or after the library's own plugin, same tag) adds nothing.
    expect(addGoogleSignInPods(patched)).toBe(patched);
    // Applied for every variant, with or without an iOS client ID.
    for (const variant of ['development', 'preview', 'production', 'e2e']) {
      // withPodfile registers an `ios.podfile` mod (not in ModConfig's type).
      const { mods } = configFor(variant) as ExpoConfig & {
        mods?: { ios?: Record<string, unknown> };
      };
      expect(mods?.ios?.podfile).toEqual(expect.any(Function));
    }
  });

  it('uses the photo picker without microphone access, and the scanner’s camera text (5.1, 6.1d)', () => {
    const entry = config.plugins?.find(
      (p): p is [string, Record<string, unknown>] =>
        Array.isArray(p) && p[0] === 'expo-image-picker',
    );
    // `false` here would block the camera the scanner needs; both plugins share one text.
    expect(entry?.[1]).toEqual(
      expect.objectContaining({ cameraPermission: CAMERA_TEXT, microphonePermission: false }),
    );
  });

  it('asks for the camera only to scan invites, with no microphone (task 6.1d)', () => {
    const entry = config.plugins?.find(
      (p): p is [string, Record<string, unknown>] => Array.isArray(p) && p[0] === 'expo-camera',
    );
    expect(entry?.[1]).toEqual({
      cameraPermission: CAMERA_TEXT,
      microphonePermission: false,
      recordAudioAndroid: false,
    });
    expect(CAMERA_TEXT).toMatch(/QR code/);
    // Microphone stays blocked on Android (the photo picker's `microphonePermission: false`).
    expect(config.android?.blockedPermissions ?? []).not.toContain('android.permission.CAMERA');
  });
});
