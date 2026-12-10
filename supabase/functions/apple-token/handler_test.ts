import { assertEquals } from 'jsr:@std/assert@1.0.13';

import { type AppleCall, fakeApple, fakeIdToken } from '../_shared/apple_fake.ts';
import { type AppleTokenCaller, type AppleTokenRow, createAppleTokenHandler } from './handler.ts';

// The handler is pure: the caller (from the verified JWT), Apple and storage are injected, so
// these tests need no network, keys or running stack. index.ts wires the real ones.

const ALICE = '00000000-0000-4000-8000-00000000a11c';
const ALICE_APPLE = '001234.alice';
const CLIENT = 'net.grow365.app.dev';
const CODE = 'c1234567890.abc';

function caller(saved: AppleTokenRow[], overrides: Partial<AppleTokenCaller> = {}) {
  return (): Promise<AppleTokenCaller> =>
    Promise.resolve({
      userId: ALICE,
      appleUserId: ALICE_APPLE,
      saveToken: (row: AppleTokenRow) => {
        saved.push(row);
        return Promise.resolve();
      },
      ...overrides,
    });
}

function appleSays(sub: string) {
  return (_call: AppleCall) =>
    Response.json({ refresh_token: 'r.refresh', id_token: fakeIdToken({ sub }) });
}

function post(body: unknown, method = 'POST'): Request {
  return new Request('http://localhost/functions/v1/apple-token', {
    method,
    headers: { 'content-type': 'application/json', authorization: 'Bearer test.jwt.value' },
    body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}

async function errorCode(response: Response): Promise<string> {
  const body = (await response.json()) as { error?: { code?: string } };
  return body.error?.code ?? '';
}

Deno.test('exchanges the code and stores the refresh token for the caller', async () => {
  const saved: AppleTokenRow[] = [];
  const { apple, calls } = await fakeApple(appleSays(ALICE_APPLE));
  const handler = createAppleTokenHandler({ authenticate: caller(saved), apple });

  const response = await handler(post({ authorizationCode: CODE, clientId: CLIENT }));

  assertEquals(response.status, 200);
  assertEquals(await response.json(), { saved: true });
  assertEquals(
    calls.map((c) => c.form.code),
    [CODE],
  );
  assertEquals(saved, [{ userId: ALICE, refreshToken: 'r.refresh', clientId: CLIENT }]);
});

Deno.test('refuses a code from a different Apple ID than the caller’s', async () => {
  const saved: AppleTokenRow[] = [];
  const { apple } = await fakeApple(appleSays('009999.someone-else'));
  const handler = createAppleTokenHandler({ authenticate: caller(saved), apple });

  const response = await handler(post({ authorizationCode: CODE, clientId: CLIENT }));

  assertEquals(response.status, 403);
  assertEquals(await errorCode(response), 'NOT_ALLOWED');
  assertEquals(saved, []);
});

Deno.test('refuses a caller without an Apple identity, before calling Apple', async () => {
  const saved: AppleTokenRow[] = [];
  const { apple, calls } = await fakeApple(appleSays(ALICE_APPLE));
  const handler = createAppleTokenHandler({
    authenticate: caller(saved, { appleUserId: null }),
    apple,
  });

  const response = await handler(post({ authorizationCode: CODE, clientId: CLIENT }));

  assertEquals(response.status, 403);
  assertEquals(await errorCode(response), 'NOT_ALLOWED');
  assertEquals(calls.length, 0);
  assertEquals(saved, []);
});

Deno.test('refuses a client ID that is not allowed, before calling Apple', async () => {
  const saved: AppleTokenRow[] = [];
  const { apple, calls } = await fakeApple(appleSays(ALICE_APPLE));
  const handler = createAppleTokenHandler({ authenticate: caller(saved), apple });

  const response = await handler(post({ authorizationCode: CODE, clientId: 'com.example.other' }));

  assertEquals(response.status, 403);
  assertEquals(await errorCode(response), 'NOT_ALLOWED');
  assertEquals(calls.length, 0);
});

Deno.test('without a valid session it is NOT_AUTHENTICATED and Apple is never called', async () => {
  const { apple, calls } = await fakeApple(appleSays(ALICE_APPLE));
  for (const authenticate of [
    () => Promise.resolve(null),
    () => Promise.reject(new Error('jwt')),
    caller([], { userId: 'not-a-uuid' }),
  ]) {
    const handler = createAppleTokenHandler({ authenticate, apple });
    const response = await handler(post({ authorizationCode: CODE, clientId: CLIENT }));
    assertEquals(response.status, 401);
    assertEquals(await errorCode(response), 'NOT_AUTHENTICATED');
  }
  assertEquals(calls.length, 0);
});

Deno.test('only POST is accepted', async () => {
  const { apple } = await fakeApple(appleSays(ALICE_APPLE));
  const handler = createAppleTokenHandler({ authenticate: caller([]), apple });
  const response = await handler(post(null, 'GET'));
  assertEquals(response.status, 405);
  assertEquals(await errorCode(response), 'METHOD_NOT_ALLOWED');
});

Deno.test('a missing or malformed body is INVALID_INPUT', async () => {
  const { apple, calls } = await fakeApple(appleSays(ALICE_APPLE));
  const handler = createAppleTokenHandler({ authenticate: caller([]), apple });
  for (const body of [
    'not json',
    '[]',
    {},
    { authorizationCode: CODE },
    { clientId: CLIENT },
    { authorizationCode: 'short', clientId: CLIENT },
    { authorizationCode: 'has spaces in it', clientId: CLIENT },
    { authorizationCode: CODE, clientId: 'bad client id' },
    { authorizationCode: 'x'.repeat(5000), clientId: CLIENT },
  ]) {
    const response = await handler(post(body));
    assertEquals(response.status, 422, JSON.stringify(body).slice(0, 40));
    assertEquals(await errorCode(response), 'INVALID_INPUT');
  }
  assertEquals(calls.length, 0);
});

Deno.test('without the Apple secrets it is APPLE_NOT_CONFIGURED', async () => {
  const handler = createAppleTokenHandler({ authenticate: caller([]), apple: null });
  const response = await handler(post({ authorizationCode: CODE, clientId: CLIENT }));
  assertEquals(response.status, 503);
  assertEquals(await errorCode(response), 'APPLE_NOT_CONFIGURED');
});

Deno.test('Apple refusing the code is APPLE_EXCHANGE_FAILED and nothing is stored', async () => {
  const saved: AppleTokenRow[] = [];
  const { apple } = await fakeApple(() =>
    Response.json({ error: 'invalid_grant' }, { status: 400 }),
  );
  const handler = createAppleTokenHandler({ authenticate: caller(saved), apple });

  const response = await handler(post({ authorizationCode: CODE, clientId: CLIENT }));

  assertEquals(response.status, 502);
  assertEquals(await errorCode(response), 'APPLE_EXCHANGE_FAILED');
  assertEquals(saved, []);
});

Deno.test('a storage failure is SAVE_FAILED', async () => {
  const { apple } = await fakeApple(appleSays(ALICE_APPLE));
  const handler = createAppleTokenHandler({
    authenticate: caller([], { saveToken: () => Promise.reject(new Error('db')) }),
    apple,
  });
  const response = await handler(post({ authorizationCode: CODE, clientId: CLIENT }));
  assertEquals(response.status, 500);
  assertEquals(await errorCode(response), 'SAVE_FAILED');
});

// Android (6.1e, closes the D7 gap): Apple's page in the browser sheet, through Supabase. The app
// has no authorization code, but Supabase hands it Apple's refresh token, issued to the Services
// ID. The server checks with Apple that the token belongs to the caller before storing it.

const SERVICES = 'net.grow365.app.dev.signin';
const REFRESH = 'r0123456789abcdef.0.abcd.efgh';

function appleRefreshSays(sub: string) {
  return (_call: AppleCall) =>
    Response.json({ access_token: 'a.access', id_token: fakeIdToken({ sub }) });
}

Deno.test('stores an Android refresh token once Apple confirms it is the caller’s', async () => {
  const saved: AppleTokenRow[] = [];
  const { apple, calls } = await fakeApple(appleRefreshSays(ALICE_APPLE));
  const handler = createAppleTokenHandler({ authenticate: caller(saved), apple });

  const response = await handler(post({ refreshToken: REFRESH }));

  assertEquals(response.status, 200);
  assertEquals(await response.json(), { saved: true });
  assertEquals(
    calls.map((c) => [c.url, c.form.grant_type, c.form.client_id, c.form.refresh_token]),
    [['https://appleid.apple.com/auth/token', 'refresh_token', SERVICES, REFRESH]],
  );
  assertEquals(saved, [{ userId: ALICE, refreshToken: REFRESH, clientId: SERVICES }]);
});

Deno.test('refuses a refresh token from a different Apple ID than the caller’s', async () => {
  const saved: AppleTokenRow[] = [];
  const { apple } = await fakeApple(appleRefreshSays('009999.mallory'));
  const handler = createAppleTokenHandler({ authenticate: caller(saved), apple });

  const response = await handler(post({ refreshToken: REFRESH }));

  assertEquals(response.status, 403);
  assertEquals(await errorCode(response), 'NOT_ALLOWED');
  assertEquals(saved, []);
});

Deno.test(
  'refuses a refresh token from a caller without an Apple identity, before Apple',
  async () => {
    const saved: AppleTokenRow[] = [];
    const { apple, calls } = await fakeApple(appleRefreshSays(ALICE_APPLE));
    const handler = createAppleTokenHandler({
      authenticate: caller(saved, { appleUserId: null }),
      apple,
    });

    const response = await handler(post({ refreshToken: REFRESH }));

    assertEquals(response.status, 403);
    assertEquals(await errorCode(response), 'NOT_ALLOWED');
    assertEquals(calls, []);
    assertEquals(saved, []);
  },
);

Deno.test(
  'a refresh token without a valid session is NOT_AUTHENTICATED, Apple never called',
  async () => {
    const { apple, calls } = await fakeApple(appleRefreshSays(ALICE_APPLE));
    const handler = createAppleTokenHandler({ authenticate: () => Promise.resolve(null), apple });
    const response = await handler(post({ refreshToken: REFRESH }));
    assertEquals(response.status, 401);
    assertEquals(await errorCode(response), 'NOT_AUTHENTICATED');
    assertEquals(calls, []);
  },
);

Deno.test('without APPLE_SERVICES_ID a refresh token is APPLE_NOT_CONFIGURED', async () => {
  const saved: AppleTokenRow[] = [];
  const { apple, calls } = await fakeApple(
    appleRefreshSays(ALICE_APPLE),
    ['net.grow365.app.dev'],
    null,
  );
  const handler = createAppleTokenHandler({ authenticate: caller(saved), apple });

  const response = await handler(post({ refreshToken: REFRESH }));

  assertEquals(response.status, 503);
  assertEquals(await errorCode(response), 'APPLE_NOT_CONFIGURED');
  assertEquals(calls, []);
  assertEquals(saved, []);
});

Deno.test(
  'Apple refusing the refresh token is APPLE_EXCHANGE_FAILED and nothing is stored',
  async () => {
    const saved: AppleTokenRow[] = [];
    const { apple } = await fakeApple(() =>
      Response.json({ error: 'invalid_grant' }, { status: 400 }),
    );
    const handler = createAppleTokenHandler({ authenticate: caller(saved), apple });

    const response = await handler(post({ refreshToken: REFRESH }));

    assertEquals(response.status, 502);
    assertEquals(await errorCode(response), 'APPLE_EXCHANGE_FAILED');
    assertEquals(saved, []);
  },
);

Deno.test(
  'a body with both a code and a refresh token, or a malformed token, is INVALID_INPUT',
  async () => {
    const { apple, calls } = await fakeApple(appleRefreshSays(ALICE_APPLE));
    const handler = createAppleTokenHandler({ authenticate: caller([]), apple });
    for (const body of [
      { refreshToken: REFRESH, authorizationCode: CODE, clientId: CLIENT },
      { refreshToken: REFRESH, clientId: CLIENT },
      { refreshToken: '' },
      { refreshToken: null },
      { refreshToken: 'short' },
      { refreshToken: 'has spaces in it' },
      { refreshToken: 12345678 },
      { refreshToken: 'r'.repeat(2049) },
    ]) {
      const response = await handler(post(body));
      assertEquals(response.status, 422, JSON.stringify(body).slice(0, 60));
      assertEquals(await errorCode(response), 'INVALID_INPUT');
    }
    assertEquals(calls, []);
  },
);

Deno.test('the iPhone code path still works on a project without APPLE_SERVICES_ID', async () => {
  const saved: AppleTokenRow[] = [];
  const { apple } = await fakeApple(appleSays(ALICE_APPLE), ['net.grow365.app.dev'], null);
  const handler = createAppleTokenHandler({ authenticate: caller(saved), apple });

  const response = await handler(post({ authorizationCode: CODE, clientId: CLIENT }));

  assertEquals(response.status, 200);
  assertEquals(saved, [{ userId: ALICE, refreshToken: 'r.refresh', clientId: CLIENT }]);
});
