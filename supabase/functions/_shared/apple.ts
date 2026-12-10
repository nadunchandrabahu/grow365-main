// Sign in with Apple, server side (task 6.1; Apple 5.1.1(v)).
//
// - clientSecret(): the short-lived ES256 JWT Apple wants as `client_secret`, signed with the
//   Sign in with Apple key (WebCrypto only, no dependency).
// - exchangeCode(): trades the authorization code from the app's first Apple sign-in for a
//   refresh token, and returns the Apple user id (`sub`) of the ID token that came with it.
// - checkRefreshToken(): for Apple sign-ins on Android (Apple's page through Supabase, task
//   6.1e), where the app gets Apple's refresh token instead of a code: uses it once with Apple
//   and returns the Apple user id of the ID token Apple sends back, proving whose token it is.
// - revokeToken(): revokes that refresh token, which ends the app's access to the Apple ID.
//   delete-account calls it before deleting the account.
//
// Config comes from function secrets (never code or the app):
//   APPLE_TEAM_ID, APPLE_KEY_ID   from the Apple Developer account
//   APPLE_PRIVATE_KEY             the .p8 key's PEM text (PKCS #8)
//   APPLE_CLIENT_IDS              comma-separated bundle IDs allowed to send codes
//   APPLE_SERVICES_ID             optional: the Services ID of the Android (web) sign-in; without
//                                 it Android refresh tokens are refused (APPLE_NOT_CONFIGURED)
// Never log the code, tokens, the key or Apple's response bodies.

const APPLE = 'https://appleid.apple.com';

export type AppleConfig = {
  teamId: string;
  keyId: string;
  privateKeyPem: string;
  clientIds: string[];
  /** The Services ID that Android (web) Apple sign-ins are issued to, or null if not set. */
  servicesId: string | null;
};

const SERVICES_ID = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

export type AppleDeps = {
  config: AppleConfig;
  fetch: typeof fetch;
  /** Seconds since the epoch. */
  now: () => number;
};

export class AppleError extends Error {
  constructor(code: 'APPLE_NOT_CONFIGURED' | 'APPLE_EXCHANGE_FAILED' | 'APPLE_REVOKE_FAILED') {
    super(code);
    this.name = 'AppleError';
  }
}

/** Reads the Apple secrets; null when any is missing (Apple sign-in isn't set up there). */
export function readAppleConfig(get: (name: string) => string | undefined): AppleConfig | null {
  const teamId = get('APPLE_TEAM_ID')?.trim();
  const keyId = get('APPLE_KEY_ID')?.trim();
  // Secrets set through a dashboard or .env often carry literal "\n" instead of line breaks.
  const privateKeyPem = get('APPLE_PRIVATE_KEY')?.replaceAll('\\n', '\n').trim();
  const clientIds = (get('APPLE_CLIENT_IDS') ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
  if (!teamId || !keyId || !privateKeyPem || clientIds.length === 0) return null;
  const servicesId = get('APPLE_SERVICES_ID')?.trim() ?? '';
  return {
    teamId,
    keyId,
    privateKeyPem,
    clientIds,
    servicesId: SERVICES_ID.test(servicesId) && servicesId.length <= 155 ? servicesId : null,
  };
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function base64UrlJson(value: unknown): string {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)));
}

function pemToPkcs8(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\s+/g, '');
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** The `client_secret` JWT for one client ID, valid for 5 minutes. */
export async function clientSecret(deps: AppleDeps, clientId: string): Promise<string> {
  const { config } = deps;
  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey(
      'pkcs8',
      pemToPkcs8(config.privateKeyPem),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign'],
    );
  } catch {
    throw new AppleError('APPLE_NOT_CONFIGURED');
  }
  const issuedAt = Math.floor(deps.now());
  const header = base64UrlJson({ alg: 'ES256', kid: config.keyId, typ: 'JWT' });
  const payload = base64UrlJson({
    iss: config.teamId,
    iat: issuedAt,
    exp: issuedAt + 300,
    aud: APPLE,
    sub: clientId,
  });
  const signingInput = `${header}.${payload}`;
  // WebCrypto's ECDSA signature is already the raw r || s form that JWS (ES256) uses.
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      new TextEncoder().encode(signingInput),
    ),
  );
  return `${signingInput}.${base64Url(signature)}`;
}

/** The `sub` claim of a JWT, without checking its signature (only for tokens straight from Apple). */
function subjectOf(jwt: unknown): string | null {
  if (typeof jwt !== 'string') return null;
  const part = jwt.split('.')[1];
  if (!part) return null;
  try {
    const json = atob(part.replaceAll('-', '+').replaceAll('_', '/'));
    const claims = JSON.parse(json) as { sub?: unknown };
    return typeof claims.sub === 'string' && claims.sub.length > 0 ? claims.sub : null;
  } catch {
    return null;
  }
}

export type ExchangedCode = { refreshToken: string; appleUserId: string };

/** Trades an authorization code for a refresh token (Apple's /auth/token). */
export async function exchangeCode(
  deps: AppleDeps,
  clientId: string,
  code: string,
): Promise<ExchangedCode> {
  const secret = await clientSecret(deps, clientId);
  let response: Response;
  try {
    response = await deps.fetch(`${APPLE}/auth/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: secret,
        code,
        grant_type: 'authorization_code',
      }),
    });
  } catch {
    throw new AppleError('APPLE_EXCHANGE_FAILED');
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new AppleError('APPLE_EXCHANGE_FAILED');
  }
  let body: { refresh_token?: unknown; id_token?: unknown };
  try {
    body = (await response.json()) as typeof body;
  } catch {
    throw new AppleError('APPLE_EXCHANGE_FAILED');
  }
  const appleUserId = subjectOf(body.id_token);
  if (typeof body.refresh_token !== 'string' || body.refresh_token.length === 0 || !appleUserId) {
    throw new AppleError('APPLE_EXCHANGE_FAILED');
  }
  return { refreshToken: body.refresh_token, appleUserId };
}

/**
 * Uses a refresh token once with Apple (/auth/token, grant_type refresh_token) and returns the
 * Apple user id (`sub`) of the ID token in the reply, so the caller can check whose token it is.
 */
export async function checkRefreshToken(
  deps: AppleDeps,
  clientId: string,
  refreshToken: string,
): Promise<{ appleUserId: string }> {
  const secret = await clientSecret(deps, clientId);
  let response: Response;
  try {
    response = await deps.fetch(`${APPLE}/auth/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: secret,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }),
    });
  } catch {
    throw new AppleError('APPLE_EXCHANGE_FAILED');
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new AppleError('APPLE_EXCHANGE_FAILED');
  }
  let body: { id_token?: unknown };
  try {
    body = (await response.json()) as typeof body;
  } catch {
    throw new AppleError('APPLE_EXCHANGE_FAILED');
  }
  const appleUserId = subjectOf(body.id_token);
  if (!appleUserId) throw new AppleError('APPLE_EXCHANGE_FAILED');
  return { appleUserId };
}

/** Revokes a refresh token (Apple's /auth/revoke). Throws unless Apple answers 200. */
export async function revokeToken(
  deps: AppleDeps,
  clientId: string,
  refreshToken: string,
): Promise<void> {
  const secret = await clientSecret(deps, clientId);
  let response: Response;
  try {
    response = await deps.fetch(`${APPLE}/auth/revoke`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: secret,
        token: refreshToken,
        token_type_hint: 'refresh_token',
      }),
    });
  } catch {
    throw new AppleError('APPLE_REVOKE_FAILED');
  }
  await response.body?.cancel();
  if (!response.ok) throw new AppleError('APPLE_REVOKE_FAILED');
}
