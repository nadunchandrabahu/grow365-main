#!/usr/bin/env node
// `npm run e2e`: runs every Maestro flow in .maestro on the Android emulator.
//
// Plain `maestro test .maestro` picks whichever Android device it finds first, and with
// a phone plugged in over USB that is often the phone, which cannot reach the
// emulator-only addresses the flows use (10.0.2.2 for Metro and local Supabase).
// This wrapper picks the running emulator, or the serial in E2E_DEVICE, and never
// silently picks a physical phone.
//
// Flows that need time to pass call a local-only helper that shifts the study dates
// (scripts/shift-study-dates.js, SPEC §11); the shift is undone when the run ends.
//
// Extra arguments go to `maestro test`, e.g. `npm run e2e -- --include-tags smoke`.
// Plain CommonJS so it runs with Node directly; types are in e2e.d.ts.
const { execFileSync, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { createShiftServer } = require('./shift-study-dates');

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
 * @param {string[]} [envArgs] `-e NAME=value` pairs for the flows
 * @returns {string[]}
 */
function buildMaestroArgs(serial, extraArgs, envArgs = []) {
  return [
    '--device',
    serial,
    'test',
    '--test-output-dir',
    MAESTRO_OUTPUT_DIR,
    ...envArgs,
    ...extraArgs,
    '.maestro',
  ];
}

/**
 * Some flow scripts call the local Supabase stack from the PC (task 1.4: a second sign-in that
 * must be signed out by Change password), so they need its publishable key. It's read from the
 * gitignored .env at run time and passed as LOCAL_SUPABASE_KEY, only when .env points at the
 * local stack and the value is a publishable key. Nothing is ever written to the repo.
 *
 * @param {string} dotenvText contents of .env ('' if missing)
 * @returns {string[]}
 */
function localSupabaseEnvArgs(dotenvText) {
  /** @type {Record<string, string>} */
  const values = {};
  for (const line of dotenvText.split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  const url = values.EXPO_PUBLIC_SUPABASE_URL ?? '';
  const key = values.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
  const isLocal = /^http:\/\/(10\.0\.2\.2|127\.0\.0\.1|localhost):\d+\/?$/.test(url);
  if (!isLocal || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return [];
  return ['-e', `LOCAL_SUPABASE_KEY=${key}`];
}

/**
 * For the console log: hides the value of every `-e NAME=value`.
 * @param {string[]} args
 * @returns {string[]}
 */
function maskArgs(args) {
  return args.map((arg, i) => (args[i - 1] === '-e' ? arg.replace(/=.*$/, '=***') : arg));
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

/**
 * Runs maestro and resolves with its exit code (async, so the shift server can answer flows).
 * @param {string[]} args
 * @returns {Promise<number>}
 */
function runMaestro(args) {
  // maestro is a .bat on Windows, which Node only starts through cmd.exe.
  const [command, commandArgs] =
    process.platform === 'win32'
      ? ['cmd.exe', ['/d', '/c', 'maestro', ...args]]
      : ['maestro', args];
  return new Promise((resolve) => {
    const child = spawn(command, commandArgs, { stdio: 'inherit' });
    child.once('error', (error) => {
      console.error(`e2e: could not start maestro: ${error.message}`);
      resolve(1);
    });
    child.once('exit', (code) => resolve(code ?? 1));
  });
}

// Pictures that flows add with `addMedia` (task 5.1 avatars, 6.1c group pictures).
const MEDIA_DIR = '.maestro/media';

/**
 * adb arguments that delete the copies `addMedia` left on the emulator. Each run adds another
 * "name (n).png"; at about 32 Android refuses a new one ("Failed to build unique file") and the
 * picture flows fail (seen 2026-12-04). Only these test files are touched, by name; names that
 * aren't plain file names are skipped.
 * @param {string} serial
 * @param {string[]} fileNames
 * @returns {string[] | null} null when there is nothing to clear
 */
function clearTestMediaArgs(serial, fileNames) {
  const stems = fileNames
    .filter((name) => /^[A-Za-z0-9._-]+$/.test(name))
    .map((name) => name.replace(/\.[^.]+$/, ''));
  if (stems.length === 0) return null;
  const where = stems.map((stem) => `_display_name LIKE '${stem}%'`).join(' OR ');
  return [
    '-s',
    serial,
    'shell',
    `content delete --uri content://media/external/images/media --where "${where}"`,
  ];
}

async function main() {
  let serial;
  try {
    const adbOutput = execFileSync('adb', ['devices'], { encoding: 'utf8' });
    serial = pickE2eDevice(parseAdbDevices(adbOutput), process.env.E2E_DEVICE);
  } catch (error) {
    console.error(`e2e: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
  const media = fs.existsSync(MEDIA_DIR) ? fs.readdirSync(MEDIA_DIR) : [];
  const clearArgs = clearTestMediaArgs(serial, media);
  if (clearArgs) {
    try {
      execFileSync('adb', clearArgs, { stdio: 'ignore' });
    } catch {
      console.log('e2e: could not clear old test pictures from the emulator (carrying on)');
    }
  }
  // Flows that need time to pass (task 3.3) shift the local study dates through this server;
  // whatever they leave shifted is undone when the run ends, pass or fail.
  const token = crypto.randomBytes(16).toString('hex');
  const shifts = createShiftServer({ token });
  const port = await shifts.listen();
  const dotenv = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '';
  const envArgs = [
    ...localSupabaseEnvArgs(dotenv),
    '-e',
    `STUDY_DATES_URL=http://127.0.0.1:${port}/${token}`,
  ];
  const args = buildMaestroArgs(serial, process.argv.slice(2), envArgs);
  console.log(`e2e: maestro ${maskArgs(args).join(' ')}`);
  const runsBefore = new Set(listRunDirs());
  let status = 1;
  try {
    status = await runMaestro(args);
  } finally {
    const left = shifts.netShift();
    try {
      await shifts.close();
      if (left !== 0) console.log(`e2e: moved the local study dates back by ${-left} day(s)`);
    } catch (error) {
      console.error(
        `e2e: could not move the study dates back (${left} day(s) shifted): ` +
          `${error instanceof Error ? error.message : String(error)}. ` +
          `Run \`node scripts/shift-study-dates.js ${-left}\` or \`npx supabase db reset\`.`,
      );
      status = 1;
    }
  }
  // Copy screenshots even when a flow failed: they help explain the failure.
  const newRuns = listRunDirs().filter((dir) => !runsBefore.has(dir));
  for (const file of copyScreenshots(newRuns, SCREENSHOT_ROOT)) {
    console.log(`e2e: screenshot ${file}`);
  }
  return status;
}

module.exports = {
  MAESTRO_OUTPUT_DIR,
  parseAdbDevices,
  pickE2eDevice,
  buildMaestroArgs,
  localSupabaseEnvArgs,
  maskArgs,
  copyScreenshots,
  clearTestMediaArgs,
};

if (require.main === module) {
  main().then((status) => {
    process.exitCode = status;
  });
}
