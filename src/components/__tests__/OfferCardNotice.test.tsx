import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { Button } from '@/components/form/Button';
import { Notice } from '@/components/Notice';
import { OfferCard } from '@/components/OfferCard';
import { ThemeProvider } from '@/theme';

describe('OfferCard (UI refresh 2026-12-10)', () => {
  it('shows the question as a header, the explanation and the choices', async () => {
    const accept = jest.fn();
    await render(
      <ThemeProvider>
        <OfferCard
          testID="offer"
          icon={{ ios: 'bell', android: 'notifications' }}
          title="Read every day?"
          body="Get a reminder at 7:00 AM each day."
        >
          <Button testID="offer-accept" label="Turn on reminder" onPress={accept} />
          <Button testID="offer-dismiss" label="Not now" variant="secondary" onPress={jest.fn()} />
        </OfferCard>
      </ThemeProvider>,
    );

    const card = within(screen.getByTestId('offer'));
    expect(card.getByRole('header', { name: 'Read every day?' })).toBeVisible();
    expect(card.getByText('Get a reminder at 7:00 AM each day.')).toBeVisible();
    expect(card.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
      'Turn on reminder',
      'Not now',
    ]);
    await fireEvent.press(card.getByRole('button', { name: 'Turn on reminder' }));
    expect(accept).toHaveBeenCalledTimes(1);
  });
});

describe('Notice (UI refresh 2026-12-10)', () => {
  it('is one announced alert whose name is its text, icon and all', async () => {
    await render(
      <ThemeProvider>
        <Notice text="You’re offline. Showing what loaded earlier." />
      </ThemeProvider>,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveProp('accessibilityLiveRegion', 'polite');
    expect(within(alert).getByText('You’re offline. Showing what loaded earlier.')).toBeVisible();
  });
});
