#!/usr/bin/env node
// `npm run e2e`: runs every Maestro flow in .maestro on the Android emulator.
//
// Plain `maestro test .maestro` picks whichever Android device it finds first, and with
// a phone plugged in over USB that is often the phone, which cannot reach the
// emulator-only addresses the flows use (10.0.2.2 for Metro and local Supabase).
// This wrapper picks the running emulator, or the serial in E2E_DEVICE, and never
// silently picks a physical phone.
//
// Extra arguments go to `maestro test`, e.g. `npm run e2e -- --include-tags smoke`.
// Plain CommonJS so it runs with Node directly; types are in e2e.d.ts.
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// Maestro's run output (logs, commands, raw screenshots). Flows save screenshots as
// `takeScreenshot: screens/<name>`; after the run they are copied to artifacts/screens/.
const MAESTRO_OUTPUT_DIR = 'artifacts/maestro';
const SCREENSHOT_ROOT = 'artifacts';

/**
 * @param {string} output stdout of `adb devices`
 * @returns {{ serial: string, state: string }[]}
 */
function parseAdbDevices(output) {
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('*') && !line.startsWith('List of devices'))
    .map((line) => line.split(/\s+/))
    .filter((parts) => parts.length >= 2)
    .map(([serial, state]) => ({ serial, state }));
}

/**
 * @param {{ serial: string, state: string }[]} devices
 * @param {string | undefined} requested value of E2E_DEVICE
 * @returns {string} the serial to test on
 */
function pickE2eDevice(devices, requested) {
  const ready = devices.filter((d) => d.state === 'device');
  if (requested) {
    if (!ready.some((d) => d.serial === requested)) {
      throw new Error(
        `E2E_DEVICE=${requested} is not connected and ready. adb sees: ${describe(devices)}.`,
      );
    }
    return requested;
  }
  const emulators = ready.filter((d) => d.serial.startsWith('emulator-'));
  if (emulators.length === 0) {
    throw new Error(
      `No Android emulator is running (adb sees: ${describe(devices)}). ` +
        'Start the emulator, or set E2E_DEVICE=<serial> to choose a device on purpose.',
    );
  }
  if (emulators.length > 1) {
    throw new Error(
      `More than one emulator is running (${emulators.map((d) => d.serial).join(', ')}). ` +
        'Set E2E_DEVICE=<serial> to choose one.',
    );
  }
  return emulators[0].serial;
}

/**
 * @param {string} serial
 * @param {string[]} extraArgs
 * @returns {string[]}
 */
function buildMaestroArgs(serial, extraArgs) {
  return [
    '--device',
    serial,
    'test',
    '--test-output-dir',
    MAESTRO_OUTPUT_DIR,
    ...extraArgs,
    '.maestro',
  ];
}

/**
 * Maestro 2.12 keeps screenshots inside its run folder:
 * <output dir>/<run timestamp>/<flow>/takeScreenshot/<path given in the flow>.
 * Copies them out so `takeScreenshot: screens/launch` ends up at
 * <destRoot>/screens/launch.png. Overwrites older copies of the same name.
 *
 * @param {string[]} runDirs run folders created by this run
 * @param {string} destRoot usually artifacts/
 * @returns {string[]} paths of the copied files
 */
function copyScreenshots(runDirs, destRoot) {
  const copied = [];
  for (const runDir of runDirs) {
    for (const flow of fs.readdirSync(runDir, { withFileTypes: true })) {
      if (!flow.isDirectory()) continue;
      const shotsDir = path.join(runDir, flow.name, 'takeScreenshot');
      if (!fs.existsSync(shotsDir)) continue;
      for (const relative of fs.readdirSync(shotsDir, { recursive: true })) {
        const from = path.join(shotsDir, String(relative));
        if (!fs.statSync(from).isFile()) continue;
        const to = path.join(destRoot, String(relative));
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(from, to);
        copied.push(to);
      }
    }
  }
  return copied;
}

/** @returns {string[]} */
function listRunDirs() {
  if (!fs.existsSync(MAESTRO_OUTPUT_DIR)) return [];
  return fs
    .readdirSync(MAESTRO_OUTPUT_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(MAESTRO_OUTPUT_DIR, entry.name));
}

/** @param {{ serial: string, state: string }[]} devices */
function describe(devices) {
  return devices.length ? devices.map((d) => `${d.serial} (${d.state})`).join(', ') : 'nothing';
}

function main() {
  let serial;
  try {
    const adbOutput = execFileSync('adb', ['devices'], { encoding: 'utf8' });
    serial = pickE2eDevice(parseAdbDevices(adbOutput), process.env.E2E_DEVICE);
  } catch (error) {
    console.error(`e2e: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
  const args = buildMaestroArgs(serial, process.argv.slice(2));
  console.log(`e2e: maestro ${args.join(' ')}`);
  const runsBefore = new Set(listRunDirs());
  // maestro is a .bat on Windows, which Node only starts through cmd.exe.
  const [command, commandArgs] =
    process.platform === 'win32'
      ? ['cmd.exe', ['/d', '/c', 'maestro', ...args]]
      : ['maestro', args];
  const result = spawnSync(command, commandArgs, { stdio: 'inherit' });
  if (result.error) {
    console.error(`e2e: could not start maestro: ${result.error.message}`);
    return 1;
  }
  // Copy screenshots even when a flow failed: they help explain the failure.
  const newRuns = listRunDirs().filter((dir) => !runsBefore.has(dir));
  for (const file of copyScreenshots(newRuns, SCREENSHOT_ROOT)) {
    console.log(`e2e: screenshot ${file}`);
  }
  return result.status ?? 1;
}

module.exports = {
  MAESTRO_OUTPUT_DIR,
  parseAdbDevices,
  pickE2eDevice,
  buildMaestroArgs,
  copyScreenshots,
};

if (require.main === module) {
  process.exitCode = main();
}
