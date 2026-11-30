import { assertEquals } from 'jsr:@std/assert@1.0.13';

import { type Caller, createDeleteAccountHandler, type DeleteAuthUserResult } from './handler.ts';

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
) {
  return (): Promise<Caller> =>
    Promise.resolve({
      userId,
      removeAvatars: (id: string) => {
        rec.steps?.push(`avatars:${id}`);
        return removeAvatars(id);
      },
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
  const handler = createDeleteAccountHandler({ authenticate: callerFor(ALICE, rec) });

  const response = await handler(post());

  assertEquals(response.status, 200);
  assertEquals(await response.json(), { deleted: true });
  assertEquals(rec.deleted, [ALICE]);
});

Deno.test('only ever deletes the caller, whatever the request body names', async () => {
  const rec: Recorder = { deleted: [] };
  const handler = createDeleteAccountHandler({ authenticate: callerFor(ALICE, rec) });

  const response = await handler(post({ user_id: BOB, userId: BOB, id: BOB }));

  assertEquals(response.status, 200);
  assertEquals(rec.deleted, [ALICE]);
});

Deno.test('refuses callers without a valid session, and deletes nothing', async () => {
  const handler = createDeleteAccountHandler({ authenticate: () => Promise.resolve(null) });

  const response = await handler(post());

  assertEquals(response.status, 401);
  assertEquals(await errorCode(response), 'NOT_AUTHENTICATED');
});

Deno.test('refuses a caller whose id is not a UUID', async () => {
  const rec: Recorder = { deleted: [] };
  const handler = createDeleteAccountHandler({ authenticate: callerFor('not-a-uuid', rec) });

  const response = await handler(post());

  assertEquals(response.status, 401);
  assertEquals(rec.deleted, []);
});

Deno.test('only accepts POST', async () => {
  const rec: Recorder = { deleted: [] };
  const handler = createDeleteAccountHandler({ authenticate: callerFor(ALICE, rec) });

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
    authenticate: () =>
      Promise.resolve({
        userId: ALICE,
        removeAvatars: () => Promise.resolve(0),
        deleteAuthUser: () => Promise.reject(new Error('network down')),
      }),
  });

  const response = await handler(post());

  assertEquals(response.status, 500);
  assertEquals(await errorCode(response), 'DELETE_FAILED');
});

Deno.test('reports an authentication failure that throws as 401, not 500', async () => {
  const handler = createDeleteAccountHandler({
    authenticate: () => Promise.reject(new Error('JWKS fetch failed')),
  });

  const response = await handler(post());

  assertEquals(response.status, 401);
  assertEquals(await errorCode(response), 'NOT_AUTHENTICATED');
});

Deno.test('removes the caller’s avatar files before deleting the account (R10, 5.1)', async () => {
  const rec: Recorder = { deleted: [], steps: [] };
  const handler = createDeleteAccountHandler({ authenticate: callerFor(ALICE, rec) });

  const response = await handler(post({ user_id: BOB }));

  assertEquals(response.status, 200);
  assertEquals(rec.steps, [`avatars:${ALICE}`, `user:${ALICE}`]);
});

Deno.test('keeps the account when its avatar files cannot be removed', async () => {
  const rec: Recorder = { deleted: [], steps: [] };
  const failing = () => Promise.reject(new Error('storage down'));
  const handler = createDeleteAccountHandler({
    authenticate: callerFor(ALICE, rec, { error: null }, failing),
  });

  const response = await handler(post());

  assertEquals(response.status, 500);
  assertEquals(await errorCode(response), 'DELETE_FAILED');
  assertEquals(rec.deleted, [], 'the auth user is not deleted, so the person can try again');
  assertEquals(rec.steps, [`avatars:${ALICE}`]);
});
