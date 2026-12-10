import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { useConfirm, type ConfirmRequest } from '@/components/ConfirmDialog';
import { SheetFrame, SheetHeader } from '@/components/Sheet';
import { ThemeProvider } from '@/theme';

function Harness({ request }: { request: ConfirmRequest }) {
  const { confirm, dialog } = useConfirm();
  return (
    <View testID="page" style={{ gap: 16 }}>
      <Text>Page</Text>
      <Button testID="open" label="Delete post" onPress={() => confirm(request)} />
      {dialog}
    </View>
  );
}

async function setup(overrides: Partial<ConfirmRequest> = {}) {
  const onConfirm = jest.fn();
  const onCancel = jest.fn();
  const request: ConfirmRequest = {
    title: 'Delete your post?',
    message: 'It will be removed for everyone.',
    confirmLabel: 'Delete',
    destructive: true,
    onConfirm,
    onCancel,
    ...overrides,
  };
  await render(
    <ThemeProvider initialPreference="light">
      <Harness request={request} />
    </ThemeProvider>,
  );
  return { onConfirm, onCancel };
}

const open = () => fireEvent.press(screen.getByRole('button', { name: 'Delete post' }));
const dialog = () => within(screen.getByTestId('confirm-dialog'));

describe('the confirmation dialog', () => {
  it('stays closed until asked', async () => {
    await setup();
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('shows the question, the explanation and both buttons, the action first', async () => {
    await setup();
    await open();
    expect(dialog().getByRole('header', { name: 'Delete your post?' })).toBeOnTheScreen();
    expect(dialog().getByText('It will be removed for everyone.')).toBeOnTheScreen();
    expect(
      dialog()
        .getAllByRole('button')
        .map((b) => b.props.accessibilityLabel),
    ).toEqual(['Delete', 'Cancel']);
  });

  it('runs the action and closes when confirmed', async () => {
    const { onConfirm, onCancel } = await setup();
    await open();
    await fireEvent.press(dialog().getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('does nothing but close when cancelled', async () => {
    const { onConfirm, onCancel } = await setup();
    await open();
    await fireEvent.press(dialog().getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('cancels on a tap outside the card', async () => {
    const { onConfirm, onCancel } = await setup();
    await open();
    // The scrim is hidden from screen readers (the card is the modal view), so it's found as
    // hidden; people who can see it can tap it.
    await fireEvent.press(
      screen.getByTestId('confirm-dialog-scrim', { includeHiddenElements: true }),
    );
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('cancels on Android’s Back', async () => {
    const { onConfirm, onCancel } = await setup();
    await open();
    // Back reaches the Modal as onRequestClose.
    let modal = screen.getByTestId('confirm-dialog').parent;
    while (modal && typeof modal.props.onRequestClose !== 'function') modal = modal.parent;
    await fireEvent(modal!, 'requestClose');
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('uses a custom cancel label, and shows one button for a notice', async () => {
    await setup({ confirmLabel: 'Remove', cancelLabel: 'Keep' });
    await open();
    expect(dialog().getByRole('button', { name: 'Keep' })).toBeOnTheScreen();
    await fireEvent.press(dialog().getByRole('button', { name: 'Keep' }));

    await screen.unmount();
    await setup({ title: 'Bookmark not changed', confirmLabel: 'OK', cancelLabel: null });
    await open();
    expect(
      dialog()
        .getAllByRole('button')
        .map((b) => b.props.accessibilityLabel),
    ).toEqual(['OK']);
  });

  it('stays out of the layout: an open dialog adds no gap where it is rendered', async () => {
    await setup();
    await open();
    const anchor = screen.getByTestId('confirm-dialog').parent;
    // The anchor that holds the Modal is absolutely positioned, so flex gaps ignore it.
    let node = anchor;
    while (node && node.props.style?.position !== 'absolute') node = node.parent;
    expect(node?.props.style).toEqual(expect.objectContaining({ position: 'absolute' }));
  });
});

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

describe('the sheet frame', () => {
  it('shows a spinner while loading, then its content in the same frame', async () => {
    const view = await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ThemeProvider initialPreference="light">
          <SheetFrame testID="sheet" loading loadingLabel="Loading the post" />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    const frame = screen.getByTestId('sheet');
    expect(screen.getByLabelText('Loading the post')).toBeOnTheScreen();
    await view.rerender(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ThemeProvider initialPreference="light">
          <SheetFrame testID="sheet">
            <SheetHeader title="Bob’s post" description="A post" />
          </SheetFrame>
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    expect(screen.queryByLabelText('Loading the post')).toBeNull();
    expect(screen.getByRole('header', { name: 'Bob’s post' })).toBeOnTheScreen();
    // The same view: anything holding on to the frame (a test, a screen reader) still finds it.
    expect(screen.getByTestId('sheet')).toBe(frame);
  });
});
