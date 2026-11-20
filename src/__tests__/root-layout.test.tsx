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
});
