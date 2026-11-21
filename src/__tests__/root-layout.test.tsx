import { renderRouter, screen } from 'expo-router/testing-library';

import RootLayout from '@/app/_layout';
import HomeScreen from '@/app/index';

describe('root layout', () => {
  it('renders the home route inside the root layout', async () => {
    await renderRouter(
      {
        _layout: RootLayout,
        index: HomeScreen,
      },
      { initialUrl: '/' },
    );

    expect(screen).toHavePathname('/');
    expect(await screen.findByRole('header', { name: 'Grow365' })).toBeOnTheScreen();
  });

  it('shows the primary tagline and the theme options on the placeholder home', async () => {
    await renderRouter({ _layout: RootLayout, index: HomeScreen }, { initialUrl: '/' });

    expect(await screen.findByText('Following Jesus Every Day')).toBeOnTheScreen();
    expect(screen.getByLabelText('Theme').props.accessibilityRole).toBe('radiogroup');
    expect(screen.getAllByRole('radio')).toHaveLength(4);
  });
});
