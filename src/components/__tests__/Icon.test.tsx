import fs from 'node:fs';
import path from 'node:path';

import { render } from '@testing-library/react-native';
import { SymbolView } from 'expo-symbols';
import { Dimensions, Platform, StyleSheet } from 'react-native';

import { Icon } from '@/components/Icon';

// Task 6.3: on Android, expo-symbols draws an icon as a font glyph in a box of `size`, and the
// glyph grows with the phone's text size, so at large sizes it was cut off (the password eye,
// the reminder card's mark). Icon keeps the glyph at `size` whatever the text size.

jest.mock('expo-symbols', () => ({ SymbolView: jest.fn(() => null) }));

const NAME = { ios: 'eye', android: 'visibility' } as const;

function lastProps() {
  const calls = jest.mocked(SymbolView).mock.calls;
  return calls[calls.length - 1][0];
}

const INITIAL_WINDOW = Dimensions.get('window');

function withWindow(platform: 'ios' | 'android', fontScale: number) {
  jest.replaceProperty(Platform, 'OS', platform);
  const window = { width: 400, height: 800, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
}

afterEach(() => {
  Dimensions.set({ window: INITIAL_WINDOW, screen: INITIAL_WINDOW });
  jest.restoreAllMocks();
  jest.mocked(SymbolView).mockClear();
});

describe('Icon', () => {
  it('on Android, shrinks the glyph by the text size so it fills its box exactly', async () => {
    withWindow('android', 2);
    await render(<Icon testID="eye" name={NAME} size={20} tintColor="red" />);
    const props = lastProps();
    expect(props.size).toBe(10);
    expect(StyleSheet.flatten(props.style)).toMatchObject({ width: 20, height: 20 });
    expect(props.tintColor).toBe('red');
    expect(props.testID).toBe('eye');
  });

  it('keeps the box size the caller asked for, and the caller’s other styles', async () => {
    withWindow('android', 1.3);
    await render(<Icon name={NAME} size={24} style={{ marginTop: 4 }} />);
    expect(lastProps().size).toBeCloseTo(24 / 1.3);
    expect(StyleSheet.flatten(lastProps().style)).toEqual({ width: 24, height: 24, marginTop: 4 });
  });

  it('defaults to expo-symbols’ size of 24', async () => {
    withWindow('android', 2);
    await render(<Icon name={NAME} />);
    expect(lastProps().size).toBe(12);
  });

  it('leaves iOS alone: its symbols are images, not text', async () => {
    withWindow('ios', 2);
    await render(<Icon name={NAME} size={20} />);
    expect(lastProps().size).toBe(20);
    expect(lastProps().style).toBeUndefined();
  });

  it('is what the app uses: nothing else imports SymbolView from expo-symbols', async () => {
    const root = path.join(__dirname, '..', '..');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== '__tests__') walk(full);
        } else if (
          /\.tsx?$/.test(entry.name) &&
          full !== path.join(root, 'components', 'Icon.tsx')
        ) {
          if (
            /import\s*\{[^}]*\bSymbolView\b[^}]*\}\s*from\s*'expo-symbols'/.test(
              fs.readFileSync(full, 'utf8'),
            )
          ) {
            offenders.push(path.relative(root, full));
          }
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
