import type { AndroidConfig, ConfigPlugin } from 'expo/config-plugins';

type AndroidManifest = AndroidConfig.Manifest.AndroidManifest;

declare const withCleartextAllowlist: ConfigPlugin<{ hosts: string[] }>;
export default withCleartextAllowlist;
export declare function buildNetworkSecurityConfig(hosts: string[]): string;
export declare function setNetworkSecurityConfig(manifest: AndroidManifest): AndroidManifest;
