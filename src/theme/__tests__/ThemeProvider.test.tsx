import { fireEvent, render, screen } from '@testing-library/react-native';
import { Appearance, Pressable, Text } from 'react-native';

import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { resolveThemeName, themes } from '@/theme/themes';

function Probe() {
  const theme = useTheme();
  return (
    <Text testID="probe">
      {theme.preference}|{theme.name}|{theme.colors.background}|{theme.statusBarStyle}
    </Text>
  );
}

describe('ThemeProvider', () => {
  it('follows the phone setting by default', async () => {
    await render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    const expected = resolveThemeName('system', Appearance.getColorScheme());
    expect(screen.getByTestId('probe')).toHaveTextContent(
      `system|${expected}|${themes[expected].colors.background}|${themes[expected].statusBarStyle}`,
    );
  });

  it('switches theme when the preference changes', async () => {
    function Switcher() {
      const { setPreference } = useTheme();
      return (
        <>
          <Pressable testID="to-dark" onPress={() => setPreference('dark')} />
          <Pressable testID="to-cream" onPress={() => setPreference('cream')} />
        </>
      );
    }
    await render(
      <ThemeProvider initialPreference="light">
        <Switcher />
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent(
      `light|light|${themes.light.colors.background}|dark`,
    );

    await fireEvent.press(screen.getByTestId('to-dark'));
    expect(screen.getByTestId('probe')).toHaveTextContent(
      `dark|dark|${themes.dark.colors.background}|light`,
    );

    await fireEvent.press(screen.getByTestId('to-cream'));
    expect(screen.getByTestId('probe')).toHaveTextContent(
      `cream|cream|${themes.cream.colors.background}|dark`,
    );
  });

  it('throws a clear error when used outside the provider', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(render(<Probe />)).rejects.toThrow(/useTheme must be used inside ThemeProvider/);
  });
});
