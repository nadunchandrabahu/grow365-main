import { assertEquals, assertRejects } from 'jsr:@std/assert@1.0.13';

import {
  type AppleDeps,
  AppleError,
  checkRefreshToken,
  clientSecret,
  exchangeCode,
  readAppleConfig,
  revokeToken,
} from './apple.ts';

// Apple is never called: fetch is injected and records each request. A fresh P-256 key stands in
// for the Sign in with Apple key, so the client secret's signature can be checked for real.

const NOW = 1_800_000_000;
const CLIENT = 'net.grow365.app.dev';
const SERVICES = 'net.grow365.app.dev.signin';

function b64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromB64url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

async function testKey(): Promise<{ pem: string; publicKey: CryptoKey }> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  let binary = '';
  for (const byte of pkcs8) binary += String.fromCharCode(byte);
  const lines = btoa(binary)
    .match(/.{1,64}/g)!
    .join('\n');
  return {
    pem: `-----BEGIN PRIVATE KEY-----\n${lines}\n-----END PRIVATE KEY-----`,
    publicKey: pair.publicKey,
  };
}

type Call = { url: string; form: Record<string, string> };

async function deps(
  respond: (call: Call) => Response | Promise<Response>,
): Promise<{ deps: AppleDeps; calls: Call[]; publicKey: CryptoKey }> {
  const { pem, publicKey } = await testKey();
  const calls: Call[] = [];
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const form = Object.fromEntries(new URLSearchParams(String(init?.body ?? '')));
    const call = { url: String(input), form };
    calls.push(call);
    return await respond(call);
  }) as typeof fetch;
  return {
    deps: {
      config: {
        teamId: 'TEAM123456',
        keyId: 'KEY1234567',
        privateKeyPem: pem,
        clientIds: [CLIENT],
        servicesId: SERVICES,
      },
      fetch: fakeFetch,
      now: () => NOW,
    },
    calls,
    publicKey,
  };
}

function idToken(claims: Record<string, unknown>): string {
  return `${b64url(new TextEncoder().encode('{"alg":"RS256"}'))}.${b64url(
    new TextEncoder().encode(JSON.stringify(claims)),
  )}.sig`;
}

Deno.test('readAppleConfig needs every secret and splits the client IDs', () => {
  const all: Record<string, string> = {
    APPLE_TEAM_ID: ' TEAM ',
    APPLE_KEY_ID: 'KEY',
    APPLE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nAAA\\n-----END PRIVATE KEY-----',
    APPLE_CLIENT_IDS: 'net.grow365.app, net.grow365.app.dev ,',
  };
  const config = readAppleConfig((name) => all[name]);
  assertEquals(config?.teamId, 'TEAM');
  assertEquals(config?.clientIds, ['net.grow365.app', 'net.grow365.app.dev']);
  assertEquals(config?.privateKeyPem.includes('\n'), true, 'literal \\n becomes a line break');
  for (const missing of Object.keys(all)) {
    assertEquals(
      readAppleConfig((name) => (name === missing ? undefined : all[name])),
      null,
    );
  }
  assertEquals(
    readAppleConfig((name) => (name === 'APPLE_CLIENT_IDS' ? ' , ' : all[name])),
    null,
  );
});

Deno.test('readAppleConfig takes the optional Services ID (Android sign-ins, 6.1e)', () => {
  const all: Record<string, string> = {
    APPLE_TEAM_ID: 'TEAM',
    APPLE_KEY_ID: 'KEY',
    APPLE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nAAA\\n-----END PRIVATE KEY-----',
    APPLE_CLIENT_IDS: 'net.grow365.app.dev',
  };
  // Without it the iPhone path still works; only Android tokens can't be stored.
  assertEquals(readAppleConfig((name) => all[name])?.servicesId, null);
  const withId: Record<string, string> = {
    ...all,
    APPLE_SERVICES_ID: ' net.grow365.app.dev.signin ',
  };
  assertEquals(readAppleConfig((name) => withId[name])?.servicesId, SERVICES);
  const malformed: Record<string, string> = { ...all, APPLE_SERVICES_ID: 'not a services id' };
  assertEquals(readAppleConfig((name) => malformed[name])?.servicesId, null);
});

Deno.test(
  'clientSecret is an ES256 JWT for Apple, signed with the key, valid for 5 minutes',
  async () => {
    const { deps: d, publicKey } = await deps(() => new Response('{}'));
    const jwt = await clientSecret(d, CLIENT);
    const [header, payload, signature] = jwt.split('.');
    assertEquals(JSON.parse(new TextDecoder().decode(fromB64url(header))), {
      alg: 'ES256',
      kid: 'KEY1234567',
      typ: 'JWT',
    });
    assertEquals(JSON.parse(new TextDecoder().decode(fromB64url(payload))), {
      iss: 'TEAM123456',
      iat: NOW,
      exp: NOW + 300,
      aud: 'https://appleid.apple.com',
      sub: CLIENT,
    });
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      fromB64url(signature),
      new TextEncoder().encode(`${header}.${payload}`),
    );
    assertEquals(valid, true);
  },
);

Deno.test('clientSecret with a broken key is APPLE_NOT_CONFIGURED', async () => {
  const { deps: d } = await deps(() => new Response('{}'));
  const broken = { ...d, config: { ...d.config, privateKeyPem: 'not a key' } };
  await assertRejects(() => clientSecret(broken, CLIENT), AppleError, 'APPLE_NOT_CONFIGURED');
});

Deno.test(
  'exchangeCode posts the code and returns the refresh token and Apple user id',
  async () => {
    const { deps: d, calls } = await deps(() =>
      Response.json({ refresh_token: 'r.token', id_token: idToken({ sub: '001234.abc' }) }),
    );
    const result = await exchangeCode(d, CLIENT, 'c.code');
    assertEquals(result, { refreshToken: 'r.token', appleUserId: '001234.abc' });
    assertEquals(calls.length, 1);
    assertEquals(calls[0].url, 'https://appleid.apple.com/auth/token');
    assertEquals(calls[0].form.client_id, CLIENT);
    assertEquals(calls[0].form.code, 'c.code');
    assertEquals(calls[0].form.grant_type, 'authorization_code');
    assertEquals(calls[0].form.client_secret.split('.').length, 3);
  },
);

Deno.test(
  'exchangeCode fails on an Apple error, a network error or a reply without the token',
  async () => {
    const replies: Array<() => Response | Promise<Response>> = [
      () => Response.json({ error: 'invalid_grant' }, { status: 400 }),
      () => Promise.reject(new TypeError('network')),
      () => Response.json({ id_token: idToken({ sub: 'x' }) }),
      () => Response.json({ refresh_token: 'r.token' }),
      () => Response.json({ refresh_token: 'r.token', id_token: 'not-a-jwt' }),
      () => new Response('not json'),
    ];
    for (const reply of replies) {
      const { deps: d } = await deps(reply);
      await assertRejects(
        () => exchangeCode(d, CLIENT, 'c.code'),
        AppleError,
        'APPLE_EXCHANGE_FAILED',
      );
    }
  },
);

Deno.test(
  'checkRefreshToken asks Apple to use the refresh token and returns its Apple user id',
  async () => {
    const { deps: d, calls } = await deps(() =>
      Response.json({ access_token: 'a.token', id_token: idToken({ sub: '001234.abc' }) }),
    );
    assertEquals(await checkRefreshToken(d, SERVICES, 'r.token'), { appleUserId: '001234.abc' });
    assertEquals(calls.length, 1);
    assertEquals(calls[0].url, 'https://appleid.apple.com/auth/token');
    assertEquals(calls[0].form.client_id, SERVICES);
    assertEquals(calls[0].form.grant_type, 'refresh_token');
    assertEquals(calls[0].form.refresh_token, 'r.token');
    assertEquals(calls[0].form.client_secret.split('.').length, 3);
  },
);

Deno.test(
  'checkRefreshToken fails on an Apple error, a network error or a reply without an Apple ID',
  async () => {
    const replies: Array<() => Response | Promise<Response>> = [
      () => Response.json({ error: 'invalid_grant' }, { status: 400 }),
      () => Promise.reject(new TypeError('network')),
      () => Response.json({ access_token: 'a.token' }),
      () => Response.json({ id_token: 'not-a-jwt' }),
      () => new Response('not json'),
    ];
    for (const reply of replies) {
      const { deps: d } = await deps(reply);
      await assertRejects(
        () => checkRefreshToken(d, SERVICES, 'r.token'),
        AppleError,
        'APPLE_EXCHANGE_FAILED',
      );
    }
  },
);

Deno.test('revokeToken posts the refresh token to Apple', async () => {
  const { deps: d, calls } = await deps(() => new Response(null, { status: 200 }));
  await revokeToken(d, CLIENT, 'r.token');
  assertEquals(calls.length, 1);
  assertEquals(calls[0].url, 'https://appleid.apple.com/auth/revoke');
  assertEquals(calls[0].form.client_id, CLIENT);
  assertEquals(calls[0].form.token, 'r.token');
  assertEquals(calls[0].form.token_type_hint, 'refresh_token');
});

Deno.test('revokeToken fails on an Apple error or a network error', async () => {
  for (const reply of [
    () => new Response('{"error":"invalid_client"}', { status: 400 }),
    () => Promise.reject(new TypeError('network')),
  ]) {
    const { deps: d } = await deps(reply);
    await assertRejects(() => revokeToken(d, CLIENT, 'r.token'), AppleError, 'APPLE_REVOKE_FAILED');
  }
});
