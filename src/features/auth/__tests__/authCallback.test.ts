import {
  authCallbackUrl,
  isAuthCallback,
  parseAuthCallback,
  redirectSystemPath,
} from '@/features/auth/lib/authCallback';

describe('the Facebook sign-in return link (task 6.1)', () => {
  it('is the app scheme plus auth/callback', () => {
    expect(authCallbackUrl('grow365-dev')).toBe('grow365-dev://auth/callback');
  });

  it.each([
    'grow365-dev://auth/callback?code=abc',
    'grow365://auth/callback',
    '/auth/callback?code=abc',
    'auth/callback/',
    'grow365-dev://auth/callback#error=access_denied',
  ])('recognises %s', (path) => {
    expect(isAuthCallback(path)).toBe(true);
  });

  it.each(['/', '/study/abc', 'grow365-dev://groups/abc', '/auth/callbacks', '/x/auth/callback'])(
    'leaves %s alone',
    (path) => {
      expect(isAuthCallback(path)).toBe(false);
    },
  );

  it('reads the one-time code', () => {
    expect(parseAuthCallback('grow365-dev://auth/callback?code=0a1b2c3d-4e5f-6789')).toEqual({
      kind: 'code',
      code: '0a1b2c3d-4e5f-6789',
    });
  });

  it('reads an error from the query or the fragment, and spots a missing email', () => {
    expect(
      parseAuthCallback(
        'grow365-dev://auth/callback?error=server_error&error_description=Error+getting+user+email+from+external+provider',
      ),
    ).toEqual({ kind: 'error', noEmail: true });
    expect(
      parseAuthCallback(
        'grow365-dev://auth/callback#error=access_denied&error_description=The+user+denied',
      ),
    ).toEqual({ kind: 'error', noEmail: false });
  });

  it('treats anything else as invalid', () => {
    expect(parseAuthCallback('grow365-dev://auth/callback')).toEqual({ kind: 'invalid' });
    expect(parseAuthCallback('grow365-dev://auth/callback?code=x')).toEqual({ kind: 'invalid' });
    expect(parseAuthCallback('grow365-dev://auth/callback?code=has%20space%20inside')).toEqual({
      kind: 'invalid',
    });
  });

  it('keeps the router where it is for the return link, and opens the app on a cold start', () => {
    expect(
      redirectSystemPath({ path: 'grow365-dev://auth/callback?code=abc', initial: false }),
    ).toBeNull();
    expect(
      redirectSystemPath({ path: 'grow365-dev://auth/callback?code=abc', initial: true }),
    ).toBe('/');
    expect(redirectSystemPath({ path: '/study/abc', initial: false })).toBe('/study/abc');
  });
});
