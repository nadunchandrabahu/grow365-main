import { z } from 'zod';

import { GROUP_LIMITS } from '@/features/groups/api/groups';

/**
 * Form rules for groups (task 4.2). They mirror the server's checks (`private.valid_group_fields`,
 * `private.valid_group_password`, R5) so people see problems before sending; the server still
 * enforces all of them. Lengths count characters the way Postgres does (code points), not UTF-16
 * units, so an emoji counts once.
 */

/** Characters as Postgres's char_length counts them. */
export function charCount(value: string): number {
  return [...value].length;
}

/** UTF-8 bytes: bcrypt reads only the first 72, so the server refuses longer passwords. */
export function utf8Bytes(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

const name = z
  .string()
  .trim()
  .refine((value) => charCount(value) >= GROUP_LIMITS.nameMin, {
    error: `Use at least ${GROUP_LIMITS.nameMin} characters.`,
  })
  .refine((value) => charCount(value) <= GROUP_LIMITS.nameMax, {
    error: `Use ${GROUP_LIMITS.nameMax} characters or fewer.`,
  })
  .refine((value) => !/\p{Cc}/u.test(value), {
    error: 'Use letters, numbers and punctuation only.',
  });

const description = z
  .string()
  .trim()
  .refine((value) => charCount(value) <= GROUP_LIMITS.descriptionMax, {
    error: `Use ${GROUP_LIMITS.descriptionMax} characters or fewer.`,
  });

export const groupPassword = z
  .string()
  .refine((value) => charCount(value) >= GROUP_LIMITS.passwordMin, {
    error: `Use at least ${GROUP_LIMITS.passwordMin} characters.`,
  })
  .refine((value) => utf8Bytes(value) <= GROUP_LIMITS.passwordMax, {
    error: 'That password is too long. Use a shorter one.',
  });

/** New group: the password fields count only when "Ask for a password" is on. */
export const createGroupSchema = z
  .object({
    name,
    description,
    usePassword: z.boolean(),
    password: z.string(),
    confirmPassword: z.string(),
  })
  .superRefine((values, ctx) => {
    if (!values.usePassword) return;
    const result = groupPassword.safeParse(values.password);
    if (!result.success) {
      ctx.addIssue({
        code: 'custom',
        path: ['password'],
        message: result.error.issues[0]?.message ?? 'Check the password.',
      });
      return;
    }
    if (values.confirmPassword !== values.password) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'The passwords don’t match.',
      });
    }
  });
export type CreateGroupValues = z.input<typeof createGroupSchema>;

/** The password sheet only checks that something was typed; the server decides the rest. */
export const joinPasswordSchema = z.object({
  password: z.string().min(1, { error: 'Enter the group’s password.' }),
});
export type JoinPasswordValues = z.input<typeof joinPasswordSchema>;

export const reportSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, { error: 'Say briefly what’s wrong.' })
    .refine((value) => charCount(value) <= GROUP_LIMITS.reasonMax, {
      error: `Use ${GROUP_LIMITS.reasonMax} characters or fewer.`,
    }),
});
export type ReportValues = z.input<typeof reportSchema>;

/** Owner tools (task 4.3): the same name and description rules as a new group. */
export const editGroupSchema = z.object({ name, description });
export type EditGroupValues = z.input<typeof editGroupSchema>;

/** Setting or changing a group's password: typed twice, the same rules as a new group. */
export const setPasswordSchema = z
  .object({ password: z.string(), confirmPassword: z.string() })
  .superRefine((values, ctx) => {
    const result = groupPassword.safeParse(values.password);
    if (!result.success) {
      ctx.addIssue({
        code: 'custom',
        path: ['password'],
        message: result.error.issues[0]?.message ?? 'Check the password.',
      });
      return;
    }
    if (values.confirmPassword !== values.password) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'The passwords don’t match.',
      });
    }
  });
export type SetPasswordValues = z.input<typeof setPasswordSchema>;

/** A post's words (R6): 1–2,000 characters as Postgres counts them, not only spaces. */
export function postBodyProblem(body: string): string | null {
  if (body.trim() === '') return 'Write something first.';
  if (charCount(body) > GROUP_LIMITS.postMax)
    return `Use ${GROUP_LIMITS.postMax.toLocaleString('en')} characters or fewer.`;
  return null;
}
