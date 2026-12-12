import { render, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { ICONS, InfoRow } from '@/components/InfoList';
import { ThemeProvider } from '@/theme';

// Task 6.3: at Android's largest text size, a row's value ("Reminder on at 7:00 AM") took up to
// 45% of the row and squeezed its label to "Notifica / tions". At large text sizes the value now
// goes under the label, as iOS Settings does.

const INITIAL_WINDOW = Dimensions.get('window');

function withFontScale(fontScale: number) {
  const window = { width: 400, height: 800, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
}

afterEach(() => {
  Dimensions.set({ window: INITIAL_WINDOW, screen: INITIAL_WINDOW });
});

async function renderRow() {
  await render(
    <ThemeProvider initialPreference="light">
      <InfoRow
        testID="row"
        icon={ICONS.lock}
        label="Notifications"
        value="Reminder on at 7:00 AM"
        onPress={() => {}}
      />
    </ThemeProvider>,
  );
  return {
    text: StyleSheet.flatten(screen.getByTestId('row-text').props.style),
    value: screen.getByText('Reminder on at 7:00 AM'),
  };
}

describe('InfoRow', () => {
  it('puts the value beside the label at normal text sizes', async () => {
    withFontScale(1);
    const { text, value } = await renderRow();
    expect(text.flexDirection).toBe('row');
    expect(StyleSheet.flatten(value.props.style)).toMatchObject({ textAlign: 'right' });
    expect(value.props.numberOfLines).toBe(1);
  });

  it('puts the value under the label at large text sizes, so the label keeps its width', async () => {
    withFontScale(2);
    const { text, value } = await renderRow();
    expect(text.flexDirection).toBe('column');
    const style = StyleSheet.flatten(value.props.style);
    expect(style.textAlign).toBe('left');
    expect(style.maxWidth).toBeUndefined();
    expect(value.props.numberOfLines).toBe(2);
  });

  it('still reads as one button with its label and value', async () => {
    withFontScale(2);
    await renderRow();
    expect(screen.getByRole('button')).toHaveAccessibleName(
      'Notifications, Reminder on at 7:00 AM',
    );
  });
});
