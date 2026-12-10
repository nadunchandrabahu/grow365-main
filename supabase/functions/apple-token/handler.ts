// apple-token (task 6.1). Called by the app right after a Sign in with Apple, so delete-account
// can revoke the app's access when the account is deleted (Apple 5.1.1(v)). Two kinds of body:
// - iPhone: `{ authorizationCode, clientId }`, the code Apple's native sheet gave the app; traded
//   for a refresh token and stored with that bundle ID.
// - Android (task 6.1e): `{ refreshToken }`, Apple's refresh token that Supabase handed the app
//   after Apple's page in the browser sheet. It was issued to the Services ID
//   (APPLE_SERVICES_ID); checked once with Apple, then stored with that ID.
//
// - The account comes only from the verified session (JWT). The caller must have an Apple
//   identity, and the code's ID token must belong to that same Apple ID, so nobody can store a
//   token against someone else's account.
// - The client ID (the app's bundle ID) must be one of APPLE_CLIENT_IDS; an Android token always
//   uses APPLE_SERVICES_ID, never a client ID from the request.
// - Pure module: the caller, Apple and storage are injected (index.ts wires the real ones), so
//   the Deno tests need no network or keys. Never log the code, tokens or the body.

import { type AppleDeps, AppleError, checkRefreshToken, exchangeCode } from '../_shared/apple.ts';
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

// Apple's refresh tokens are opaque strings of the same characters.
const REFRESH_TOKEN = CODE;

type Body =
  | { kind: 'code'; authorizationCode: string; clientId: string }
  | { kind: 'refreshToken'; refreshToken: string };

function parseBody(raw: string): Body | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const { authorizationCode, clientId, refreshToken } = value as Record<string, unknown>;
  if (refreshToken !== undefined) {
    if (authorizationCode !== undefined || clientId !== undefined) return null;
    if (typeof refreshToken !== 'string' || !REFRESH_TOKEN.test(refreshToken)) return null;
    return { kind: 'refreshToken', refreshToken };
  }
  if (typeof authorizationCode !== 'string' || !CODE.test(authorizationCode)) return null;
  if (typeof clientId !== 'string' || !CLIENT_ID.test(clientId)) return null;
  return { kind: 'code', authorizationCode, clientId };
}

const notAllowed = () =>
  errorResponse(403, 'NOT_ALLOWED', 'This account can’t use that Apple sign-in.');
const notConfigured = () =>
  errorResponse(503, 'APPLE_NOT_CONFIGURED', 'Sign in with Apple is not set up here.');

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
        'Send the Apple authorization code and client ID, or the Apple refresh token.',
      );
    }

    if (deps.apple === null) return notConfigured();
    const apple = deps.apple;
    const clientId = body.kind === 'code' ? body.clientId : apple.config.servicesId;
    if (clientId === null) return notConfigured();
    if (body.kind === 'code' && !apple.config.clientIds.includes(body.clientId)) {
      return notAllowed();
    }
    if (caller.appleUserId === null) return notAllowed();

    let checked: { refreshToken: string; appleUserId: string };
    try {
      checked =
        body.kind === 'code'
          ? await exchangeCode(apple, clientId, body.authorizationCode)
          : {
              refreshToken: body.refreshToken,
              ...(await checkRefreshToken(apple, clientId, body.refreshToken)),
            };
    } catch (error) {
      const code = error instanceof AppleError ? error.message : 'APPLE_EXCHANGE_FAILED';
      console.error(`apple-token: ${code}`);
      if (code === 'APPLE_NOT_CONFIGURED') return notConfigured();
      return errorResponse(
        502,
        'APPLE_EXCHANGE_FAILED',
        'Apple didn’t accept the sign-in. Try again.',
      );
    }
    if (checked.appleUserId !== caller.appleUserId) return notAllowed();

    try {
      await caller.saveToken({
        userId: caller.userId,
        refreshToken: checked.refreshToken,
        clientId,
      });
    } catch {
      console.error('apple-token: SAVE_FAILED');
      return errorResponse(500, 'SAVE_FAILED', 'Something went wrong. Try again.');
    }
    return jsonResponse({ saved: true });
  };
}
