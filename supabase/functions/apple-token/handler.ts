// apple-token (task 6.1). Called by the app right after a Sign in with Apple, with the
// authorization code Apple gave the app. Trades it for a refresh token and stores it, so
// delete-account can revoke the app's access when the account is deleted (Apple 5.1.1(v)).
//
// - The account comes only from the verified session (JWT). The caller must have an Apple
//   identity, and the code's ID token must belong to that same Apple ID, so nobody can store a
//   token against someone else's account.
// - The client ID (the app's bundle ID) must be one of APPLE_CLIENT_IDS.
// - Pure module: the caller, Apple and storage are injected (index.ts wires the real ones), so
//   the Deno tests need no network or keys. Never log the code, tokens or the body.

import { type AppleDeps, AppleError, exchangeCode } from '../_shared/apple.ts';
import { errorResponse, jsonResponse } from '../_shared/http.ts';

export type AppleTokenRow = { userId: string; refreshToken: string; clientId: string };

export type AppleTokenCaller = {
  userId: string;
  /** The caller's Apple user id (`sub`) from their Apple identity, or null without one. */
  appleUserId: string | null;
  /** Stores (or replaces) the caller's token row; throws on failure. */
  saveToken: (row: AppleTokenRow) => Promise<void>;
};

export type AppleTokenDeps = {
  authenticate: (request: Request) => Promise<AppleTokenCaller | null>;
  /** Null when the Apple secrets aren't set on this project. */
  apple: AppleDeps | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLIENT_ID = /^[A-Za-z0-9.-]{1,155}$/;
// Apple's codes are short single-use strings; anything far outside that is not one.
const CODE = /^[A-Za-z0-9._-]{8,2048}$/;
const MAX_BODY_BYTES = 4096;

type Body = { authorizationCode: string; clientId: string };

function parseBody(raw: string): Body | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const { authorizationCode, clientId } = value as Record<string, unknown>;
  if (typeof authorizationCode !== 'string' || !CODE.test(authorizationCode)) return null;
  if (typeof clientId !== 'string' || !CLIENT_ID.test(clientId)) return null;
  return { authorizationCode, clientId };
}

export function createAppleTokenHandler(deps: AppleTokenDeps) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') {
      return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST.');
    }

    let caller: AppleTokenCaller | null;
    try {
      caller = await deps.authenticate(request);
    } catch {
      caller = null;
    }
    if (caller === null || !UUID.test(caller.userId)) {
      return errorResponse(401, 'NOT_AUTHENTICATED', 'Sign in again, then try again.');
    }

    const raw = await request.text();
    const body = raw.length <= MAX_BODY_BYTES ? parseBody(raw) : null;
    if (body === null) {
      return errorResponse(
        422,
        'INVALID_INPUT',
        'Send the Apple authorization code and client ID.',
      );
    }

    if (deps.apple === null) {
      return errorResponse(503, 'APPLE_NOT_CONFIGURED', 'Sign in with Apple is not set up here.');
    }
    if (!deps.apple.config.clientIds.includes(body.clientId) || caller.appleUserId === null) {
      return errorResponse(403, 'NOT_ALLOWED', 'This account can’t use that Apple sign-in.');
    }

    let exchanged;
    try {
      exchanged = await exchangeCode(deps.apple, body.clientId, body.authorizationCode);
    } catch (error) {
      const code = error instanceof AppleError ? error.message : 'APPLE_EXCHANGE_FAILED';
      console.error(`apple-token: ${code}`);
      if (code === 'APPLE_NOT_CONFIGURED') {
        return errorResponse(503, code, 'Sign in with Apple is not set up here.');
      }
      return errorResponse(
        502,
        'APPLE_EXCHANGE_FAILED',
        'Apple didn’t accept the sign-in. Try again.',
      );
    }
    if (exchanged.appleUserId !== caller.appleUserId) {
      return errorResponse(403, 'NOT_ALLOWED', 'This account can’t use that Apple sign-in.');
    }

    try {
      await caller.saveToken({
        userId: caller.userId,
        refreshToken: exchanged.refreshToken,
        clientId: body.clientId,
      });
    } catch {
      console.error('apple-token: SAVE_FAILED');
      return errorResponse(500, 'SAVE_FAILED', 'Something went wrong. Try again.');
    }
    return jsonResponse({ saved: true });
  };
}
