import { fireEvent, screen, within } from 'expo-router/testing-library';

/**
 * Finds the app's confirmation dialog (src/components/ConfirmDialog.tsx) and checks its title and,
 * when given, its message. Returns queries scoped to the dialog.
 */
export async function expectDialog(title: string, message?: string | RegExp) {
  const dialog = within(await screen.findByTestId('confirm-dialog'));
  expect(dialog.getByRole('header', { name: title })).toBeOnTheScreen();
  if (message !== undefined) expect(dialog.getByText(message)).toBeOnTheScreen();
  return dialog;
}

/** Presses the dialog's button with this label (its action or Cancel), as a person would. */
export async function answerDialog(label: string) {
  const dialog = within(await screen.findByTestId('confirm-dialog'));
  await fireEvent.press(dialog.getByRole('button', { name: label }));
}

/** True while no confirmation dialog is showing. */
export function noDialog() {
  return screen.queryByTestId('confirm-dialog') === null;
}
