import { fireEvent, render, screen } from '@testing-library/react-native';

import { Button, buttonSurface } from '@/components/form/Button';
import { ThemeProvider, themes, withAlpha } from '@/theme';

const light = themes.light.colors;
const dark = themes.dark.colors;

describe('buttonSurface', () => {
  it('gives a filled button a sheen, a top-edge highlight and a tinted shadow on light pages', () => {
    const look = buttonSurface('primary', light, 'light', false);
    expect(look.fill).toBe(light.primary);
    expect(look.ink).toBe(light.onPrimary);
    expect(look.sheen).toMatch(/^linear-gradient\(180deg/);
    expect(look.shadow).toContain('inset 0px 1px 0px');
    expect(look.shadow).toContain(withAlpha(light.primary, 0.55));
  });

  it('uses no coloured glow on dark pages, only a dark drop', () => {
    const look = buttonSurface('primary', dark, 'dark', false);
    expect(look.ink).toBe(dark.onPrimary);
    expect(look.shadow).not.toContain(withAlpha(dark.primary, 0.55));
    expect(look.shadow).toContain(withAlpha(dark.scrim, 0.9));
  });

  it('tints the danger button’s shadow red, not blue', () => {
    const look = buttonSurface('danger', light, 'light', false);
    expect(look.fill).toBe(light.danger);
    expect(look.ink).toBe(light.onDanger);
    expect(look.shadow).toContain(withAlpha(light.danger, 0.55));
  });

  it('drops the shadow from a disabled button but keeps its edge', () => {
    const look = buttonSurface('primary', light, 'light', true);
    expect(look.shadow).toBe(`inset 0px 1px 0px ${withAlpha(light.onScrim, 0.22)}`);
  });

  it('keeps secondary and link buttons flat, with a fine edge on the secondary one', () => {
    for (const variant of ['secondary', 'link'] as const) {
      const look = buttonSurface(variant, light, 'light', false);
      expect(look.ink).toBe(light.link);
      expect(look.sheen).toBeUndefined();
    }
    expect(buttonSurface('secondary', light, 'light', false).shadow).toContain(
      `inset 0px 0px 0px 1px ${withAlpha(light.primary, 0.12)}`,
    );
    const link = buttonSurface('link', light, 'light', false);
    expect(link.fill).toBe('transparent');
    expect(link.shadow).toBeUndefined();
  });
});

describe('Button', () => {
  it('is a button with its label that calls onPress', async () => {
    const onPress = jest.fn();
    await render(
      <ThemeProvider initialPreference="light">
        <Button testID="save" label="Save" onPress={onPress} />
      </ThemeProvider>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('shows a spinner and ignores presses while busy', async () => {
    const onPress = jest.fn();
    await render(
      <ThemeProvider initialPreference="dark">
        <Button testID="save" label="Save" onPress={onPress} busy />
      </ThemeProvider>,
    );
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toBeBusy();
    expect(button).toBeDisabled();
    expect(screen.queryByText('Save')).toBeNull();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });
});
