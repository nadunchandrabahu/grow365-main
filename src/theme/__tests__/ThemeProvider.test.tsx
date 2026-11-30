import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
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

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('ThemeProvider', () => {
  it('follows the phone setting when nothing is stored on this phone', async () => {
    await render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    const expected = resolveThemeName('system', Appearance.getColorScheme());
    expect(await screen.findByTestId('probe')).toHaveTextContent(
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

  it('starts in the theme kept on this phone, rendering nothing until it is read (task 5.2)', async () => {
    await AsyncStorage.setItem('grow365-theme', 'cream');
    let resolveRead: (value: string | null) => void = () => {};
    jest
      .mocked(AsyncStorage.getItem)
      .mockImplementationOnce(() => new Promise((resolve) => (resolveRead = resolve)));

    await render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    // Still reading: nothing is drawn (the splash screen covers this), so no wrong-theme flash.
    expect(screen.queryByTestId('probe')).toBeNull();

    resolveRead('cream');
    expect(await screen.findByTestId('probe')).toHaveTextContent(
      `cream|cream|${themes.cream.colors.background}|dark`,
    );
  });

  it('ignores a stored value that is not a theme', async () => {
    await AsyncStorage.setItem('grow365-theme', 'neon');
    await render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(await screen.findByTestId('probe')).toHaveTextContent(/^system\|/);
  });

  it('remembers a change on this phone', async () => {
    function ToDark() {
      const { setPreference } = useTheme();
      return <Pressable testID="to-dark" onPress={() => setPreference('dark')} />;
    }
    await render(
      <ThemeProvider initialPreference="light">
        <ToDark />
      </ThemeProvider>,
    );
    await fireEvent.press(screen.getByTestId('to-dark'));
    const stored = () =>
      (AsyncStorage as unknown as { __INTERNAL_MOCK_STORAGE__: Record<string, string> })
        .__INTERNAL_MOCK_STORAGE__['grow365-theme'];
    await waitFor(() => expect(stored()).toBe('dark'));
  });
});
