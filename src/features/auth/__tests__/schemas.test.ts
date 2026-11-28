import {
  changePasswordSchema,
  codeSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from '@/features/auth/schemas';

function firstError(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.success ? null : (result.error?.issues[0]?.message ?? null);
}

const VALID_SIGN_UP = {
  displayName: '  Alice  ',
  email: '  Alice@Test.Local ',
  password: 'grow365abc',
  acceptTerms: true,
};

describe('sign-up schema', () => {
  it('accepts valid input and trims the name and email', () => {
    const result = signUpSchema.safeParse(VALID_SIGN_UP);
    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      displayName: 'Alice',
      email: 'Alice@Test.Local',
      password: 'grow365abc',
      acceptTerms: true,
    });
  });

  it.each([
    ['an empty name', { displayName: '   ' }, 'Enter your name.'],
    ['a 41-character name', { displayName: 'a'.repeat(41) }, 'Use 40 characters or fewer.'],
    [
      'a name with control characters',
      { displayName: 'Al\u0007ice' },
      'Use letters, numbers and punctuation only.',
    ],
    ['an empty email', { email: '' }, 'Enter your email address.'],
    ['an invalid email', { email: 'alice@' }, 'Enter a valid email address.'],
    ['an empty password', { password: '' }, 'Use at least 8 characters.'],
    ['a 7-character password', { password: 'abc1234' }, 'Use at least 8 characters.'],
    ['a password with no digits', { password: 'abcdefgh' }, 'Use letters and numbers.'],
    ['a password with no letters', { password: '12345678' }, 'Use letters and numbers.'],
    [
      'terms not accepted',
      { acceptTerms: false },
      'Accept the Terms of Use and Privacy Policy to continue.',
    ],
  ])('rejects %s', (_name, change, message) => {
    expect(firstError(signUpSchema.safeParse({ ...VALID_SIGN_UP, ...change }))).toBe(message);
  });

  it('accepts exactly 40 characters and non-Latin letters', () => {
    expect(signUpSchema.safeParse({ ...VALID_SIGN_UP, displayName: 'a'.repeat(40) }).success).toBe(
      true,
    );
    expect(
      signUpSchema.safeParse({ ...VALID_SIGN_UP, displayName: 'Siddharth Ü 李' }).success,
    ).toBe(true);
    expect(signUpSchema.safeParse({ ...VALID_SIGN_UP, password: 'пароль12' }).success).toBe(true);
  });
});

describe('sign-in schema', () => {
  it('needs an email and a password, but not the new-password rules', () => {
    expect(signInSchema.safeParse({ email: 'a@b.co', password: 'x' }).success).toBe(true);
    expect(firstError(signInSchema.safeParse({ email: 'a@b.co', password: '' }))).toBe(
      'Enter your password.',
    );
    expect(firstError(signInSchema.safeParse({ email: 'nope', password: 'x' }))).toBe(
      'Enter a valid email address.',
    );
  });
});

describe('code schema', () => {
  it.each([['123456'], [' 123456 ']])('accepts %p', (code) => {
    expect(codeSchema.safeParse(code)).toEqual({ success: true, data: '123456' });
  });

  it.each([[''], ['12345'], ['1234567'], ['12a456']])('rejects %p', (code) => {
    expect(firstError(codeSchema.safeParse(code))).toBe('Enter the 6-digit code from the email.');
  });
});

describe('forgot-password schema', () => {
  it('needs a valid email', () => {
    expect(forgotPasswordSchema.safeParse({ email: 'a@b.co' }).success).toBe(true);
    expect(firstError(forgotPasswordSchema.safeParse({ email: '' }))).toBe(
      'Enter your email address.',
    );
  });
});

describe('reset-password schema', () => {
  const VALID = { code: '123456', password: 'newpass99', confirmPassword: 'newpass99' };

  it('accepts a code and two matching strong passwords', () => {
    expect(resetPasswordSchema.safeParse(VALID).success).toBe(true);
  });

  it('rejects mismatched passwords on the confirm field', () => {
    const result = resetPasswordSchema.safeParse({ ...VALID, confirmPassword: 'newpass98' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      path: ['confirmPassword'],
      message: 'The passwords don’t match.',
    });
  });

  it('applies the same password rules as sign-up', () => {
    expect(
      firstError(
        resetPasswordSchema.safeParse({ ...VALID, password: 'short1', confirmPassword: 'short1' }),
      ),
    ).toBe('Use at least 8 characters.');
  });
});

describe('change-password schema', () => {
  const VALID = {
    currentPassword: 'oldpass11',
    newPassword: 'newpass22',
    confirmPassword: 'newpass22',
  };

  it('accepts the current password and two matching strong new passwords', () => {
    expect(changePasswordSchema.safeParse(VALID).success).toBe(true);
  });

  it('needs the current password but doesn’t apply the new-password rules to it', () => {
    expect(firstError(changePasswordSchema.safeParse({ ...VALID, currentPassword: '' }))).toBe(
      'Enter your current password.',
    );
    // Accounts may predate today's rules (or an admin set the password), so any current one goes.
    expect(changePasswordSchema.safeParse({ ...VALID, currentPassword: 'short' }).success).toBe(
      true,
    );
  });

  it('applies the sign-up password rules to the new password', () => {
    const short = { ...VALID, newPassword: 'short1', confirmPassword: 'short1' };
    expect(firstError(changePasswordSchema.safeParse(short))).toBe('Use at least 8 characters.');
    const noDigits = { ...VALID, newPassword: 'onlyletters', confirmPassword: 'onlyletters' };
    expect(firstError(changePasswordSchema.safeParse(noDigits))).toBe('Use letters and numbers.');
  });

  it('rejects mismatched new passwords on the confirm field', () => {
    const result = changePasswordSchema.safeParse({ ...VALID, confirmPassword: 'newpass23' });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({ path: ['confirmPassword'], message: 'The passwords don’t match.' }),
    ]);
  });

  it('rejects a new password that is the same as the current one, on the new field', () => {
    const same = {
      currentPassword: 'samepass1',
      newPassword: 'samepass1',
      confirmPassword: 'samepass1',
    };
    const result = changePasswordSchema.safeParse(same);
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ['newPassword'],
        message: 'Choose a new password that’s different from your current one.',
      }),
    ]);
  });
});
