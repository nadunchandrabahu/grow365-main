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
  clearTestMediaArgs,
  copyScreenshots,
  localSupabaseEnvArgs,
  maskArgs,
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

  it('puts Maestro env values after `test`, before extra arguments', () => {
    expect(
      buildMaestroArgs('emulator-5554', ['--include-tags', 'auth'], ['-e', 'LOCAL_SUPABASE_KEY=k']),
    ).toEqual([
      '--device',
      'emulator-5554',
      'test',
      '--test-output-dir',
      MAESTRO_OUTPUT_DIR,
      '-e',
      'LOCAL_SUPABASE_KEY=k',
      '--include-tags',
      'auth',
      '.maestro',
    ]);
  });
});

describe('localSupabaseEnvArgs', () => {
  // Task 1.4: a flow script opens a second session against the local stack, so it needs the
  // local publishable key. It's read from the gitignored .env at run time, never committed.
  const KEY = 'sb_publishable_localkey123';

  /** .env text from lines, with Windows line endings like the real file can have. */
  const envFile = (...entries: string[]) => entries.join('\r\n') + '\r\n';

  it('passes the publishable key when .env points at the local stack', () => {
    const dotenv = envFile(
      '# Local Supabase stack',
      'EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:54321',
      `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${KEY}`,
      'EXPO_PUBLIC_APP_ENV=local',
    );
    expect(localSupabaseEnvArgs(dotenv)).toEqual(['-e', `LOCAL_SUPABASE_KEY=${KEY}`]);
  });

  it('accepts quoted values, Unix line endings and 127.0.0.1', () => {
    const dotenv = [
      'EXPO_PUBLIC_SUPABASE_URL="http://127.0.0.1:54321"',
      `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY='${KEY}'`,
    ].join('\n');
    expect(localSupabaseEnvArgs(dotenv)).toEqual(['-e', `LOCAL_SUPABASE_KEY=${KEY}`]);
  });

  it('passes nothing when .env points at a cloud project', () => {
    const dotenv = envFile(
      'EXPO_PUBLIC_SUPABASE_URL=https://abc.supabase.co',
      `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${KEY}`,
    );
    expect(localSupabaseEnvArgs(dotenv)).toEqual([]);
  });

  it('never passes anything that isn’t a publishable key', () => {
    const dotenv = envFile(
      'EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:54321',
      'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_secret_oops',
    );
    expect(localSupabaseEnvArgs(dotenv)).toEqual([]);
  });

  it('passes nothing when there is no .env content or no key', () => {
    expect(localSupabaseEnvArgs('')).toEqual([]);
    expect(localSupabaseEnvArgs(envFile('EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:54321'))).toEqual(
      [],
    );
  });
});

describe('maskArgs', () => {
  it('hides values passed with -e so they never reach the console log', () => {
    expect(maskArgs(['test', '-e', 'LOCAL_SUPABASE_KEY=secretish', '.maestro'])).toEqual([
      'test',
      '-e',
      'LOCAL_SUPABASE_KEY=***',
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

// 2026-12-04: addMedia's copies piled up on the emulator until Android refused another one.
describe('clearTestMediaArgs', () => {
  it('deletes the copies of the test pictures from the emulator, by name', () => {
    expect(clearTestMediaArgs('emulator-5554', ['avatar-test-photo.png'])).toEqual([
      '-s',
      'emulator-5554',
      'shell',
      `content delete --uri content://media/external/images/media --where "_display_name LIKE 'avatar-test-photo%'"`,
    ]);
  });

  it('skips names that aren’t plain file names, and does nothing without pictures', () => {
    expect(clearTestMediaArgs('emulator-5554', ["x' OR '1'='1.png"])).toBeNull();
    expect(clearTestMediaArgs('emulator-5554', [])).toBeNull();
  });
});
