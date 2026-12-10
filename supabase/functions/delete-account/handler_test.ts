import { assertEquals } from 'jsr:@std/assert@1.0.13';

import { fakeApple } from '../_shared/apple_fake.ts';
import {
  type Caller,
  createDeleteAccountHandler,
  type DeleteAuthUserResult,
  type StoredAppleToken,
} from './handler.ts';

// The handler is pure: the caller (from the verified JWT) and the Auth admin call are injected,
// so these tests need no network, keys or running stack. index.ts wires the real ones.

const ALICE = '00000000-0000-4000-8000-00000000a11c';
const BOB = '00000000-0000-4000-8000-000000000b0b';

/** What the handler did, in order: `avatars:<id>` then `user:<id>`. */
type Recorder = { deleted: string[]; steps?: string[] };

function callerFor(
  userId: string,
  rec: Recorder,
  result: DeleteAuthUserResult = { error: null },
  removeAvatars: (id: string) => Promise<unknown> = () => Promise.resolve(0),
  removeGroupImages: (id: string) => Promise<unknown> = () => Promise.resolve(0),
) {
  return (): Promise<Caller> =>
    Promise.resolve({
      userId,
      removeAvatars: (id: string) => {
        rec.steps?.push(`avatars:${id}`);
        return removeAvatars(id);
      },
      removeGroupImages: (id: string) => {
        rec.steps?.push(`group-images:${id}`);
        return removeGroupImages(id);
      },
      appleToken: () => Promise.resolve(null),
      deleteAuthUser: (id: string) => {
        rec.steps?.push(`user:${id}`);
        rec.deleted.push(id);
        return Promise.resolve(result);
      },
    });
}

function post(body?: unknown): Request {
  return new Request('http://localhost/functions/v1/delete-account', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer test.jwt.value' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function errorCode(response: Response): Promise<string> {
  const body = (await response.json()) as { error?: { code?: string } };
  return body.error?.code ?? '';
}

Deno.test('deletes the caller and reports success', async () => {
  const rec: Recorder = { deleted: [] };
  const handler = createDeleteAccountHandler({ apple: null, authenticate: callerFor(ALICE, rec) });

  const response = await handler(post());

  assertEquals(response.status, 200);
  assertEquals(await response.json(), { deleted: true });
  assertEquals(rec.deleted, [ALICE]);
});

Deno.test('only ever deletes the caller, whatever the request body names', async () => {
  const rec: Recorder = { deleted: [] };
  const handler = createDeleteAccountHandler({ apple: null, authenticate: callerFor(ALICE, rec) });

  const response = await handler(post({ user_id: BOB, userId: BOB, id: BOB }));

  assertEquals(response.status, 200);
  assertEquals(rec.deleted, [ALICE]);
});

Deno.test('refuses callers without a valid session, and deletes nothing', async () => {
  const handler = createDeleteAccountHandler({
    apple: null,
    authenticate: () => Promise.resolve(null),
  });

  const response = await handler(post());

  assertEquals(response.status, 401);
  assertEquals(await errorCode(response), 'NOT_AUTHENTICATED');
});

Deno.test('refuses a caller whose id is not a UUID', async () => {
  const rec: Recorder = { deleted: [] };
  const handler = createDeleteAccountHandler({
    apple: null,
    authenticate: callerFor('not-a-uuid', rec),
  });

  const response = await handler(post());

  assertEquals(response.status, 401);
  assertEquals(rec.deleted, []);
});

Deno.test('only accepts POST', async () => {
  const rec: Recorder = { deleted: [] };
  const handler = createDeleteAccountHandler({ apple: null, authenticate: callerFor(ALICE, rec) });

  for (const method of ['GET', 'PUT', 'DELETE', 'PATCH']) {
    const response = await handler(
      new Request('http://localhost/functions/v1/delete-account', { method }),
    );
    assertEquals(response.status, 405, method);
    assertEquals(await errorCode(response), 'METHOD_NOT_ALLOWED');
  }
  assertEquals(rec.deleted, []);
});

Deno.test('treats an already-deleted account as success, so a retry is safe', async () => {
  const rec: Recorder = { deleted: [] };
  const handler = createDeleteAccountHandler({
    apple: null,
    authenticate: callerFor(ALICE, rec, {
      error: { status: 404, code: 'user_not_found', message: 'User not found' },
    }),
  });

  const response = await handler(post());

  assertEquals(response.status, 200);
  assertEquals(await response.json(), { deleted: true });
});

Deno.test('reports a failed deletion without passing server text through', async () => {
  const rec: Recorder = { deleted: [] };
  const handler = createDeleteAccountHandler({
    apple: null,
    authenticate: callerFor(ALICE, rec, {
      error: { status: 500, code: 'unexpected_failure', message: 'db error for alice@test.local' },
    }),
  });

  const response = await handler(post());
  const text = await response.text();

  assertEquals(response.status, 500);
  assertEquals((JSON.parse(text) as { error: { code: string } }).error.code, 'DELETE_FAILED');
  assertEquals(text.includes('alice@test.local'), false);
});

Deno.test('reports a failed deletion when the admin call throws', async () => {
  const handler = createDeleteAccountHandler({
    apple: null,
    authenticate: () =>
      Promise.resolve({
        userId: ALICE,
        removeAvatars: () => Promise.resolve(0),
        removeGroupImages: () => Promise.resolve(0),
        appleToken: () => Promise.resolve(null),
        deleteAuthUser: () => Promise.reject(new Error('network down')),
      }),
  });

  const response = await handler(post());

  assertEquals(response.status, 500);
  assertEquals(await errorCode(response), 'DELETE_FAILED');
});

Deno.test('reports an authentication failure that throws as 401, not 500', async () => {
  const handler = createDeleteAccountHandler({
    apple: null,
    authenticate: () => Promise.reject(new Error('JWKS fetch failed')),
  });

  const response = await handler(post());

  assertEquals(response.status, 401);
  assertEquals(await errorCode(response), 'NOT_AUTHENTICATED');
});

Deno.test('removes the caller’s avatar files before deleting the account (R10, 5.1)', async () => {
  const rec: Recorder = { deleted: [], steps: [] };
  const handler = createDeleteAccountHandler({ apple: null, authenticate: callerFor(ALICE, rec) });

  const response = await handler(post({ user_id: BOB }));

  assertEquals(response.status, 200);
  assertEquals(rec.steps, [`avatars:${ALICE}`, `group-images:${ALICE}`, `user:${ALICE}`]);
});

Deno.test('keeps the account when its avatar files cannot be removed', async () => {
  const rec: Recorder = { deleted: [], steps: [] };
  const failing = () => Promise.reject(new Error('storage down'));
  const handler = createDeleteAccountHandler({
    apple: null,
    authenticate: callerFor(ALICE, rec, { error: null }, failing),
  });

  const response = await handler(post());

  assertEquals(response.status, 500);
  assertEquals(await errorCode(response), 'DELETE_FAILED');
  assertEquals(rec.deleted, [], 'the auth user is not deleted, so the person can try again');
  assertEquals(rec.steps, [`avatars:${ALICE}`]);
});

Deno.test('keeps the account when its groups’ pictures cannot be removed (R10, 6.1c)', async () => {
  const rec: Recorder = { deleted: [], steps: [] };
  const failing = () => Promise.reject(new Error('storage down'));
  const handler = createDeleteAccountHandler({
    apple: null,
    authenticate: callerFor(ALICE, rec, { error: null }, undefined, failing),
  });

  const response = await handler(post());

  assertEquals(response.status, 500);
  assertEquals(await errorCode(response), 'DELETE_FAILED');
  assertEquals(rec.deleted, [], 'the auth user is not deleted, so the person can try again');
  assertEquals(rec.steps, [`avatars:${ALICE}`, `group-images:${ALICE}`]);
});

// Sign in with Apple (task 6.1): the stored refresh token is revoked before the account goes.

function appleCaller(rec: Recorder, token: StoredAppleToken | null | Error) {
  return (): Promise<Caller> =>
    Promise.resolve({
      userId: ALICE,
      removeAvatars: (id: string) => {
        rec.steps?.push(`avatars:${id}`);
        return Promise.resolve(0);
      },
      removeGroupImages: (id: string) => {
        rec.steps?.push(`group-images:${id}`);
        return Promise.resolve(0);
      },
      appleToken: (id: string) => {
        rec.steps?.push(`apple-token:${id}`);
        return token instanceof Error ? Promise.reject(token) : Promise.resolve(token);
      },
      deleteAuthUser: (id: string) => {
        rec.steps?.push(`user:${id}`);
        rec.deleted.push(id);
        return Promise.resolve({ error: null });
      },
    });
}

const TOKEN: StoredAppleToken = { refreshToken: 'r.alice', clientId: 'net.grow365.app.dev' };

Deno.test('revokes the caller’s Apple token with Apple before deleting the account', async () => {
  const rec: Recorder = { deleted: [], steps: [] };
  const { apple, calls } = await fakeApple(() => new Response(null, { status: 200 }));
  const handler = createDeleteAccountHandler({ apple, authenticate: appleCaller(rec, TOKEN) });

  const response = await handler(post());

  assertEquals(response.status, 200);
  assertEquals(
    calls.map((c) => [c.url, c.form.token, c.form.client_id]),
    [['https://appleid.apple.com/auth/revoke', 'r.alice', 'net.grow365.app.dev']],
  );
  assertEquals(rec.steps, [
    `avatars:${ALICE}`,
    `group-images:${ALICE}`,
    `apple-token:${ALICE}`,
    `user:${ALICE}`,
  ]);
});

Deno.test(
  'revokes an Android Apple token with the Services ID it was issued to (6.1e)',
  async () => {
    const rec: Recorder = { deleted: [], steps: [] };
    const { apple, calls } = await fakeApple(() => new Response(null, { status: 200 }));
    const android: StoredAppleToken = {
      refreshToken: 'r.alice.android',
      clientId: 'net.grow365.app.dev.signin',
    };
    const handler = createDeleteAccountHandler({ apple, authenticate: appleCaller(rec, android) });

    const response = await handler(post());

    assertEquals(response.status, 200);
    assertEquals(
      calls.map((c) => [c.url, c.form.token, c.form.client_id]),
      [['https://appleid.apple.com/auth/revoke', 'r.alice.android', 'net.grow365.app.dev.signin']],
    );
    assertEquals(rec.steps?.at(-1), `user:${ALICE}`);
  },
);

Deno.test('an account without an Apple token is deleted without calling Apple', async () => {
  const rec: Recorder = { deleted: [], steps: [] };
  const { apple, calls } = await fakeApple(() => new Response(null, { status: 200 }));
  const handler = createDeleteAccountHandler({ apple, authenticate: appleCaller(rec, null) });

  const response = await handler(post());

  assertEquals(response.status, 200);
  assertEquals(calls.length, 0);
  assertEquals(rec.deleted, [ALICE]);
});

Deno.test(
  'keeps the account when Apple refuses the revoke, so the person can try again',
  async () => {
    const rec: Recorder = { deleted: [], steps: [] };
    const { apple } = await fakeApple(
      () => new Response('{"error":"invalid_client"}', { status: 400 }),
    );
    const handler = createDeleteAccountHandler({ apple, authenticate: appleCaller(rec, TOKEN) });

    const response = await handler(post());

    assertEquals(response.status, 500);
    assertEquals(await errorCode(response), 'DELETE_FAILED');
    assertEquals(rec.deleted, []);
  },
);

Deno.test('keeps the account when Apple can’t be reached', async () => {
  const rec: Recorder = { deleted: [] };
  const { apple } = await fakeApple(() => Promise.reject(new TypeError('network')));
  const handler = createDeleteAccountHandler({ apple, authenticate: appleCaller(rec, TOKEN) });

  const response = await handler(post());

  assertEquals(response.status, 500);
  assertEquals(await errorCode(response), 'DELETE_FAILED');
  assertEquals(rec.deleted, []);
});

Deno.test(
  'keeps an Apple account when the Apple secrets are missing (no silent skip)',
  async () => {
    const rec: Recorder = { deleted: [] };
    const handler = createDeleteAccountHandler({
      apple: null,
      authenticate: appleCaller(rec, TOKEN),
    });

    const response = await handler(post());

    assertEquals(response.status, 500);
    assertEquals(await errorCode(response), 'DELETE_FAILED');
    assertEquals(rec.deleted, []);
  },
);

Deno.test('keeps the account when the stored Apple token can’t be read', async () => {
  const rec: Recorder = { deleted: [] };
  const { apple, calls } = await fakeApple(() => new Response(null, { status: 200 }));
  const handler = createDeleteAccountHandler({
    apple,
    authenticate: appleCaller(rec, new Error('db down')),
  });

  const response = await handler(post());

  assertEquals(response.status, 500);
  assertEquals(await errorCode(response), 'DELETE_FAILED');
  assertEquals(calls.length, 0);
  assertEquals(rec.deleted, []);
});
