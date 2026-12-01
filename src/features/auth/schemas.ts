import { z } from 'zod';

/**
 * Form rules for the auth screens (task 1.3). They mirror the server's rules so people see
 * problems before sending: the display name check in `private.normalise_display_name`
 * (1–40 characters after trimming, no control characters) and GoTrue's password policy
 * (`minimum_password_length = 8`, `password_requirements = "letters_digits"`).
 * The server still enforces all of them.
 */

const email = z
  .string()
  .trim()
  .min(1, { error: 'Enter your email address.' })
  .pipe(z.email({ error: 'Enter a valid email address.' }));

const newPassword = z
  .string()
  .min(8, { error: 'Use at least 8 characters.' })
  .refine((value) => /\p{L}/u.test(value) && /\p{Nd}/u.test(value), {
    error: 'Use letters and numbers.',
  });

/** The display name rule (R8), shared with Edit profile (task 5.1). */
export const displayNameSchema = z
  .string()
  .trim()
  .min(1, { error: 'Enter your name.' })
  .max(40, { error: 'Use 40 characters or fewer.' })
  .refine((value) => !/\p{Cc}/u.test(value), {
    error: 'Use letters, numbers and punctuation only.',
  });

export const codeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, { error: 'Enter the 6-digit code from the email.' });

export const signUpSchema = z.object({
  displayName: displayNameSchema,
  email,
  password: newPassword,
  acceptTerms: z.boolean().refine((accepted) => accepted, {
    error: 'Accept the Terms of Use and Privacy Policy to continue.',
  }),
});
export type SignUpValues = z.input<typeof signUpSchema>;

/** First sign-in with Google, Apple or Facebook (task 6.1): confirm the name, accept the Terms. */
export const finishSignUpSchema = z.object({
  displayName: displayNameSchema,
  acceptTerms: z.boolean().refine((accepted) => accepted, {
    error: 'Accept the Terms of Use and Privacy Policy to continue.',
  }),
});
export type FinishSignUpValues = z.input<typeof finishSignUpSchema>;

export const signInSchema = z.object({
  email,
  password: z.string().min(1, { error: 'Enter your password.' }),
});
export type SignInValues = z.input<typeof signInSchema>;

export const verifyEmailSchema = z.object({ code: codeSchema });
export type VerifyEmailValues = z.input<typeof verifyEmailSchema>;

export const forgotPasswordSchema = z.object({ email });
export type ForgotPasswordValues = z.input<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    code: codeSchema,
    password: newPassword,
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    error: 'The passwords don’t match.',
  });
export type ResetPasswordValues = z.input<typeof resetPasswordSchema>;

/**
 * Change password (task 1.4). The current password only has to be present: the account may
 * predate today's rules. The new one follows the sign-up rules and must differ from the current
 * one (the server refuses that too, as `same_password`).
 */
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, { error: 'Enter your current password.' }),
    newPassword,
    confirmPassword: z.string(),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ['confirmPassword'],
    error: 'The passwords don’t match.',
  })
  .refine((values) => values.newPassword !== values.currentPassword, {
    path: ['newPassword'],
    error: 'Choose a new password that’s different from your current one.',
  });
export type ChangePasswordValues = z.input<typeof changePasswordSchema>;

/** Route params that carry an email (verify-email, reset-password, forgot-password). */
export const emailParamSchema = email;
