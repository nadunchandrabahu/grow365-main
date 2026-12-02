// delete-account (SPEC R10, §6; task 1.5). Deletes the signed-in caller's account.
//
// The account to delete comes only from the verified session (the JWT), never from the request:
// there is no body to read, so nobody can delete someone else. Deleting the auth user removes the
// profile and every other row that references it (foreign keys cascade; the pgTAP test
// `account_deletion.test.sql` keeps that true for every table).
//
// Groups the caller owns (R10, 4.1) need nothing here: a trigger on auth.users hands each one to
// its longest-standing member, or deletes it if empty, before the user row goes (decided with
// the human, 2026-11-30; migration group_interactions, tested in account_deletion.test.sql and
// end to end through this function on the local stack).
//
// Avatar files (R10, task 5.1): every file under avatars/{user_id}/ is removed through the Storage
// API first (avatars.ts). If that fails, the account is NOT deleted and the caller gets
// DELETE_FAILED, so they can try again and no photo outlives the account.
//
// Group pictures (R10, task 6.1c): groups the caller owns with nobody else in them are deleted
// with the account, so their pictures under group-images/{group_id}/ are removed next
// (groupImages.ts). If that fails, the account is kept and the caller gets DELETE_FAILED, as for
// avatars.
//
// Sign in with Apple (task 6.1, Apple 5.1.1(v)): if the account has an Apple refresh token
// (stored by apple-token at first Apple sign-in), it is revoked with Apple after the avatars and
// before the account goes. If that fails, the account is kept and the caller gets DELETE_FAILED,
// like the avatars. Accounts without an Apple token skip this step.
//
// Pure module: the caller and the Auth admin call are injected (index.ts wires the real ones),
// so the Deno tests need no network or keys. Never log the token, the email or the body.

import { type AppleDeps, AppleError, revokeToken } from '../_shared/apple.ts';
import { errorResponse, jsonResponse } from '../_shared/http.ts';

export type DeleteAuthUserResult = {
  error: { status?: number; code?: string; message?: string } | null;
};

/** The verified caller and an admin action bound to the project's secret key. */
export type Caller = {
  userId: string;
  /** Removes every file in avatars/{userId}/; throws when that fails. */
  removeAvatars: (userId: string) => Promise<unknown>;
  /** Removes the pictures of groups that go with the account; throws when that fails. */
  removeGroupImages: (userId: string) => Promise<unknown>;
  /** The caller's stored Apple refresh token, or null without one; throws when it can't read. */
  appleToken: (userId: string) => Promise<StoredAppleToken | null>;
  deleteAuthUser: (userId: string) => Promise<DeleteAuthUserResult>;
};

export type StoredAppleToken = { refreshToken: string; clientId: string };

export type DeleteAccountDeps = {
  /** Resolves the caller from the request's session, or null when it isn't a valid user JWT. */
  authenticate: (request: Request) => Promise<Caller | null>;
  /** Apple's endpoints and the signing key; null when the Apple secrets aren't set. */
  apple: AppleDeps | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function alreadyGone(error: NonNullable<DeleteAuthUserResult['error']>): boolean {
  return error.status === 404 || error.code === 'user_not_found';
}

export function createDeleteAccountHandler(deps: DeleteAccountDeps) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') {
      return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST.');
    }

    let caller: Caller | null;
    try {
      caller = await deps.authenticate(request);
    } catch {
      caller = null;
    }
    if (caller === null || !UUID.test(caller.userId)) {
      return errorResponse(401, 'NOT_AUTHENTICATED', 'Sign in again, then try again.');
    }

    try {
      await caller.removeAvatars(caller.userId);
    } catch {
      // Logged as a code only: never the user id, token or file names.
      console.error('delete-account: AVATAR_REMOVAL_FAILED');
      return errorResponse(500, 'DELETE_FAILED', 'The account could not be deleted. Try again.');
    }

    try {
      await caller.removeGroupImages(caller.userId);
    } catch {
      console.error('delete-account: GROUP_IMAGE_REMOVAL_FAILED');
      return errorResponse(500, 'DELETE_FAILED', 'The account could not be deleted. Try again.');
    }

    try {
      const token = await caller.appleToken(caller.userId);
      if (token !== null) {
        if (deps.apple === null) throw new AppleError('APPLE_NOT_CONFIGURED');
        await revokeToken(deps.apple, token.clientId, token.refreshToken);
      }
    } catch (error) {
      const code = error instanceof AppleError ? error.message : 'APPLE_TOKEN_READ_FAILED';
      console.error(`delete-account: ${code}`);
      return errorResponse(500, 'DELETE_FAILED', 'The account could not be deleted. Try again.');
    }

    let result: DeleteAuthUserResult;
    try {
      result = await caller.deleteAuthUser(caller.userId);
    } catch {
      return errorResponse(500, 'DELETE_FAILED', 'The account could not be deleted. Try again.');
    }
    if (result.error !== null && !alreadyGone(result.error)) {
      return errorResponse(500, 'DELETE_FAILED', 'The account could not be deleted. Try again.');
    }
    return jsonResponse({ deleted: true });
  };
}
