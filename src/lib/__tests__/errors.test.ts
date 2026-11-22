import { authErrorMessage } from '@/lib/errors';

function authError(name: string, extra: Record<string, unknown> = {}) {
  return Object.assign(new Error('raw server text with alice@test.local'), { name, ...extra });
}

describe('authErrorMessage', () => {
  it.each([
    [
      authError('AuthApiError', { code: 'invalid_credentials', status: 400 }),
      'That email and password don’t match an account.',
    ],
    [
      authError('AuthApiError', { code: 'email_not_confirmed', status: 400 }),
      'Confirm your email address first, then sign in.',
    ],
    [
      authError('AuthApiError', { code: 'over_request_rate_limit', status: 429 }),
      'Too many attempts. Wait a few minutes and try again.',
    ],
    [
      authError('AuthApiError', { code: 'user_banned', status: 400 }),
      'This account can’t sign in. Contact support for help.',
    ],
    [
      authError('AuthRetryableFetchError', { status: 0 }),
      'Can’t reach the server. Check your connection and try again.',
    ],
    [
      new TypeError('Network request failed'),
      'Can’t reach the server. Check your connection and try again.',
    ],
    [
      authError('AuthApiError', { code: 'something_new', status: 500 }),
      'Something went wrong. Please try again.',
    ],
    ['a string', 'Something went wrong. Please try again.'],
    [null, 'Something went wrong. Please try again.'],
  ])('maps %o to friendly text', (error, expected) => {
    expect(authErrorMessage(error)).toBe(expected);
  });

  it('never passes server text (which can include the email) through', () => {
    const message = authErrorMessage(authError('AuthApiError', { code: 'unknown', status: 400 }));
    expect(message).not.toContain('alice@test.local');
    expect(message).not.toContain('raw server text');
  });
});
