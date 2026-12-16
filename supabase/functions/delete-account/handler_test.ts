import { assertEquals } from 'jsr:@std/assert@1.0.13';

import { fakeApple } from '../_shared/apple_fake.ts';
import {
  type Caller,
  CloseError,
  createDeleteAccountHandler,
  type DeleteAuthUserResult,
  type StoredAppleToken,
} from './handler.ts';

// The handler is pure: the caller (from the verified JWT) and the Auth admin call are injected,
// so these tests need no network, keys or running stack. index.ts wires the real ones.

const ALICE = '00000000-0000-4000-8000-00000000a11c';
const BOB = '00000000-0000-4000-8000-000000000b0b';

/** The 6.1aa parts of a caller, for tests about deleting now: they must not be called. */
const OPEN_ACCOUNT = {
  closeAccount: () => Promise.reject(new Error('closeAccount must not be called')),
  signOutEverywhere: () => Promise.reject(new Error('signOutEverywhere must not be called')),
  contact: () => Promise.resolve({ email: null, timeZone: 'UTC' }),
};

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
      ...OPEN_ACCOUNT,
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
  const handler = createDeleteAccountHandler({
    send: null,
    apple: null,
    authenticate: callerFor(ALICE, rec),
  });

  const response = await handler(post());

  assertEquals(response.status, 200);
  assertEquals(await response.json(), { deleted: true });
  assertEquals(rec.deleted, [ALICE]);
});

Deno.test('only ever deletes the caller, whatever the request body names', async () => {
  const rec: Recorder = { deleted: [] };
  const handler = createDeleteAccountHandler({
    send: null,
    apple: null,
    authenticate: callerFor(ALICE, rec),
  });

  const response = await handler(post({ user_id: BOB, userId: BOB, id: BOB }));

  assertEquals(response.status, 200);
  assertEquals(rec.deleted, [ALICE]);
});

Deno.test('refuses callers without a valid session, and deletes nothing', async () => {
  const handler = createDeleteAccountHandler({
    send: null,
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
    send: null,
    apple: null,
    authenticate: callerFor('not-a-uuid', rec),
  });

  const response = await handler(post());

  assertEquals(response.status, 401);
  assertEquals(rec.deleted, []);
});

Deno.test('only accepts POST', async () => {
  const rec: Recorder = { deleted: [] };
  const handler = createDeleteAccountHandler({
    send: null,
    apple: null,
    authenticate: callerFor(ALICE, rec),
  });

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
    send: null,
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
    send: null,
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
    send: null,
    apple: null,
    authenticate: () =>
      Promise.resolve({
        userId: ALICE,
        ...OPEN_ACCOUNT,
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
    send: null,
    apple: null,
    authenticate: () => Promise.reject(new Error('JWKS fetch failed')),
  });

  const response = await handler(post());

  assertEquals(response.status, 401);
  assertEquals(await errorCode(response), 'NOT_AUTHENTICATED');
});

Deno.test('removes the caller’s avatar files before deleting the account (R10, 5.1)', async () => {
  const rec: Recorder = { deleted: [], steps: [] };
  const handler = createDeleteAccountHandler({
    send: null,
    apple: null,
    authenticate: callerFor(ALICE, rec),
  });

  const response = await handler(post({ user_id: BOB }));

  assertEquals(response.status, 200);
  assertEquals(rec.steps, [`avatars:${ALICE}`, `group-images:${ALICE}`, `user:${ALICE}`]);
});

Deno.test('keeps the account when its avatar files cannot be removed', async () => {
  const rec: Recorder = { deleted: [], steps: [] };
  const failing = () => Promise.reject(new Error('storage down'));
  const handler = createDeleteAccountHandler({
    send: null,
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
    send: null,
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
      ...OPEN_ACCOUNT,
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
  const handler = createDeleteAccountHandler({
    send: null,
    apple,
    authenticate: appleCaller(rec, TOKEN),
  });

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
    const handler = createDeleteAccountHandler({
      send: null,
      apple,
      authenticate: appleCaller(rec, android),
    });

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
  const handler = createDeleteAccountHandler({
    send: null,
    apple,
    authenticate: appleCaller(rec, null),
  });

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
    const handler = createDeleteAccountHandler({
      send: null,
      apple,
      authenticate: appleCaller(rec, TOKEN),
    });

    const response = await handler(post());

    assertEquals(response.status, 500);
    assertEquals(await errorCode(response), 'DELETE_FAILED');
    assertEquals(rec.deleted, []);
  },
);

Deno.test('keeps the account when Apple can’t be reached', async () => {
  const rec: Recorder = { deleted: [] };
  const { apple } = await fakeApple(() => Promise.reject(new TypeError('network')));
  const handler = createDeleteAccountHandler({
    send: null,
    apple,
    authenticate: appleCaller(rec, TOKEN),
  });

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
      send: null,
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
    send: null,
    apple,
    authenticate: appleCaller(rec, new Error('db down')),
  });

  const response = await handler(post());

  assertEquals(response.status, 500);
  assertEquals(await errorCode(response), 'DELETE_FAILED');
  assertEquals(calls.length, 0);
  assertEquals(rec.deleted, []);
});

// 6.1aa: Close my account, and the emails --------------------------------------------------------

type Sent = { to: string; subject: string; text: string };

function closingCaller(
  rec: Recorder & { closed?: number; signedOut?: number },
  opts: {
    close?: () => Promise<string>;
    signOut?: () => Promise<unknown>;
    contact?: () => Promise<{ email: string | null; timeZone: string }>;
  } = {},
) {
  return (): Promise<Caller> =>
    Promise.resolve({
      userId: ALICE,
      removeAvatars: () => Promise.resolve(0),
      removeGroupImages: () => Promise.resolve(0),
      appleToken: () => Promise.resolve(null),
      deleteAuthUser: (id: string) => {
        rec.steps?.push(`user:${id}`);
        rec.deleted.push(id);
        return Promise.resolve({ error: null });
      },
      closeAccount: () => {
        rec.steps?.push('close');
        rec.closed = (rec.closed ?? 0) + 1;
        return (opts.close ?? (() => Promise.resolve('2027-01-14T11:30:00.000Z')))();
      },
      signOutEverywhere: () => {
        rec.steps?.push('sign-out');
        rec.signedOut = (rec.signedOut ?? 0) + 1;
        return (opts.signOut ?? (() => Promise.resolve()))();
      },
      contact:
        opts.contact ??
        (() => Promise.resolve({ email: 'alice@test.local', timeZone: 'Pacific/Kiritimati' })),
    });
}

function mailbox(ok = true) {
  const sent: Sent[] = [];
  const send = (to: string, email: { subject: string; text: string }) => {
    sent.push({ to, subject: email.subject, text: email.text });
    return Promise.resolve({ ok, status: ok ? 201 : 500 });
  };
  return { sent, send };
}

Deno.test(
  'close: closes the caller, emails the date, signs out everywhere, deletes nothing',
  async () => {
    const rec: Recorder & { closed?: number } = { deleted: [], steps: [] };
    const { sent, send } = mailbox();
    const handler = createDeleteAccountHandler({
      send,
      apple: null,
      authenticate: closingCaller(rec),
    });

    const response = await handler(post({ mode: 'close', user_id: BOB }));

    assertEquals(response.status, 200);
    assertEquals(await response.json(), { closed: true, deleteAfter: '2027-01-14T11:30:00.000Z' });
    assertEquals(rec.steps, ['close', 'sign-out']);
    assertEquals(rec.deleted, []);
    assertEquals(sent.length, 1);
    assertEquals(sent[0].to, 'alice@test.local');
    assertEquals(sent[0].subject, 'Your Grow365 account is closed');
    // 11:30 UTC on 14 January is 15 January in Kiritimati: the date is the person's.
    assertEquals(sent[0].text.includes('on 15 January 2027.'), true);
  },
);

Deno.test('close: an account that is already closed is 409 ACCOUNT_CLOSED, no email', async () => {
  const rec: Recorder & { signedOut?: number } = { deleted: [], steps: [] };
  const { sent, send } = mailbox();
  const handler = createDeleteAccountHandler({
    send,
    apple: null,
    authenticate: closingCaller(rec, {
      close: () => Promise.reject(new CloseError('ACCOUNT_CLOSED')),
    }),
  });

  const response = await handler(post({ mode: 'close' }));

  assertEquals(response.status, 409);
  assertEquals(await errorCode(response), 'ACCOUNT_CLOSED');
  assertEquals(sent, []);
  assertEquals(rec.signedOut ?? 0, 0);
});

Deno.test('close: a failure to close is 500 CLOSE_FAILED, without server text', async () => {
  const rec: Recorder = { deleted: [], steps: [] };
  const handler = createDeleteAccountHandler({
    send: null,
    apple: null,
    authenticate: closingCaller(rec, {
      close: () => Promise.reject(new Error('db error for alice@test.local')),
    }),
  });

  const response = await handler(post({ mode: 'close' }));
  const text = await response.text();

  assertEquals(response.status, 500);
  assertEquals((JSON.parse(text) as { error: { code: string } }).error.code, 'CLOSE_FAILED');
  assertEquals(text.includes('alice@test.local'), false);
  assertEquals(rec.deleted, []);
});

Deno.test('close: a failed email, no address or a failed sign-out still closes', async () => {
  for (const variant of [
    'send fails',
    'no address',
    'contact fails',
    'sign-out fails',
    'no email set up',
  ]) {
    const rec: Recorder = { deleted: [], steps: [] };
    const { send } = mailbox(variant !== 'send fails');
    const handler = createDeleteAccountHandler({
      send: variant === 'no email set up' ? null : send,
      apple: null,
      authenticate: closingCaller(rec, {
        contact:
          variant === 'no address'
            ? () => Promise.resolve({ email: null, timeZone: 'UTC' })
            : variant === 'contact fails'
              ? () => Promise.reject(new Error('db down'))
              : undefined,
        signOut:
          variant === 'sign-out fails' ? () => Promise.reject(new Error('auth down')) : undefined,
      }),
    });

    const response = await handler(post({ mode: 'close' }));

    assertEquals(response.status, 200, variant);
    assertEquals(((await response.json()) as { closed: boolean }).closed, true, variant);
  }
});

Deno.test('now: deletes, then emails a confirmation to the address read before', async () => {
  const rec: Recorder = { deleted: [], steps: [] };
  const { sent, send } = mailbox();
  const handler = createDeleteAccountHandler({
    send,
    apple: null,
    authenticate: closingCaller(rec),
  });

  const response = await handler(post({ mode: 'now' }));

  assertEquals(response.status, 200);
  assertEquals(await response.json(), { deleted: true });
  assertEquals(rec.deleted, [ALICE]);
  assertEquals(rec.steps?.includes('close'), false);
  assertEquals(
    sent.map((m) => [m.to, m.subject]),
    [['alice@test.local', 'Your Grow365 account has been deleted']],
  );
});

Deno.test('now: no confirmation email when the deletion fails', async () => {
  const rec: Recorder = { deleted: [] };
  const { sent, send } = mailbox();
  const handler = createDeleteAccountHandler({
    send,
    apple: null,
    authenticate: () =>
      closingCaller(rec)().then((caller) => ({
        ...caller,
        removeAvatars: () => Promise.reject(new Error('storage down')),
      })),
  });

  const response = await handler(post({ mode: 'now' }));

  assertEquals(response.status, 500);
  assertEquals(await errorCode(response), 'DELETE_FAILED');
  assertEquals(sent, []);
});

Deno.test(
  'an unknown mode or a body that isn’t JSON is 400 INVALID_INPUT, and nothing happens',
  async () => {
    for (const body of [{ mode: 'later' }, { mode: 1 }, [1], 'not json']) {
      const rec: Recorder & { closed?: number } = { deleted: [] };
      const handler = createDeleteAccountHandler({
        send: null,
        apple: null,
        authenticate: closingCaller(rec),
      });
      const request = new Request('http://localhost/functions/v1/delete-account', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer test.jwt.value' },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      });

      const response = await handler(request);

      assertEquals(response.status, 400, JSON.stringify(body));
      assertEquals(await errorCode(response), 'INVALID_INPUT');
      assertEquals(rec.deleted, []);
      assertEquals(rec.closed ?? 0, 0);
    }
  },
);
