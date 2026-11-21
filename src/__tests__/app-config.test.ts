/**
 * @jest-environment node
 */
import type { ConfigContext, ExpoConfig } from 'expo/config';

import appConfig, { E2E_CLEARTEXT_HOSTS } from '../../app.config';
import {
  buildNetworkSecurityConfig,
  setNetworkSecurityConfig,
} from '../../plugins/with-cleartext-allowlist';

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
