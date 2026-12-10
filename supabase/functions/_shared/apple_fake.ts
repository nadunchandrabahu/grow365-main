// Test support for code that talks to Apple (apple-token, delete-account). Not used at runtime.
// Builds AppleDeps with a fresh P-256 key and a fake fetch that records each request.

import type { AppleDeps } from './apple.ts';

export type AppleCall = { url: string; form: Record<string, string> };

async function testKeyPem(): Promise<string> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  let binary = '';
  for (const byte of pkcs8) binary += String.fromCharCode(byte);
  return `-----BEGIN PRIVATE KEY-----\n${btoa(binary)}\n-----END PRIVATE KEY-----`;
}

function b64url(text: string): string {
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** An unsigned JWT-shaped ID token with the given claims (Apple's replies are trusted as-is). */
export function fakeIdToken(claims: Record<string, unknown>): string {
  return `${b64url('{"alg":"RS256"}')}.${b64url(JSON.stringify(claims))}.sig`;
}

export async function fakeApple(
  respond: (call: AppleCall) => Response | Promise<Response>,
  clientIds: string[] = ['net.grow365.app.dev'],
  servicesId: string | null = 'net.grow365.app.dev.signin',
): Promise<{ apple: AppleDeps; calls: AppleCall[] }> {
  const calls: AppleCall[] = [];
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const call = {
      url: String(input),
      form: Object.fromEntries(new URLSearchParams(String(init?.body ?? ''))),
    };
    calls.push(call);
    return await respond(call);
  }) as typeof fetch;
  return {
    apple: {
      config: {
        teamId: 'TEAM123456',
        keyId: 'KEY1234567',
        privateKeyPem: await testKeyPem(),
        clientIds,
        servicesId,
      },
      fetch: fakeFetch,
      now: () => 1_800_000_000,
    },
    calls,
  };
}
