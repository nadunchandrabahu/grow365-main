import { fireEvent, render, screen } from '@testing-library/react-native';

import { ThemePicker } from '@/features/settings/components/ThemePicker';
import { ThemeProvider } from '@/theme/ThemeProvider';

async function renderPicker() {
  await render(
    <ThemeProvider initialPreference="system">
      <ThemePicker />
    </ThemeProvider>,
  );
}

describe('ThemePicker', () => {
  it('offers System, Light, Cream and Dark as a radio group', async () => {
    await renderPicker();
    // The group isn't `accessible` (that would merge its options for screen
    // readers), so RNTL's getByRole skips it; check its role by label instead.
    expect(screen.getByLabelText('Theme').props.accessibilityRole).toBe('radiogroup');
    const options = screen.getAllByRole('radio');
    expect(options.map((o) => o.props.accessibilityLabel)).toEqual([
      'System theme',
      'Light theme',
      'Cream theme',
      'Dark theme',
    ]);
  });

  it('marks the current preference as selected', async () => {
    await renderPicker();
    expect(screen.getByRole('radio', { name: 'System theme' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Cream theme' })).not.toBeChecked();
  });

  it('changes the preference when an option is pressed', async () => {
    await renderPicker();
    await fireEvent.press(screen.getByRole('radio', { name: 'Cream theme' }));
    expect(screen.getByRole('radio', { name: 'Cream theme' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'System theme' })).not.toBeChecked();
  });

  it('gives every option a test ID for Maestro', async () => {
    await renderPicker();
    for (const id of ['system', 'light', 'cream', 'dark']) {
      expect(screen.getByTestId(`theme-option-${id}`)).toBeOnTheScreen();
    }
  });
});
