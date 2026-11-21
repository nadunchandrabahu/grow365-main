/**
 * Config plugin for the e2e variant only: Android blocks plain http everywhere
 * except the listed hosts (the emulator's alias for the PC, 10.0.2.2, where
 * local Supabase runs). Release and store builds never use this plugin.
 *
 * Plain CommonJS because Expo's config loader does not compile TypeScript
 * files imported by app.config.ts. Types live in the sibling .d.ts file.
 */
const fs = require('node:fs');
const path = require('node:path');

const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const RESOURCE_NAME = 'network_security_config';
const HOST_PATTERN = /^[A-Za-z0-9.-]+$/;

/** @param {string[]} hosts */
function buildNetworkSecurityConfig(hosts) {
  if (!Array.isArray(hosts) || hosts.length === 0) {
    throw new Error('with-cleartext-allowlist: at least one host is required');
  }
  for (const host of hosts) {
    if (typeof host !== 'string' || !HOST_PATTERN.test(host)) {
      throw new Error(`with-cleartext-allowlist: invalid host "${String(host)}"`);
    }
  }
  const domains = hosts
    .map((host) => `    <domain includeSubdomains="false">${host}</domain>`)
    .join('\n');
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<network-security-config>',
    '  <base-config cleartextTrafficPermitted="false" />',
    '  <domain-config cleartextTrafficPermitted="true">',
    domains,
    '  </domain-config>',
    '</network-security-config>',
    '',
  ].join('\n');
}

function setNetworkSecurityConfig(manifest) {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  app.$ = {
    ...app.$,
    'android:networkSecurityConfig': `@xml/${RESOURCE_NAME}`,
    'android:usesCleartextTraffic': 'false',
  };
  return manifest;
}

function withCleartextAllowlist(config, { hosts }) {
  const xml = buildNetworkSecurityConfig(hosts);

  config = withAndroidManifest(config, (mod) => {
    mod.modResults = setNetworkSecurityConfig(mod.modResults);
    return mod;
  });

  return withDangerousMod(config, [
    'android',
    (mod) => {
      const dir = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${RESOURCE_NAME}.xml`), xml);
      return mod;
    },
  ]);
}

module.exports = withCleartextAllowlist;
module.exports.default = withCleartextAllowlist;
module.exports.buildNetworkSecurityConfig = buildNetworkSecurityConfig;
module.exports.setNetworkSecurityConfig = setNetworkSecurityConfig;
