import { render, screen } from '@testing-library/react-native';
import * as Reanimated from 'react-native-reanimated';
import { Platform, processColor } from 'react-native';

import { PracticeMark } from '@/features/practice/components/PracticeMark';

// 6.1h: "I did it"'s bolt is filled on both phones. Android's Material Symbols font only has the
// outlined bolt, so there it's drawn from a filled SVG (assets/images/icons/bolt-fill.svg) in the
// caller's colour; iOS keeps SF Symbols' bolt.fill.

describe('PracticeMark', () => {
  const realOS = Platform.OS;
  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: realOS, configurable: true });
  });

  it('draws the filled bolt on Android, in the colour asked for, at its size', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    await render(<PracticeMark testID="mark" size={14} color="#F7971C" />);
    const bolt = screen.getByTestId('practice-mark-filled', { includeHiddenElements: true });
    expect(bolt.props.tintColor).toBe(processColor('#F7971C'));
    expect(bolt.props.source).toBeTruthy();
    expect(bolt.props.style).toEqual(expect.objectContaining({ width: 14, height: 14 }));
  });

  it('uses SF Symbols’ bolt.fill on iOS', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    await render(<PracticeMark testID="mark" size={14} color="#F7971C" />);
    expect(
      screen.queryByTestId('practice-mark-filled', { includeHiddenElements: true }),
    ).toBeNull();
  });
});

// 6.1n (the human's request, 2026-12-15): while "I did it" is locked the mark is a padlock; when
// the 20 seconds unlock it, the padlock bursts into the bolt, once, with a few sparks: like a
// power-up, kept small. If it unlocks while its screen is out of sight (Home behind the reader),
// the padlock waits and bursts when the screen is back.
describe('PracticeMark locked and unlocking', () => {
  const lock = () => screen.queryByTestId('practice-mark-lock', { includeHiddenElements: true });
  const sparks = () =>
    screen.queryByTestId('practice-mark-sparks', { includeHiddenElements: true });
  const bolt = () => screen.queryByTestId('practice-mark-bolt', { includeHiddenElements: true });
  const mark = (props: { locked: boolean; lit: boolean; active?: boolean }) => (
    <PracticeMark size={14} color="#F7971C" {...props} />
  );

  afterEach(() => jest.restoreAllMocks());

  it('is a padlock while locked, with no bolt', async () => {
    await render(mark({ locked: true, lit: false }));
    expect(lock()).toBeTruthy();
    expect(bolt()).toBeNull();
    expect(sparks()).toBeNull();
  });

  it('bursts into the bolt, with sparks, when it unlocks', async () => {
    const view = await render(mark({ locked: true, lit: false }));
    await view.rerender(mark({ locked: false, lit: true }));
    expect(lock()).toBeNull();
    expect(bolt()).toBeTruthy();
    expect(sparks()).toBeTruthy();
  });

  it('waits while its screen is out of sight, then bursts when it’s back', async () => {
    const view = await render(mark({ locked: true, lit: false, active: true }));
    await view.rerender(mark({ locked: true, lit: false, active: false }));
    await view.rerender(mark({ locked: false, lit: true, active: false }));
    expect(lock()).toBeTruthy();
    expect(sparks()).toBeNull();
    await view.rerender(mark({ locked: false, lit: true, active: true }));
    expect(lock()).toBeNull();
    expect(bolt()).toBeTruthy();
    expect(sparks()).toBeTruthy();
  });

  it('shows the bolt at once, with no sparks, when it was never locked here', async () => {
    await render(mark({ locked: false, lit: true }));
    expect(bolt()).toBeTruthy();
    expect(sparks()).toBeNull();
  });

  it('keeps the greyed bolt, not a padlock, when today’s went to another study', async () => {
    await render(mark({ locked: false, lit: false }));
    expect(lock()).toBeNull();
    expect(bolt()).toBeTruthy();
  });

  it('with Reduce Motion, swaps padlock for bolt with no sparks', async () => {
    jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
    const view = await render(mark({ locked: true, lit: false }));
    await view.rerender(mark({ locked: false, lit: true }));
    expect(lock()).toBeNull();
    expect(bolt()).toBeTruthy();
    expect(sparks()).toBeNull();
  });
});
