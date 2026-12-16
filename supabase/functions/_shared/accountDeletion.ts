// Deleting an account for good (SPEC R10): the steps Delete everything now (delete-account) and
// the daily job for closed accounts (purge-closed-accounts, 6.1aa) both run, in this order:
//
// 1. Avatar files (task 5.1): every file under avatars/{user_id}/.
// 2. Group pictures (task 6.1c): groups the person owns with nobody else in them go with the
//    account, so their files under group-images/{group_id}/ go first. A closed account's kept
//    groups have no members at all, so they're included.
// 3. Sign in with Apple (6.1, Apple 5.1.1(v)): a stored Apple refresh token is revoked with Apple.
// 4. The auth user. Deleting it removes the profile and every row that references it (foreign
//    keys cascade; account_deletion.test.sql keeps that true), and a trigger hands on or deletes
//    the groups they own first.
//
// If a step fails, the later ones don't run and the account is kept, so nothing outlives it and a
// retry is safe (an auth user that's already gone counts as deleted). Failures are returned as a
// code only: never the user id, token, address or file names.

import { type AppleDeps, AppleError, revokeToken } from './apple.ts';

export type DeleteAuthUserResult = {
  error: { status?: number; code?: string; message?: string } | null;
};

export type StoredAppleToken = { refreshToken: string; clientId: string };

/** The admin actions the deletion needs, bound to the project's secret key by the caller. */
export type DeletionSteps = {
  /** Removes every file in avatars/{userId}/; throws when that fails. */
  removeAvatars: (userId: string) => Promise<unknown>;
  /** Removes the pictures of groups that go with the account; throws when that fails. */
  removeGroupImages: (userId: string) => Promise<unknown>;
  /** The stored Apple refresh token, or null without one; throws when it can't read. */
  appleToken: (userId: string) => Promise<StoredAppleToken | null>;
  deleteAuthUser: (userId: string) => Promise<DeleteAuthUserResult>;
};

export type DeletionResult = { ok: true } | { ok: false; code: string };

function alreadyGone(error: NonNullable<DeleteAuthUserResult['error']>): boolean {
  return error.status === 404 || error.code === 'user_not_found';
}

export async function deleteAccountForGood(
  steps: DeletionSteps,
  apple: AppleDeps | null,
  userId: string,
): Promise<DeletionResult> {
  try {
    await steps.removeAvatars(userId);
  } catch {
    return { ok: false, code: 'AVATAR_REMOVAL_FAILED' };
  }

  try {
    await steps.removeGroupImages(userId);
  } catch {
    return { ok: false, code: 'GROUP_IMAGE_REMOVAL_FAILED' };
  }

  try {
    const token = await steps.appleToken(userId);
    if (token !== null) {
      if (apple === null) throw new AppleError('APPLE_NOT_CONFIGURED');
      await revokeToken(apple, token.clientId, token.refreshToken);
    }
  } catch (error) {
    return {
      ok: false,
      code: error instanceof AppleError ? error.message : 'APPLE_TOKEN_READ_FAILED',
    };
  }

  let result: DeleteAuthUserResult;
  try {
    result = await steps.deleteAuthUser(userId);
  } catch {
    return { ok: false, code: 'USER_DELETE_FAILED' };
  }
  if (result.error !== null && !alreadyGone(result.error)) {
    return { ok: false, code: 'USER_DELETE_FAILED' };
  }
  return { ok: true };
}
