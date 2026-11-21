/**
 * @jest-environment node
 */
// Node's types for this test of a Node script (@types/node comes with Jest);
// tsconfig only loads `jest` types so app code doesn't see Node APIs.
/// <reference types="node" />
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  MAESTRO_OUTPUT_DIR,
  buildMaestroArgs,
  copyScreenshots,
  parseAdbDevices,
  pickE2eDevice,
} from '../../scripts/e2e';

const ADB_PHONE_AND_EMULATOR = [
  '* daemon not running; starting now at tcp:5037',
  '* daemon started successfully',
  'List of devices attached',
  '57021FDCH0031G\tdevice',
  'emulator-5554\tdevice',
  '',
].join('\r\n');

describe('parseAdbDevices', () => {
  it('reads serials and states and ignores headers and daemon noise', () => {
    expect(parseAdbDevices(ADB_PHONE_AND_EMULATOR)).toEqual([
      { serial: '57021FDCH0031G', state: 'device' },
      { serial: 'emulator-5554', state: 'device' },
    ]);
  });

  it('keeps offline and unauthorized devices so they can be reported', () => {
    const out = 'List of devices attached\nemulator-5556\toffline\nABC123\tunauthorized\n';
    expect(parseAdbDevices(out)).toEqual([
      { serial: 'emulator-5556', state: 'offline' },
      { serial: 'ABC123', state: 'unauthorized' },
    ]);
  });

  it('returns an empty list when nothing is attached', () => {
    expect(parseAdbDevices('List of devices attached\n\n')).toEqual([]);
  });
});

describe('pickE2eDevice', () => {
  const phone = { serial: '57021FDCH0031G', state: 'device' };
  const emulator = { serial: 'emulator-5554', state: 'device' };

  it('picks the emulator and never a physical phone', () => {
    expect(pickE2eDevice([phone, emulator])).toBe('emulator-5554');
  });

  it('fails when only a physical phone is connected', () => {
    expect(() => pickE2eDevice([phone])).toThrow(/No Android emulator is running/);
  });

  it('fails when no device is connected', () => {
    expect(() => pickE2eDevice([])).toThrow(/No Android emulator is running/);
  });

  it('ignores an emulator that is still booting or offline', () => {
    expect(() => pickE2eDevice([{ serial: 'emulator-5554', state: 'offline' }])).toThrow(
      /No Android emulator is running/,
    );
  });

  it('asks for E2E_DEVICE when more than one emulator is running', () => {
    const second = { serial: 'emulator-5556', state: 'device' };
    expect(() => pickE2eDevice([emulator, second])).toThrow(/E2E_DEVICE/);
  });

  it('uses E2E_DEVICE when it names a connected device', () => {
    const second = { serial: 'emulator-5556', state: 'device' };
    expect(pickE2eDevice([emulator, second], 'emulator-5556')).toBe('emulator-5556');
  });

  it('fails when E2E_DEVICE names a device that is not connected and ready', () => {
    expect(() => pickE2eDevice([emulator], 'emulator-5560')).toThrow(/emulator-5560/);
    expect(() => pickE2eDevice([{ serial: 'X', state: 'unauthorized' }], 'X')).toThrow(/X/);
  });
});

describe('buildMaestroArgs', () => {
  it('targets the chosen device, writes output under artifacts/maestro and runs the whole .maestro folder', () => {
    expect(buildMaestroArgs('emulator-5554', [])).toEqual([
      '--device',
      'emulator-5554',
      'test',
      '--test-output-dir',
      MAESTRO_OUTPUT_DIR,
      '.maestro',
    ]);
    expect(MAESTRO_OUTPUT_DIR).toBe('artifacts/maestro');
  });

  it('passes extra arguments through before the folder', () => {
    expect(buildMaestroArgs('emulator-5554', ['--include-tags', 'smoke'])).toEqual([
      '--device',
      'emulator-5554',
      'test',
      '--test-output-dir',
      MAESTRO_OUTPUT_DIR,
      '--include-tags',
      'smoke',
      '.maestro',
    ]);
  });
});

describe('copyScreenshots', () => {
  let tmp: string;

  const write = (relative: string, contents = 'png') => {
    const file = path.join(tmp, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, contents);
  };

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grow365-e2e-'));
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("copies only this run's takeScreenshot files, keeping their flow-relative paths", () => {
    // Maestro 2.12 layout: <output dir>/<run timestamp>/<flow>/takeScreenshot/<path>
    write('maestro/2026-11-21_100000/Launch/takeScreenshot/screens/launch.png', 'old');
    write('maestro/2026-11-21_115802/Launch/takeScreenshot/screens/launch.png', 'new');
    write('maestro/2026-11-21_115802/Launch/logs/maestro.log', 'log');
    write('maestro/2026-11-21_115802/Home/takeScreenshot/screens/home-dark.png', 'dark');

    const copied = copyScreenshots(
      [path.join(tmp, 'maestro/2026-11-21_115802')],
      path.join(tmp, 'out'),
    );

    expect(copied.map((p) => path.relative(tmp, p).split(path.sep).join('/')).sort()).toEqual([
      'out/screens/home-dark.png',
      'out/screens/launch.png',
    ]);
    expect(fs.readFileSync(path.join(tmp, 'out/screens/launch.png'), 'utf8')).toBe('new');
    expect(fs.existsSync(path.join(tmp, 'out/logs'))).toBe(false);
  });

  it('returns an empty list when a run took no screenshots', () => {
    write('maestro/2026-11-21_115802/Launch/logs/maestro.log', 'log');
    expect(copyScreenshots([path.join(tmp, 'maestro/2026-11-21_115802')], tmp)).toEqual([]);
  });
});
