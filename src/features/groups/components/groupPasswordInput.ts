import type { TextInputProps } from 'react-native';

/**
 * Props for every group password field (create, join, change). A group password is a join code
 * the owner shares with the people they invite, not anyone's account password, so these fields
 * are plain text with no suggestions, and the phone's password manager stays out.
 *
 * Why not a masked field: on the Pixel (Android 16, 2026-12-01) Google Password Manager opened over
 * a masked group password and offered the account's saved sign-in passwords, even with
 * `autoComplete="off"` and `importantForAutofill="no"`; Android's autofill fills password-type
 * inputs regardless. A plain field isn't a password input, so nothing is offered, and nobody
 * pastes their own sign-in password into a code they're about to hand out.
 */
export const GROUP_PASSWORD_INPUT = {
  autoComplete: 'off',
  importantForAutofill: 'no',
  textContentType: 'none',
  autoCapitalize: 'none',
  autoCorrect: false,
  spellCheck: false,
} as const satisfies Pick<
  TextInputProps,
  | 'autoComplete'
  | 'importantForAutofill'
  | 'textContentType'
  | 'autoCapitalize'
  | 'autoCorrect'
  | 'spellCheck'
>;
