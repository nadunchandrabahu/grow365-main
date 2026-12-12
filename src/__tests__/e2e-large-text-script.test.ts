/**
 * @jest-environment node
 */
// Task 6.3: the large-text run's helpers (the adb and Maestro run itself is proven on the emulator).
import {
  LARGEST_FONT_SCALE,
  e2eArgs,
  fontScaleArgs,
  previousFontScale,
} from '../../scripts/e2e-large-text';

describe('e2e:large-text', () => {
  it('uses Android’s largest font size', () => {
    expect(LARGEST_FONT_SCALE).toBe('2.0');
  });

  it('remembers the emulator’s own size, or that it was never set', () => {
    expect(previousFontScale('1.15\r\n')).toBe('1.15');
    expect(previousFontScale('1\n')).toBe('1');
    expect(previousFontScale('null\n')).toBeNull();
    expect(previousFontScale('')).toBeNull();
  });

  it('sets the size and puts it back, on the chosen device only', () => {
    expect(fontScaleArgs('emulator-5554', '2.0')).toEqual([
      '-s',
      'emulator-5554',
      'shell',
      'settings',
      'put',
      'system',
      'font_scale',
      '2.0',
    ]);
    expect(fontScaleArgs('emulator-5554', null)).toEqual([
      '-s',
      'emulator-5554',
      'shell',
      'settings',
      'delete',
      'system',
      'font_scale',
    ]);
  });

  it('runs only the largetext flow, telling it the size, and passes extra arguments on', () => {
    expect(e2eArgs(['-e', 'METRO_URL=http://10.0.2.2:8082'])).toEqual([
      'scripts/e2e.js',
      '--include-tags',
      'largetext',
      '-e',
      'FONT_SCALE=2.0',
      '-e',
      'METRO_URL=http://10.0.2.2:8082',
    ]);
  });
});
