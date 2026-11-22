/**
 * Friendly messages for errors the app can hit, in one place (SPEC §6).
 * Server text never reaches the screen: it can contain emails or internal details.
 * Task 1.3 extends this with the sign-up, verification and password-reset codes.
 */

export const GENERIC_ERROR = 'Something went wrong. Please try again.';
export const OFFLINE_ERROR = 'Can’t reach the server. Check your connection and try again.';

const AUTH_CODES: Record<string, string> = {
  invalid_credentials: 'That email and password don’t match an account.',
  email_not_confirmed: 'Confirm your email address first, then sign in.',
  over_request_rate_limit: 'Too many attempts. Wait a few minutes and try again.',
  user_banned: 'This account can’t sign in. Contact support for help.',
};

function field(error: object, name: string): unknown {
  return (error as Record<string, unknown>)[name];
}

/** True for "couldn't reach the server" failures (no response at all). */
export function isNetworkError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  if (field(error, 'name') === 'AuthRetryableFetchError') return true;
  return error instanceof TypeError && /network|fetch/i.test(error.message);
}

/** Maps a Supabase Auth error (AuthError's `code`) to text for the person. */
export function authErrorMessage(error: unknown): string {
  if (isNetworkError(error)) return OFFLINE_ERROR;
  if (typeof error !== 'object' || error === null) return GENERIC_ERROR;
  const code = field(error, 'code');
  return (typeof code === 'string' && AUTH_CODES[code]) || GENERIC_ERROR;
}
