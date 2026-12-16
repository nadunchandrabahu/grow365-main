import { assertEquals } from 'jsr:@std/assert@1.0.13';

import type { DeletionSteps } from '../_shared/accountDeletion.ts';
import type { Email } from '../_shared/brevo.ts';
import {
  BATCH,
  createPurgeHandler,
  type DueReminder,
  type PurgeDeps,
  SECRET_HEADER,
} from './handler.ts';

// 6.1aa: the daily job deletes closed accounts whose 30 days are up and reminds those with a week
// left. The deps are fakes, so these tests need no network, keys or running stack.

const ANN = '00000000-0000-4000-8000-0000000000a1';
const BEN = '00000000-0000-4000-8000-0000000000b1';
const CY = '00000000-0000-4000-8000-0000000000c1';
const NOW = new Date('2027-01-14T03:41:00Z');

type World = {
  steps: string[];
  sent: { to: string; subject: string }[];
  marked: string[];
  logs: Record<string, unknown>[];
  asked: { limit?: number; until?: string };
};

function fakeSteps(world: World, failFor: string[] = []): DeletionSteps {
  return {
    removeAvatars: (id) => {
      world.steps.push(`avatars:${id}`);
      return failFor.includes(id) ? Promise.reject(new Error('storage down')) : Promise.resolve(0);
    },
    removeGroupImages: (id) => {
      world.steps.push(`group-images:${id}`);
      return Promise.resolve(0);
    },
    appleToken: () => Promise.resolve(null),
    deleteAuthUser: (id) => {
      world.steps.push(`user:${id}`);
      return Promise.resolve({ error: null });
    },
  };
}

function deps(world: World, over: Partial<PurgeDeps> = {}): PurgeDeps {
  return {
    secret: 'test-secret',
    now: () => NOW,
    dueForDeletion: (_now, limit) => {
      world.asked.limit = limit;
      return Promise.resolve([ANN]);
    },
    dueForReminder: (_now, until) => {
      world.asked.until = until.toISOString();
      const due: DueReminder[] = [
        { userId: BEN, deleteAfter: '2027-01-20T11:30:00Z', timeZone: 'Pacific/Kiritimati' },
      ];
      return Promise.resolve(due);
    },
    markReminded: (id) => {
      world.marked.push(id);
      return Promise.resolve();
    },
    email: (id) => Promise.resolve(`${id.slice(-2)}@test.local`),
    steps: fakeSteps(world),
    apple: null,
    send: (to: string, email: Email) => {
      world.sent.push({ to, subject: email.subject });
      return Promise.resolve({ ok: true, status: 201 });
    },
    log: (line) => world.logs.push(line),
    ...over,
  };
}

function world(): World {
  return { steps: [], sent: [], marked: [], logs: [], asked: {} };
}

function call(secret: string | null = 'test-secret', method = 'POST'): Request {
  const headers = new Headers({ 'content-type': 'application/json' });
  if (secret !== null) headers.set(SECRET_HEADER, secret);
  return new Request('http://localhost/functions/v1/purge-closed-accounts', {
    method,
    headers,
    body: method === 'POST' ? '{}' : undefined,
  });
}

async function code(response: Response): Promise<string> {
  return ((await response.json()) as { error?: { code?: string } }).error?.code ?? '';
}

Deno.test('refuses a call without the right secret, and does nothing', async () => {
  for (const secret of [null, '', 'wrong']) {
    const w = world();
    const response = await createPurgeHandler(deps(w))(call(secret));
    assertEquals(response.status, 401);
    assertEquals(await code(response), 'BAD_SECRET');
    assertEquals(w.steps, []);
    assertEquals(w.sent, []);
  }
});

Deno.test('refuses every call when no secret is configured', async () => {
  const w = world();
  const response = await createPurgeHandler(deps(w, { secret: '' }))(call(''));
  assertEquals(response.status, 401);
  assertEquals(w.steps, []);
});

Deno.test('only accepts POST', async () => {
  const w = world();
  const response = await createPurgeHandler(deps(w))(call('test-secret', 'GET'));
  assertEquals(response.status, 405);
  assertEquals(w.steps, []);
});

Deno.test(
  'deletes the accounts that are due, then confirms by email; reminds the week-left ones',
  async () => {
    const w = world();
    const response = await createPurgeHandler(deps(w))(call());

    assertEquals(response.status, 200);
    assertEquals(await response.json(), {
      deleted: 1,
      failed: 0,
      confirmed: 1,
      reminded: 1,
      remindFailed: 0,
    });
    assertEquals(w.steps, [`avatars:${ANN}`, `group-images:${ANN}`, `user:${ANN}`]);
    assertEquals(w.sent, [
      { to: 'a1@test.local', subject: 'Your Grow365 account has been deleted' },
      // 11:30 UTC on 20 January is 21 January in Kiritimati: the date is the person's.
      { to: 'b1@test.local', subject: 'Your Grow365 account will be deleted on 21 January 2027' },
    ]);
    assertEquals(w.marked, [BEN]);
    assertEquals(w.asked, { limit: BATCH, until: '2027-01-21T03:41:00.000Z' });
  },
);

Deno.test('one failed deletion keeps that account and carries on with the rest', async () => {
  const w = world();
  const handler = createPurgeHandler(
    deps(w, {
      dueForDeletion: () => Promise.resolve([ANN, CY]),
      steps: fakeSteps(w, [ANN]),
    }),
  );

  const response = await handler(call());
  const body = (await response.json()) as { deleted: number; failed: number; confirmed: number };

  assertEquals(response.status, 200);
  assertEquals([body.deleted, body.failed, body.confirmed], [1, 1, 1]);
  assertEquals(w.steps.includes(`user:${ANN}`), false, 'Ann is kept, to be tried again tomorrow');
  assertEquals(w.steps.includes(`user:${CY}`), true);
  assertEquals(w.sent.map((m) => m.to).includes('a1@test.local'), false, 'no confirmation for Ann');
  assertEquals(w.logs.find((l) => l.event === 'delete_failed')?.code, 'AVATAR_REMOVAL_FAILED');
});

Deno.test('a reminder that fails to send is not marked, so it is tried the next day', async () => {
  const w = world();
  const handler = createPurgeHandler(
    deps(w, {
      dueForDeletion: () => Promise.resolve([]),
      send: () => Promise.resolve({ ok: false, status: 500 }),
    }),
  );

  const body = (await (await handler(call())).json()) as { reminded: number; remindFailed: number };

  assertEquals([body.reminded, body.remindFailed], [0, 1]);
  assertEquals(w.marked, []);
});

Deno.test(
  'someone without an address is marked reminded, so the job stops looking at them',
  async () => {
    const w = world();
    const handler = createPurgeHandler(
      deps(w, { dueForDeletion: () => Promise.resolve([]), email: () => Promise.resolve(null) }),
    );

    const body = (await (await handler(call())).json()) as { reminded: number };

    assertEquals(body.reminded, 1);
    assertEquals(w.sent, []);
    assertEquals(w.marked, [BEN]);
  },
);

Deno.test(
  'without email set up it still deletes, and leaves reminders for when it is',
  async () => {
    const w = world();
    let askedForReminders = false;
    const handler = createPurgeHandler(
      deps(w, {
        send: null,
        dueForReminder: () => {
          askedForReminders = true;
          return Promise.resolve([]);
        },
      }),
    );

    const body = (await (await handler(call())).json()) as { deleted: number; confirmed: number };

    assertEquals([body.deleted, body.confirmed], [1, 0]);
    assertEquals(w.steps.at(-1), `user:${ANN}`);
    assertEquals(askedForReminders, false);
    assertEquals(w.marked, []);
  },
);

Deno.test('a failed lookup of due accounts is 500 LOOKUP_FAILED, deleting nothing', async () => {
  const w = world();
  const handler = createPurgeHandler(
    deps(w, { dueForDeletion: () => Promise.reject(new Error('db down')) }),
  );

  const response = await handler(call());

  assertEquals(response.status, 500);
  assertEquals(await code(response), 'LOOKUP_FAILED');
  assertEquals(w.steps, []);
});

Deno.test('the log lines and the answer carry no ids or addresses', async () => {
  const w = world();
  const response = await createPurgeHandler(deps(w))(call());
  const text = JSON.stringify(w.logs) + (await response.text());
  for (const secret of [ANN, BEN, 'a1@test.local', 'b1@test.local']) {
    assertEquals(text.includes(secret), false, secret);
  }
});
