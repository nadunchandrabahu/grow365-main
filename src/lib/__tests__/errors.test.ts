import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
} from '@supabase/supabase-js';

import {
  acceptTermsErrorMessage,
  authErrorMessage,
  changePasswordErrorMessage,
  deleteAccountErrorMessage,
  groupActionErrorMessage,
  isNetworkError,
  isOfflineError,
  postErrorMessage,
  practiceErrorMessage,
  socialSignInMessage,
  studyErrorMessage,
} from '@/lib/errors';

function authError(name: string, extra: Record<string, unknown> = {}) {
  return Object.assign(new Error('raw server text with alice@test.local'), { name, ...extra });
}

const OFFLINE = 'Can’t reach the server. Check your connection and try again.';
const GENERIC = 'Something went wrong. Please try again.';

describe('authErrorMessage', () => {
  // Shapes below were captured from the local Supabase stack through supabase-js (task 1.3).
  it.each([
    ['invalid_credentials', 'That email and password don’t match an account.'],
    ['email_not_confirmed', 'Confirm your email address first. Enter the code we emailed you.'],
    ['user_already_exists', 'An account with this email already exists. Sign in instead.'],
    ['email_exists', 'An account with this email already exists. Sign in instead.'],
    ['validation_failed', 'Enter a valid email address.'],
    ['email_address_invalid', 'Enter a valid email address.'],
    ['otp_expired', 'That code is wrong or has expired. Check it, or ask for a new one.'],
    [
      'over_email_send_rate_limit',
      'We just sent an email. Wait a minute, then ask for a new code.',
    ],
    ['over_request_rate_limit', 'Too many attempts. Wait a few minutes and try again.'],
    ['same_password', 'Choose a password you haven’t used for this account before.'],
    ['signup_disabled', 'New accounts can’t be created right now. Please try again later.'],
    ['user_banned', 'This account can’t sign in. Contact support for help.'],
    [
      'email_address_not_authorized',
      'We can’t send email to this address yet. Contact support for help.',
    ],
    ['session_not_found', 'Your session has ended. Start again.'],
    ['session_expired', 'Your session has ended. Start again.'],
    // Secure password change (task 6.2): only an old session hits these; the app signs in again first.
    [
      'reauthentication_needed',
      'For your security, sign out and sign in again, then change your password.',
    ],
    [
      'reauthentication_not_valid',
      'That code is wrong or has expired. Check it, or ask for a new one.',
    ],
  ])('maps the %s code', (code, expected) => {
    expect(authErrorMessage(authError('AuthApiError', { code, status: 400 }))).toBe(expected);
  });

  it('explains weak passwords by reason', () => {
    expect(
      authErrorMessage(
        authError('AuthWeakPasswordError', {
          code: 'weak_password',
          status: 422,
          reasons: ['length'],
        }),
      ),
    ).toBe('Use at least 8 characters with letters and numbers.');
    expect(
      authErrorMessage(
        authError('AuthWeakPasswordError', {
          code: 'weak_password',
          status: 422,
          reasons: ['characters'],
        }),
      ),
    ).toBe('Use at least 8 characters with letters and numbers.');
    expect(
      authErrorMessage(
        authError('AuthWeakPasswordError', {
          code: 'weak_password',
          status: 422,
          reasons: ['pwned'],
        }),
      ),
    ).toBe('That password has appeared in a data breach. Choose a different one.');
  });

  it('treats a 500 from sign-up (a profile rule failed) as a server problem, not offline', () => {
    const error = authError('AuthRetryableFetchError', {
      status: 500,
      message: 'Database error saving new user',
    });
    expect(isNetworkError(error)).toBe(false);
    expect(authErrorMessage(error)).toBe(
      'We couldn’t create your account. Check your name and try again.',
    );
  });

  it.each([
    [authError('AuthRetryableFetchError', { status: 0 }), OFFLINE],
    [authError('AuthRetryableFetchError', {}), OFFLINE],
    [new TypeError('Network request failed'), OFFLINE],
    [authError('AuthRetryableFetchError', { status: 502 }), GENERIC],
    [authError('AuthApiError', { code: 'something_new', status: 500 }), GENERIC],
    ['a string', GENERIC],
    [null, GENERIC],
  ])('maps %o', (error, expected) => {
    expect(authErrorMessage(error)).toBe(expected);
  });

  it('never passes server text (which can include the email) through', () => {
    const message = authErrorMessage(authError('AuthApiError', { code: 'unknown', status: 400 }));
    expect(message).not.toContain('alice@test.local');
    expect(message).not.toContain('raw server text');
  });
});

describe('changePasswordErrorMessage', () => {
  // Shapes captured from the local stack through supabase-js (task 1.4 probe).
  it('says the current password is wrong when re-authenticating fails', () => {
    expect(
      changePasswordErrorMessage(
        authError('AuthApiError', { code: 'invalid_credentials', status: 400 }),
      ),
    ).toBe('Your current password isn’t right. Check it and try again.');
  });

  it('explains same_password as “same as the current one”', () => {
    expect(
      changePasswordErrorMessage(authError('AuthApiError', { code: 'same_password', status: 422 })),
    ).toBe('Choose a new password that’s different from your current one.');
  });

  it('falls back to the shared auth messages for everything else', () => {
    expect(
      changePasswordErrorMessage(
        authError('AuthWeakPasswordError', {
          code: 'weak_password',
          status: 422,
          reasons: ['characters'],
        }),
      ),
    ).toBe('Use at least 8 characters with letters and numbers.');
    expect(
      changePasswordErrorMessage(
        authError('AuthWeakPasswordError', {
          code: 'weak_password',
          status: 422,
          reasons: ['pwned'],
        }),
      ),
    ).toBe('That password has appeared in a data breach. Choose a different one.');
    expect(
      changePasswordErrorMessage(
        authError('AuthApiError', { code: 'over_request_rate_limit', status: 429 }),
      ),
    ).toBe('Too many attempts. Wait a few minutes and try again.');
    expect(changePasswordErrorMessage(authError('AuthRetryableFetchError', { status: 0 }))).toBe(
      OFFLINE,
    );
    expect(changePasswordErrorMessage(new Error('anything else'))).toBe(GENERIC);
  });
});

describe('deleteAccountErrorMessage', () => {
  // Shapes captured from the local delete-account function through supabase-js (task 1.5 probe).
  const http = (status: number) =>
    new FunctionsHttpError(new Response('{"error":{"code":"X","message":"x"}}', { status }));

  it('says the server can’t be reached when the request never arrives', () => {
    expect(
      deleteAccountErrorMessage(new FunctionsFetchError(new TypeError('Network failed'))),
    ).toBe(OFFLINE);
  });

  it('asks the person to sign in again when the session is no longer valid', () => {
    expect(deleteAccountErrorMessage(http(401))).toBe(
      'Your session has ended. Sign in again, then delete your account from Profile.',
    );
  });

  it('says the account was not deleted for any other failure', () => {
    const notDeleted = 'Your account wasn’t deleted. Try again in a moment.';
    expect(deleteAccountErrorMessage(http(500))).toBe(notDeleted);
    expect(deleteAccountErrorMessage(http(405))).toBe(notDeleted);
    expect(deleteAccountErrorMessage(new FunctionsRelayError({}))).toBe(notDeleted);
    expect(deleteAccountErrorMessage(new Error('anything'))).toBe(notDeleted);
  });
});

describe('isOfflineError (database calls)', () => {
  // supabase-js turns a failed fetch into a PostgrestError with the fetch message and no code.
  it.each([
    [{ message: 'TypeError: Network request failed', details: '', hint: '', code: '' }, true],
    [{ message: 'TypeError: Failed to fetch', code: '' }, true],
    [{ message: 'FetchError: fetch failed', code: '' }, true],
    [{ message: 'permission denied for table studies', code: '42501' }, false],
    [{ message: 'Network request failed', code: 'PGRST301' }, false],
    [new Error('boom'), false],
    [null, false],
  ])('%j → %s', (error, expected) => {
    expect(isOfflineError(error)).toBe(expected);
  });
});

describe('studyErrorMessage (reader, task 2.5)', () => {
  it('explains a study the person can’t open (SPEC §6 STUDY_NOT_ACCESSIBLE)', () => {
    expect(studyErrorMessage({ message: 'STUDY_NOT_ACCESSIBLE', code: 'P0001' })).toBe(
      'This study isn’t available. You can open yesterday’s, today’s and tomorrow’s studies, and the ones in My Studies.',
    );
  });

  it('says when the phone is offline', () => {
    expect(studyErrorMessage({ message: 'TypeError: Network request failed', code: '' })).toBe(
      'You’re offline. Connect to the internet to open this study.',
    );
  });

  it.each([
    [{ message: 'NOT_ALLOWED', code: 'P0001' }],
    [{ message: 'permission denied', code: '42501' }],
    [new Error('anything')],
    [null],
  ])('anything else (%j) is a plain failure', (error) => {
    expect(studyErrorMessage(error)).toBe('We couldn’t open this study. Try again.');
  });
});

describe('socialSignInMessage (task 6.1)', () => {
  const reason = (r: string) =>
    Object.assign(new Error(r), { name: 'SocialSignInError', reason: r });

  it('names the provider and the problem', () => {
    expect(socialSignInMessage('facebook', reason('NO_EMAIL'))).toBe(
      'Your Facebook account doesn’t share an email address, so it can’t be used here. Sign in another way.',
    );
    expect(socialSignInMessage('apple', reason('NOT_SET_UP'))).toBe(
      'Signing in with Apple isn’t available right now. Sign in another way.',
    );
    expect(socialSignInMessage('google', reason('PLAY_SERVICES'))).toBe(
      'Update Google Play services on this phone, then try again.',
    );
    expect(socialSignInMessage('google', reason('FAILED'))).toBe(
      'We couldn’t sign you in with Google. Try again.',
    );
  });

  it('is the offline message when the server can’t be reached', () => {
    const offline = Object.assign(new Error('Failed to fetch'), {
      name: 'AuthRetryableFetchError',
      status: 0,
    });
    expect(socialSignInMessage('google', offline)).toBe(
      'Can’t reach the server. Check your connection and try again.',
    );
  });

  it('passes on account-level refusals, and never server text', () => {
    const banned = Object.assign(new Error('banned alice@test.local'), { code: 'user_banned' });
    expect(socialSignInMessage('google', banned)).toBe(
      'This account can’t sign in. Contact support for help.',
    );
    const other = Object.assign(new Error('db error for alice@test.local'), {
      code: 'unexpected_failure',
    });
    expect(socialSignInMessage('facebook', other)).toBe(
      'We couldn’t sign you in with Facebook. Try again.',
    );
  });
});

describe('acceptTermsErrorMessage (task 6.1)', () => {
  it('explains a refused name, offline, and anything else', () => {
    expect(acceptTermsErrorMessage({ message: 'INVALID_DISPLAY_NAME', code: 'P0001' })).toBe(
      'Use 1 to 40 letters, numbers or punctuation for your name.',
    );
    expect(
      acceptTermsErrorMessage({ message: 'TypeError: Network request failed', code: '' }),
    ).toBe('You’re offline. Connect to the internet, then try again.');
    expect(acceptTermsErrorMessage({ message: 'NOT_FOUND', code: 'P0001' })).toBe(
      'That didn’t save. Try again.',
    );
  });
});

describe('practiceErrorMessage ("I did it", task 6.1f)', () => {
  const server = (message: string) => ({ message, code: 'P0001' });
  it('explains each refusal the server gives, offline, and anything else', () => {
    expect(practiceErrorMessage(server('I_DID_IT_LIMIT'))).toMatch(/10 times in the last hour/);
    expect(practiceErrorMessage(server('I_DID_IT_TODAY'))).toBe(
      'You’ve already said “Did it” today. You can share your next one tomorrow.',
    );
    expect(practiceErrorMessage(server('BLOCKED_CONTENT'))).toMatch(/words this community/);
    expect(practiceErrorMessage(server('NOT_MEMBER'))).toMatch(/no longer in one of these groups/);
    expect(practiceErrorMessage(server('STUDY_NOT_ACCESSIBLE'))).toBe(
      'This study can’t be shared now.',
    );
    expect(practiceErrorMessage(server('INVALID_INPUT'))).toBe(
      'Keep your note to 1,000 characters or fewer.',
    );
    expect(
      practiceErrorMessage({ message: 'TypeError: Network request failed', code: '' }),
    ).toMatch(/You’re offline. Your note is still here/);
    expect(practiceErrorMessage(server('raw text alice@test.local'))).toBe(
      'We couldn’t share it. Try again.',
    );
  });
});

describe('Lou’s updates refusals (6.1l)', () => {
  const server = (message: string) => ({ message, code: 'P0001' });
  it('explains READ_ONLY_GROUP and CANT_LEAVE', () => {
    expect(postErrorMessage(server('READ_ONLY_GROUP'))).toBe(
      'Only updates are posted in this group.',
    );
    expect(practiceErrorMessage(server('READ_ONLY_GROUP'))).toBe(
      'Only updates are posted in this group.',
    );
    expect(groupActionErrorMessage(server('CANT_LEAVE'))).toBe(
      'Everyone who uses Grow365 is in this group, so it can’t be left. You can mute it.',
    );
  });
});
