import { fireEvent, render, screen } from '@testing-library/react-native';
import { ScrollView, Text } from 'react-native';

import { brandHeroBackground, HeroHeader, useHeroScroll } from '@/components/BrandHero';
import { EMPTY_ICONS, EmptyMark } from '@/components/EmptyMark';
import { ThemeProvider, themes, useTheme } from '@/theme';

// The navigation object is the boundary: HeroHeader's job is what it asks the header to do.
const mockSetOptions = jest.fn();
// One navigation object for the screen's whole life, as expo-router gives.
const mockNavigation = { setOptions: mockSetOptions };
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useNavigation: () => mockNavigation,
  useIsFocused: () => true,
}));

beforeEach(() => mockSetOptions.mockClear());

describe('brandHeroBackground', () => {
  it('runs from the theme’s brand panel into its night tone, at the given angle', () => {
    const { colors } = themes.olive;
    const css = brandHeroBackground(colors, 140);
    expect(css).toContain(`linear-gradient(140deg, ${colors.brandPanel} 0%`);
    expect(css).toContain(`${colors.scrim} 100%)`);
    // The warm glow is the theme's accent, faded.
    expect(css).toContain(`radial-gradient(circle at 92% 0%, ${colors.accent}33 0%`);
  });

  it('defaults to Welcome’s angle', () => {
    expect(brandHeroBackground(themes.light.colors)).toContain('linear-gradient(165deg,');
  });
});

describe('HeroHeader', () => {
  it('lays a transparent header with a light Back button over the hero', async () => {
    await render(
      <ThemeProvider initialPreference="light">
        <HeroHeader />
      </ThemeProvider>,
    );
    expect(mockSetOptions).toHaveBeenCalledWith({
      headerTransparent: true,
      headerTintColor: themes.light.colors.onScrim,
      headerStyle: { backgroundColor: 'transparent' },
    });
  });

  it('puts the plain header back when the hero goes (e.g. once someone joins the group)', async () => {
    const view = await render(
      <ThemeProvider initialPreference="dark">
        <HeroHeader />
      </ThemeProvider>,
    );
    mockSetOptions.mockClear();
    await view.unmount();
    expect(mockSetOptions).toHaveBeenCalledWith({
      headerTransparent: false,
      headerTintColor: themes.dark.colors.link,
      headerStyle: { backgroundColor: themes.dark.colors.background },
    });
  });
});

describe('HeroHeader and theme changes', () => {
  function SwitchToDark() {
    const { setPreference } = useTheme();
    return <Text onPress={() => setPreference('dark')}>Dark</Text>;
  }

  it('keeps the hero header when the theme changes while the screen shows', async () => {
    await render(
      <ThemeProvider initialPreference="light">
        <HeroHeader />
        <SwitchToDark />
      </ThemeProvider>,
    );
    mockSetOptions.mockClear();
    await fireEvent.press(screen.getByText('Dark'));
    expect(mockSetOptions).not.toHaveBeenCalledWith(
      expect.objectContaining({ headerTransparent: false }),
    );
  });

  it('puts back the plain header of the theme in use when the screen goes', async () => {
    const view = await render(
      <ThemeProvider initialPreference="light">
        <HeroHeader />
        <SwitchToDark />
      </ThemeProvider>,
    );
    await fireEvent.press(screen.getByText('Dark'));
    mockSetOptions.mockClear();
    await view.unmount();
    expect(mockSetOptions).toHaveBeenCalledWith({
      headerTransparent: false,
      headerTintColor: themes.dark.colors.link,
      headerStyle: { backgroundColor: themes.dark.colors.background },
    });
  });
});

describe('a hero page that scrolls', () => {
  function Page() {
    const { solid, onScroll } = useHeroScroll();
    return (
      <>
        <HeroHeader solid={solid} />
        <ScrollView testID="page" onScroll={onScroll}>
          <Text>{solid ? 'solid' : 'clear'}</Text>
        </ScrollView>
      </>
    );
  }
  const scrollTo = (y: number) =>
    fireEvent.scroll(screen.getByTestId('page'), { nativeEvent: { contentOffset: { x: 0, y } } });

  it('turns the header the hero’s colour once text scrolls under it, and clear again at the top', async () => {
    await render(
      <ThemeProvider initialPreference="light">
        <Page />
      </ThemeProvider>,
    );
    expect(screen.getByText('clear')).toBeOnTheScreen();

    await scrollTo(120);
    expect(screen.getByText('solid')).toBeOnTheScreen();
    expect(mockSetOptions).toHaveBeenLastCalledWith({
      headerTransparent: true,
      headerTintColor: themes.light.colors.onScrim,
      headerStyle: { backgroundColor: themes.light.colors.brandPanel },
    });

    mockSetOptions.mockClear();
    await scrollTo(200);
    // Still past the line: no new header options.
    expect(mockSetOptions).not.toHaveBeenCalled();

    await scrollTo(0);
    expect(screen.getByText('clear')).toBeOnTheScreen();
    expect(mockSetOptions).toHaveBeenLastCalledWith(
      expect.objectContaining({ headerStyle: { backgroundColor: 'transparent' } }),
    );
  });
});

describe('EmptyMark', () => {
  it('is decorative, so screen readers go straight to the empty screen’s title', async () => {
    await render(
      <ThemeProvider initialPreference="light">
        <EmptyMark icon={EMPTY_ICONS.journal} />
      </ThemeProvider>,
    );
    expect(screen.toJSON()).not.toBeNull();
    expect(screen.queryAllByRole('image')).toHaveLength(0);
  });
});
