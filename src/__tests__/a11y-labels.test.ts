import fs from 'node:fs';
import path from 'node:path';

import { findA11yProblems } from '@/test/a11yScan';

// Task 6.3: every raw control in the app has a testID and a screen-reader label.

describe('findA11yProblems', () => {
  it('passes a labelled control', () => {
    expect(
      findA11yProblems('<Pressable testID="x" accessibilityLabel="Open" onPress={go} />'),
    ).toEqual([]);
  });

  it('flags a control without a label or a testID', () => {
    expect(
      findA11yProblems('const a = 1;\n<Pressable onPress={go}><Text>Hi</Text></Pressable>'),
    ).toEqual([{ line: 2, element: 'Pressable', missing: ['testID', 'label'] }]);
    expect(findA11yProblems('<TextInput testID="name" />')).toEqual([
      { line: 1, element: 'TextInput', missing: ['label'] },
    ]);
  });

  it('accepts aria-label and a label from an expression', () => {
    expect(findA11yProblems('<Switch testID="s" aria-label={label} />')).toEqual([]);
    expect(findA11yProblems('<TextInput testID="t" accessibilityLabel={`Name`} />')).toEqual([]);
  });

  it('allows an element hidden from screen readers on purpose', () => {
    expect(findA11yProblems('<Pressable testID="scrim" accessible={false} />')).toEqual([]);
    expect(
      findA11yProblems(
        '<View importantForAccessibility="no-hide-descendants"><Switch testID="s" /></View>',
      ),
    ).toEqual([]);
  });

  it('still wants a testID on a hidden element', () => {
    expect(findA11yProblems('<Pressable accessible={false} />')).toEqual([
      { line: 1, element: 'Pressable', missing: ['testID'] },
    ]);
  });

  it('ignores the app’s own Button (its props require both)', () => {
    expect(findA11yProblems('<Button label="Save" onPress={save} />')).toEqual([]);
  });
});

function appSources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : appSources(full);
    return entry.name.endsWith('.tsx') ? [full] : [];
  });
}

describe('the app', () => {
  it('labels every control and gives it a testID', () => {
    const root = path.join(__dirname, '..');
    const problems = appSources(root).flatMap((file) =>
      findA11yProblems(fs.readFileSync(file, 'utf8'), file).map(
        (p) =>
          `${path.relative(root, file)}:${p.line} <${p.element}> missing ${p.missing.join(', ')}`,
      ),
    );
    expect(problems).toEqual([]);
  });
});
