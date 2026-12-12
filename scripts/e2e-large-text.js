#!/usr/bin/env node
// `npm run e2e:large-text` (task 6.3): runs the `largetext` Maestro flow with Android's font size at
// its largest (font scale 2.0, the top of Settings → Display → Font size), then puts the
// emulator's own size back, pass or fail. Screenshots land in artifacts/screens/text-2.0/.
// Extra arguments go to scripts/e2e.js, e.g. `npm run e2e:large-text -- -e METRO_URL=…`.
// Plain CommonJS so it runs with Node directly; types are in e2e-large-text.d.ts.
const { execFileSync, spawnSync } = require('node:child_process');

const { parseAdbDevices, pickE2eDevice } = require('./e2e');

const LARGEST_FONT_SCALE = '2.0';

/**
 * The value to put back: Android reports `null` when the font size was never changed.
 * @param {string} reported stdout of `settings get system font_scale`
 * @returns {string | null} null means "delete the setting" (the phone's default)
 */
function previousFontScale(reported) {
  const value = reported.trim();
  return /^[0-9]+(\.[0-9]+)?$/.test(value) ? value : null;
}

/**
 * @param {string} serial
 * @param {string | null} scale null deletes the setting
 * @returns {string[]} adb arguments
 */
function fontScaleArgs(serial, scale) {
  return scale === null
    ? ['-s', serial, 'shell', 'settings', 'delete', 'system', 'font_scale']
    : ['-s', serial, 'shell', 'settings', 'put', 'system', 'font_scale', scale];
}

/**
 * @param {string[]} extraArgs
 * @returns {string[]} arguments for scripts/e2e.js
 */
function e2eArgs(extraArgs) {
  return [
    'scripts/e2e.js',
    '--include-tags',
    'largetext',
    '-e',
    `FONT_SCALE=${LARGEST_FONT_SCALE}`,
    ...extraArgs,
  ];
}

function main() {
  let serial;
  try {
    const devices = parseAdbDevices(execFileSync('adb', ['devices'], { encoding: 'utf8' }));
    serial = pickE2eDevice(devices, process.env.E2E_DEVICE);
  } catch (error) {
    console.error(`e2e:large-text: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
  const before = previousFontScale(
    execFileSync('adb', ['-s', serial, 'shell', 'settings', 'get', 'system', 'font_scale'], {
      encoding: 'utf8',
    }),
  );
  execFileSync('adb', fontScaleArgs(serial, LARGEST_FONT_SCALE));
  console.log(`e2e:large-text: font scale ${LARGEST_FONT_SCALE} on ${serial}`);
  try {
    const run = spawnSync(process.execPath, e2eArgs(process.argv.slice(2)), {
      stdio: 'inherit',
      env: { ...process.env, E2E_DEVICE: serial },
    });
    return run.status ?? 1;
  } finally {
    execFileSync('adb', fontScaleArgs(serial, before));
    console.log(`e2e:large-text: font scale back to ${before ?? 'the default'}`);
  }
}

module.exports = { LARGEST_FONT_SCALE, previousFontScale, fontScaleArgs, e2eArgs };

if (require.main === module) {
  process.exitCode = main();
}
