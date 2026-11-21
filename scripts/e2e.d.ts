export type AdbDevice = { serial: string; state: string };

export declare const MAESTRO_OUTPUT_DIR: string;
export declare function parseAdbDevices(output: string): AdbDevice[];
export declare function pickE2eDevice(devices: AdbDevice[], requested?: string): string;
export declare function buildMaestroArgs(serial: string, extraArgs: string[]): string[];
export declare function copyScreenshots(runDirs: string[], destRoot: string): string[];
