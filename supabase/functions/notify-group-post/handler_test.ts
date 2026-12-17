import { assertEquals } from 'jsr:@std/assert@1.0.13';

import {
  createNotifyGroupPostHandler,
  type DecidedReport,
  type GroupPost,
  type NotifyGroupPostDeps,
  type PendingTicket,
  RECEIPT_DELAY_MS,
  SECRET_HEADER,
  TICKET_MAX_AGE_MS,
} from './handler.ts';

// notify-group-post is pure (task 5.4): the database and fetch are injected, so these tests need
// no network, keys or running stack. index.ts wires the real ones.

const SECRET = 'test-push-secret';
const POST_ID = '00000000-0000-4000-8000-0000000000b1';
const GROUP_ID = '00000000-0000-4000-8000-0000000000c1';
const NOW = new Date('2026-12-01T09:00:00Z');
const POST: GroupPost = {
  id: POST_ID,
  groupId: GROUP_ID,
  authorId: 'bob',
  kind: 'question',
  tab: 'question',
  body: 'How do you pray through a psalm?',
  hidden: false,
  deleted: false,
};

// 6.1f: one "I did it" shared to two groups. amy is in both, cal only in the second.
const PRACTICE_ID = '00000000-0000-4000-8000-0000000000d1';
const GROUP_2 = '00000000-0000-4000-8000-0000000000c2';
const PRACTICE_POSTS: GroupPost[] = [
  {
    id: '00000000-0000-4000-8000-0000000000b2',
    groupId: GROUP_2,
    authorId: 'bob',
    kind: 'practice',
    tab: 'message',
    body: 'I called my sister.',
    hidden: false,
    deleted: false,
  },
  {
    id: '00000000-0000-4000-8000-0000000000b3',
    groupId: GROUP_ID,
    authorId: 'bob',
    kind: 'practice',
    tab: 'message',
    body: 'I called my sister.',
    hidden: false,
    deleted: false,
  },
];

// 6.1ab: reports a moderator decided. amy made two (one push), cal turned report updates off, dee
// reported something the moderator decided on as themselves (dee is that moderator), and bob's is
// still open.
const R = (n: number) => `00000000-0000-4000-8000-0000000000e${n}`;
// They were about a person and kept up, so nobody's post or picture was taken down.
const ABOUT = { targetType: 'user' as const, targetId: 'eve', outcome: 'kept' };
const REPORTS: DecidedReport[] = [
  { id: R(1), reporterId: 'amy', open: false, decidedBy: 'dee', ...ABOUT },
  { id: R(2), reporterId: 'amy', open: false, decidedBy: 'dee', ...ABOUT },
  { id: R(3), reporterId: 'cal', open: false, decidedBy: 'dee', ...ABOUT },
  { id: R(4), reporterId: 'dee', open: false, decidedBy: 'dee', ...ABOUT },
  { id: R(5), reporterId: 'bob', open: true, decidedBy: null, ...ABOUT, outcome: null },
];

// 6.1ae: things a moderator (dee) took down. amy and cal reported bob's question (POST); amy
// reported a reply by bob; amy reported the group's picture (owner bob, admins dee and fay).
const REPLY_ID = '00000000-0000-4000-8000-0000000000b9';
const REPLY: GroupPost = { ...POST, id: REPLY_ID, body: 'A reply', isReply: true };
const takenDown = (n: number, over: Partial<DecidedReport>): DecidedReport => ({
  id: `00000000-0000-4000-8000-0000000000f${n}`,
  reporterId: 'amy',
  open: false,
  decidedBy: 'dee',
  targetType: 'post',
  targetId: POST_ID,
  outcome: 'removed',
  ...over,
});
const POST_REMOVED_1 = takenDown(1, {});
const POST_REMOVED_2 = takenDown(2, { reporterId: 'cal' });
const REPLY_REMOVED = takenDown(3, { targetId: REPLY_ID });
const PICTURE_REMOVED = takenDown(4, {
  targetType: 'group',
  targetId: GROUP_ID,
  outcome: 'picture_removed',
});
const POST_KEPT = takenDown(5, { outcome: 'kept' });
const POST_DEALT_WITH = takenDown(6, { outcome: 'action_taken' });
const TAKEN_DOWN = [
  POST_REMOVED_1,
  POST_REMOVED_2,
  REPLY_REMOVED,
  PICTURE_REMOVED,
  POST_KEPT,
  POST_DEALT_WITH,
];

type World = {
  removed: string[];
  saved: PendingTicket[];
  deleted: string[];
  deletedBefore: Date[];
  logs: Record<string, unknown>[];
  sentBodies: unknown[];
};

function setup(
  overrides: Partial<NotifyGroupPostDeps> = {},
  expoTickets: (messages: { to: string }[]) => unknown[] = (m) =>
    m.map((x) => ({ status: 'ok', id: `ticket-${x.to}` })),
) {
  const world: World = {
    removed: [],
    saved: [],
    deleted: [],
    deletedBefore: [],
    logs: [],
    sentBodies: [],
  };
  const deps: NotifyGroupPostDeps = {
    secret: SECRET,
    accessToken: null,
    now: () => NOW,
    fetch: (url, init) => {
      const body = JSON.parse(String(init.body));
      world.sentBodies.push(body);
      if (url.endsWith('/send')) return Promise.resolve(Response.json({ data: expoTickets(body) }));
      return Promise.resolve(Response.json({ data: {} }));
    },
    getPost: (id) => Promise.resolve(id === POST_ID ? POST : id === REPLY_ID ? REPLY : null),
    getPracticePosts: (id) => Promise.resolve(id === PRACTICE_ID ? PRACTICE_POSTS : []),
    getGroupName: () => Promise.resolve('Morning Psalms'),
    getAuthorName: () => Promise.resolve('Bob'),
    getMembers: () =>
      Promise.resolve([
        { userId: 'bob', muted: false },
        { userId: 'amy', muted: false },
        { userId: 'cal', muted: true },
        { userId: 'dee', muted: false },
      ]),
    getPrefs: () =>
      Promise.resolve([
        { userId: 'dee', groupMessages: true, groupQuestions: false, groupPrayer: false },
      ]),
    getBlockersOf: () => Promise.resolve([]),
    getReports: (ids) =>
      Promise.resolve([...REPORTS, ...TAKEN_DOWN].filter((r) => ids.includes(r.id))),
    getGroupManagers: (id) => Promise.resolve(id === GROUP_ID ? ['bob', 'dee', 'fay'] : []),
    getReportUpdatesOff: (ids) => Promise.resolve(['cal'].filter((id) => ids.includes(id))),
    getTokens: (ids) =>
      Promise.resolve(
        [
          { userId: 'bob', token: 'T-bob', platform: 'android' as const },
          { userId: 'amy', token: 'T-amy', platform: 'ios' as const },
          { userId: 'cal', token: 'T-cal', platform: 'android' as const },
          { userId: 'dee', token: 'T-dee', platform: 'android' as const },
          { userId: 'fay', token: 'T-fay', platform: 'ios' as const },
        ].filter((t) => ids.includes(t.userId)),
      ),
    removeTokens: (tokens) => {
      world.removed.push(...tokens);
      return Promise.resolve();
    },
    savePending: (tickets) => {
      world.saved.push(...tickets);
      return Promise.resolve();
    },
    listPending: () => Promise.resolve([]),
    deletePending: (ids) => {
      world.deleted.push(...ids);
      return Promise.resolve();
    },
    deletePendingBefore: (before) => {
      world.deletedBefore.push(before);
      return Promise.resolve();
    },
    log: (line) => world.logs.push(line),
    ...overrides,
  };
  return { handler: createNotifyGroupPostHandler(deps), world };
}

function call(body: unknown, secret: string | null = SECRET, method = 'POST') {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (secret !== null) headers[SECRET_HEADER] = secret;
  return new Request('http://localhost/notify-group-post', {
    method,
    headers,
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });
}

async function json(response: Response) {
  return { status: response.status, body: await response.json() };
}

// Auth and input -------------------------------------------------------------------------------
Deno.test('refuses calls without the shared secret, or with the wrong one', async () => {
  const { handler, world } = setup();
  assertEquals((await handler(call({ post_id: POST_ID }, null))).status, 401);
  assertEquals((await handler(call({ post_id: POST_ID }, 'guess'))).status, 401);
  assertEquals(world.sentBodies, []);
});

Deno.test('refuses everything when no secret is configured', async () => {
  const { handler } = setup({ secret: '' });
  assertEquals((await handler(call({ post_id: POST_ID }, ''))).status, 401);
});

Deno.test('only POST, with a post id or the receipts flag', async () => {
  const { handler } = setup();
  assertEquals((await handler(call(null, SECRET, 'GET'))).status, 405);
  for (const body of [
    {},
    { post_id: 'nope' },
    { practice_id: 'nope' },
    [],
    'x',
    { check_receipts: 'yes' },
  ]) {
    const res = await json(await handler(call(body)));
    assertEquals(res.status, 422);
    assertEquals(res.body.error.code, 'INVALID_INPUT');
  }
});

// A new post ----------------------------------------------------------------------------------
Deno.test(
  'pushes a question to members who want questions, not the author, muted or opted out',
  async () => {
    const { handler, world } = setup();
    const res = await json(await handler(call({ post_id: POST_ID })));
    assertEquals(res, { status: 200, body: { sent: 1, failed: 0, removed: 0 } });
    const messages = world.sentBodies[0] as Record<string, unknown>[];
    assertEquals(
      messages.map((m) => m.to),
      ['T-amy'],
    );
    assertEquals(messages[0].title, 'Morning Psalms');
    assertEquals(messages[0].body, 'Bob: How do you pray through a psalm?');
    assertEquals(messages[0].channelId, 'group-questions');
    assertEquals(messages[0].data, {
      kind: 'group-post',
      groupId: GROUP_ID,
      postId: POST_ID,
      tab: 'question',
    });
    assertEquals(world.saved, [{ ticketId: 'ticket-T-amy', token: 'T-amy' }]);
  },
);

Deno.test(
  'pushes a prayer request to members who want prayer requests, on its channel',
  async () => {
    const { handler, world } = setup({
      getPost: () => Promise.resolve({ ...POST, kind: 'prayer', tab: 'prayer' }),
    });
    const res = await json(await handler(call({ post_id: POST_ID })));
    assertEquals(res.body, { sent: 1, failed: 0, removed: 0 });
    const messages = world.sentBodies[0] as Record<string, unknown>[];
    // dee turned prayer requests off; cal muted the group; bob wrote it.
    assertEquals(
      messages.map((m) => m.to),
      ['T-amy'],
    );
    assertEquals(messages[0].channelId, 'group-prayer');
    assertEquals((messages[0].data as { tab: string }).tab, 'prayer');
  },
);

Deno.test('skips people who blocked the author', async () => {
  const { handler } = setup({ getBlockersOf: () => Promise.resolve(['amy']) });
  const res = await json(await handler(call({ post_id: POST_ID })));
  assertEquals(res.body, { sent: 0, failed: 0, skipped: 'NO_RECIPIENTS' });
});

Deno.test('a hidden or deleted post sends nothing (R9)', async () => {
  for (const change of [{ hidden: true }, { deleted: true }]) {
    const { handler, world } = setup({ getPost: () => Promise.resolve({ ...POST, ...change }) });
    const res = await json(await handler(call({ post_id: POST_ID })));
    assertEquals(res.body, { sent: 0, failed: 0, skipped: 'NOT_VISIBLE' });
    assertEquals(world.sentBodies, []);
  }
});

Deno.test('a missing post is a 404', async () => {
  const { handler } = setup();
  const res = await json(await handler(call({ post_id: '00000000-0000-4000-8000-00000000ffff' })));
  assertEquals(res.status, 404);
  assertEquals(res.body.error.code, 'POST_NOT_FOUND');
});

Deno.test('a group with only the author tells nobody, without reading tokens', async () => {
  let tokensRead = false;
  const { handler } = setup({
    getMembers: () => Promise.resolve([{ userId: 'bob', muted: false }]),
    getTokens: () => {
      tokensRead = true;
      return Promise.resolve([]);
    },
  });
  const res = await json(await handler(call({ post_id: POST_ID })));
  assertEquals(res.body.skipped, 'NO_RECIPIENTS');
  assertEquals(tokensRead, false);
});

Deno.test('removes tokens Expo says are dead, keeps the rest for the receipts check', async () => {
  const { handler, world } = setup(
    { getPost: () => Promise.resolve({ ...POST, kind: 'message' }) },
    (messages) =>
      messages.map((m) =>
        m.to === 'T-dee'
          ? { status: 'error', details: { error: 'DeviceNotRegistered' } }
          : { status: 'ok', id: `ticket-${m.to}` },
      ),
  );
  const res = await json(await handler(call({ post_id: POST_ID })));
  assertEquals(res.body, { sent: 1, failed: 1, removed: 1 });
  assertEquals(world.removed, ['T-dee']);
  assertEquals(world.saved, [{ ticketId: 'ticket-T-amy', token: 'T-amy' }]);
});

Deno.test('other ticket errors keep the token', async () => {
  const { handler, world } = setup(
    { getPost: () => Promise.resolve({ ...POST, kind: 'message' }) },
    (messages) =>
      messages.map(() => ({ status: 'error', details: { error: 'MessageRateExceeded' } })),
  );
  const res = await json(await handler(call({ post_id: POST_ID })));
  assertEquals(res.status, 502);
  assertEquals(world.removed, []);
});

Deno.test(
  'a push-key failure is logged with its platform and Expo’s explanation, and the token is kept',
  async () => {
    const { handler, world } = setup(
      { getPost: () => Promise.resolve({ ...POST, kind: 'message' }) },
      (messages) =>
        messages.map((m) =>
          m.to === 'T-dee'
            ? {
                status: 'error',
                message: 'No FCM V1 key for net.grow365.app.preview',
                details: { error: 'InvalidCredentials' },
              }
            : { status: 'ok', id: `ticket-${m.to}` },
        ),
    );
    const res = await json(await handler(call({ post_id: POST_ID })));
    assertEquals(res.body, { sent: 1, failed: 1, removed: 0 });
    assertEquals(world.removed, []);
    assertEquals(world.logs, [
      {
        event: 'sent',
        sent: 1,
        failed: 1,
        removed: 0,
        errors: ['InvalidCredentials'],
        failures: [
          {
            error: 'InvalidCredentials',
            platform: 'android',
            phones: 1,
            detail: 'No FCM V1 key for net.grow365.app.preview',
          },
        ],
        sentTo: { ios: 1 },
      },
    ]);
  },
);

Deno.test('failures are grouped by error, platform and explanation', async () => {
  const { handler, world } = setup(
    {
      getPost: () => Promise.resolve({ ...POST, kind: 'message' }),
      getMembers: () =>
        Promise.resolve(['bob', 'amy', 'cal', 'dee'].map((userId) => ({ userId, muted: false }))),
      getPrefs: () => Promise.resolve([]),
    },
    (messages) =>
      messages.map((m) =>
        m.to === 'T-amy'
          ? { status: 'ok', id: 'ticket-amy' }
          : { status: 'error', message: 'Bad key', details: { error: 'InvalidCredentials' } },
      ),
  );
  await handler(call({ post_id: POST_ID }));
  assertEquals(world.logs[0].failures, [
    { error: 'InvalidCredentials', platform: 'android', phones: 2, detail: 'Bad key' },
  ]);
  assertEquals(world.logs[0].sentTo, { ios: 1 });
});

Deno.test('a failed lookup is a 500 and sends nothing', async () => {
  const { handler, world } = setup({ getMembers: () => Promise.reject(new Error('db down')) });
  const res = await json(await handler(call({ post_id: POST_ID })));
  assertEquals(res.status, 500);
  assertEquals(res.body.error.code, 'LOOKUP_FAILED');
  assertEquals(world.sentBodies, []);
});

Deno.test('logs counts and codes only: no tokens, names or text', async () => {
  const { handler, world } = setup();
  await handler(call({ post_id: POST_ID }));
  const logged = JSON.stringify(world.logs);
  for (const secret of ['T-amy', 'Bob', 'psalm', 'Morning Psalms', SECRET]) {
    assertEquals(logged.includes(secret), false, secret);
  }
});

// Receipts ---------------------------------------------------------------------------------------
Deno.test(
  'reads receipts of tickets older than 15 minutes, removes dead tokens, forgets the tickets',
  async () => {
    let asked: Date | null = null;
    const { handler, world } = setup({
      listPending: (before) => {
        asked = before;
        return Promise.resolve([
          { ticketId: 'k1', token: 'T-amy' },
          { ticketId: 'k2', token: 'T-dee' },
          { ticketId: 'k3', token: 'T-cal' },
        ]);
      },
      fetch: () =>
        Promise.resolve(
          Response.json({
            data: {
              k1: { status: 'ok' },
              k2: { status: 'error', details: { error: 'DeviceNotRegistered' } },
            },
          }),
        ),
    });
    const res = await json(await handler(call({ check_receipts: true })));
    assertEquals(res.body, { checked: 2, removed: 1 });
    assertEquals(asked, new Date(NOW.getTime() - RECEIPT_DELAY_MS));
    assertEquals(world.removed, ['T-dee']);
    // k3 has no receipt yet: kept for next time.
    assertEquals(world.deleted.sort(), ['k1', 'k2']);
    assertEquals(world.deletedBefore, [new Date(NOW.getTime() - TICKET_MAX_AGE_MS)]);
  },
);

Deno.test('receipt errors are logged by code and explanation, without tokens', async () => {
  const { handler, world } = setup({
    listPending: () =>
      Promise.resolve([
        { ticketId: 'k1', token: 'T-amy' },
        { ticketId: 'k2', token: 'T-dee' },
        { ticketId: 'k3', token: 'T-cal' },
      ]),
    fetch: () =>
      Promise.resolve(
        Response.json({
          data: {
            k1: { status: 'ok' },
            k2: {
              status: 'error',
              message: 'Key revoked',
              details: { error: 'InvalidCredentials' },
            },
            k3: {
              status: 'error',
              message: 'Key revoked',
              details: { error: 'InvalidCredentials' },
            },
          },
        }),
      ),
  });
  const res = await json(await handler(call({ check_receipts: true })));
  assertEquals(res.body, { checked: 3, removed: 0 });
  assertEquals(world.removed, []);
  assertEquals(world.logs, [
    {
      event: 'receipts',
      checked: 3,
      removed: 0,
      failures: [{ error: 'InvalidCredentials', phones: 2, detail: 'Key revoked' }],
    },
  ]);
  assertEquals(JSON.stringify(world.logs).includes('T-'), false);
});

Deno.test('nothing pending means nothing to do', async () => {
  const { handler, world } = setup();
  const res = await json(await handler(call({ check_receipts: true })));
  assertEquals(res.body, { checked: 0, removed: 0 });
  assertEquals(world.sentBodies, []);
});

// An "I did it" (6.1f, R13) ------------------------------------------------------------------------
function practiceWorld(overrides: Partial<NotifyGroupPostDeps> = {}) {
  return setup({
    getGroupName: (groupId) =>
      Promise.resolve(groupId === GROUP_ID ? 'Morning Psalms' : 'Evening Group'),
    getMembers: (groupId) =>
      Promise.resolve(
        groupId === GROUP_ID
          ? [
              { userId: 'bob', muted: false, notifyPractice: true },
              { userId: 'amy', muted: false, notifyPractice: true },
              { userId: 'dee', muted: false, notifyPractice: false },
            ]
          : [
              { userId: 'bob', muted: false, notifyPractice: true },
              { userId: 'amy', muted: false, notifyPractice: true },
              { userId: 'cal', muted: false, notifyPractice: true },
              { userId: 'dee', muted: false, notifyPractice: true },
            ],
      ),
    getPrefs: () =>
      Promise.resolve([
        {
          userId: 'dee',
          groupMessages: true,
          groupQuestions: false,
          groupPrayer: false,
          groupPractice: true,
        },
      ]),
    ...overrides,
  });
}

Deno.test(
  'an "I did it" shared to two groups reaches each person once, on its channel',
  async () => {
    const { handler, world } = practiceWorld();
    const res = await json(await handler(call({ practice_id: PRACTICE_ID })));
    assertEquals(res, { status: 200, body: { sent: 3, failed: 0, removed: 0 } });
    const messages = (world.sentBodies as Record<string, unknown>[][]).flat();
    // Groups go in id order: Morning Psalms (…c1) first, so amy hears from it; dee turned "I did it"
    // off there but not in the Evening Group, so she hears from that one, with cal.
    assertEquals(
      messages.map((m) => [m.to, m.title]),
      [
        ['T-amy', 'Morning Psalms'],
        ['T-cal', 'Evening Group'],
        ['T-dee', 'Evening Group'],
      ],
    );
    assertEquals(messages[0].body, 'Bob did it: I called my sister.');
    assertEquals(messages[0].channelId, 'group-practice');
    assertEquals(messages[0].data, {
      kind: 'group-post',
      groupId: GROUP_ID,
      postId: PRACTICE_POSTS[1].id,
      tab: 'message',
    });
    assertEquals((messages[1].data as { groupId: string }).groupId, GROUP_2);
  },
);

Deno.test('an "I did it" respects the person\'s switch and blocks', async () => {
  const { handler, world } = practiceWorld({
    getPrefs: () =>
      Promise.resolve([
        {
          userId: 'amy',
          groupMessages: true,
          groupQuestions: true,
          groupPrayer: true,
          groupPractice: false,
        },
      ]),
    getBlockersOf: () => Promise.resolve(['cal']),
  });
  const res = await json(await handler(call({ practice_id: PRACTICE_ID })));
  assertEquals(res.body, { sent: 1, failed: 0, removed: 0 });
  assertEquals(
    (world.sentBodies as Record<string, unknown>[][]).flat().map((m) => m.to),
    ['T-dee'],
  );
});

Deno.test('an "I did it" whose posts are all gone sends nothing', async () => {
  const { handler, world } = practiceWorld({
    getPracticePosts: () => Promise.resolve(PRACTICE_POSTS.map((p) => ({ ...p, deleted: true }))),
  });
  const res = await json(await handler(call({ practice_id: PRACTICE_ID })));
  assertEquals(res, { status: 200, body: { sent: 0, failed: 0, skipped: 'NOT_VISIBLE' } });
  assertEquals(world.sentBodies, []);
  const missing = await json(await handler(call({ practice_id: POST_ID })));
  assertEquals(missing.body, { sent: 0, failed: 0, skipped: 'NOT_VISIBLE' });
});

Deno.test('an "I did it" nobody wants to hear about sends nothing', async () => {
  const { handler } = practiceWorld({
    getBlockersOf: () => Promise.resolve(['amy', 'cal', 'dee']),
  });
  const res = await json(await handler(call({ practice_id: PRACTICE_ID })));
  assertEquals(res.body, { sent: 0, failed: 0, skipped: 'NO_RECIPIENTS' });
});

// Report decisions (6.1ab) ---------------------------------------------------------------------
Deno.test(
  'tells each reporter once that a moderator reviewed their report, and nothing more',
  async () => {
    const { handler, world } = setup();
    const res = await json(await handler(call({ report_ids: [R(1), R(2), R(3), R(4), R(5)] })));
    assertEquals(res, { status: 200, body: { sent: 1, failed: 0, removed: 0 } });
    const messages = world.sentBodies[0] as Record<string, unknown>[];
    // Not cal (report updates off), not dee (decided it), not bob (still open).
    assertEquals(
      messages.map((m) => m.to),
      ['T-amy'],
    );
    assertEquals(messages[0].title, 'A moderator reviewed your report');
    assertEquals(messages[0].body, 'Tap to see what was decided.');
    assertEquals(messages[0].data, { kind: 'report-decided' });
    assertEquals(messages[0].channelId, 'report-updates');
  },
);

Deno.test('a report decision with nobody to tell sends nothing', async () => {
  const { handler, world } = setup();
  const res = await json(await handler(call({ report_ids: [R(3), R(4), R(5)] })));
  assertEquals(res, { status: 200, body: { sent: 0, failed: 0, skipped: 'NO_RECIPIENTS' } });
  assertEquals(world.sentBodies, []);
});

Deno.test('report ids must be a non-empty list of at most 500 uuids', async () => {
  const { handler } = setup();
  const many = Array.from({ length: 501 }, () => R(1));
  for (const body of [
    { report_ids: [] },
    { report_ids: ['nope'] },
    { report_ids: R(1) },
    { report_ids: many },
  ]) {
    const res = await json(await handler(call(body)));
    assertEquals(res.status, 422);
    assertEquals(res.body.error.code, 'INVALID_INPUT');
  }
});

Deno.test('a failed report lookup answers 500 and logs no names', async () => {
  const { handler, world } = setup({ getReports: () => Promise.reject(new Error('down')) });
  const res = await json(await handler(call({ report_ids: [R(1)] })));
  assertEquals(res.status, 500);
  assertEquals(res.body.error.code, 'LOOKUP_FAILED');
  assertEquals(world.logs, [{ event: 'lookup_failed', step: 'reports' }]);
});

// Taken down (6.1ae) -------------------------------------------------------------------------------
type Msg = Record<string, unknown>;
const allMessages = (world: World) => (world.sentBodies as Msg[][]).flat();

Deno.test('a removed post tells its author once, and still tells the reporters', async () => {
  const { handler, world } = setup();
  const res = await json(
    await handler(call({ report_ids: [POST_REMOVED_1.id, POST_REMOVED_2.id] })),
  );
  assertEquals(res.status, 200);
  const messages = allMessages(world);
  const toBob = messages.filter((m) => m.to === 'T-bob');
  assertEquals(toBob.length, 1, 'two reports on one post: one push to its author');
  assertEquals(toBob[0].title, 'A moderator removed your post');
  assertEquals(toBob[0].body, 'It broke the community guidelines. Tap to see it.');
  assertEquals(toBob[0].data, {
    kind: 'group-post',
    groupId: GROUP_ID,
    postId: POST_ID,
    tab: 'question',
  });
  assertEquals(toBob[0].channelId, 'moderator-notices');
  // amy hears the usual report update; cal turned report updates off.
  assertEquals(
    messages.filter((m) => m.title === 'A moderator reviewed your report').map((m) => m.to),
    ['T-amy'],
  );
  assertEquals(res.body, { sent: 2, failed: 0, removed: 0 });
});

Deno.test('the author hears even with report updates off (always sent)', async () => {
  const { handler, world } = setup({
    getReportUpdatesOff: (ids) =>
      Promise.resolve(ids.filter((id) => ['amy', 'bob', 'cal'].includes(id))),
  });
  await handler(call({ report_ids: [POST_REMOVED_1.id] }));
  const messages = allMessages(world);
  assertEquals(
    messages.map((m) => m.to),
    ['T-bob'],
  );
  assertEquals(messages[0].title, 'A moderator removed your post');
});

Deno.test('a removed reply says "your reply" and points at the reply', async () => {
  const { handler, world } = setup();
  await handler(call({ report_ids: [REPLY_REMOVED.id] }));
  const toBob = allMessages(world).filter((m) => m.to === 'T-bob');
  assertEquals(toBob.length, 1);
  assertEquals(toBob[0].title, 'A moderator removed your reply');
  assertEquals((toBob[0].data as Msg).postId, REPLY_ID);
});

Deno.test(
  "no notice when kept, only dealt with, deleted, gone, or the moderator's own",
  async () => {
    const cases: [string, DecidedReport, Partial<NotifyGroupPostDeps>][] = [
      ['kept', POST_KEPT, {}],
      ['dealt with', POST_DEALT_WITH, {}],
      ['deleted', POST_REMOVED_1, { getPost: () => Promise.resolve({ ...POST, deleted: true }) }],
      ['gone', POST_REMOVED_1, { getPost: () => Promise.resolve(null) }],
      [
        'own post',
        POST_REMOVED_1,
        { getReports: () => Promise.resolve([{ ...POST_REMOVED_1, decidedBy: 'bob' }]) },
      ],
    ];
    for (const [label, report, over] of cases) {
      const { handler, world } = setup(over);
      await handler(call({ report_ids: [report.id] }));
      assertEquals(
        allMessages(world).filter((m) => m.channelId === 'moderator-notices'),
        [],
        label,
      );
    }
  },
);

Deno.test(
  'a removed group picture tells the owner and admins, not the deciding moderator',
  async () => {
    const { handler, world } = setup();
    await handler(call({ report_ids: [PICTURE_REMOVED.id] }));
    const notices = allMessages(world).filter((m) => m.channelId === 'moderator-notices');
    // bob owns it, fay is an admin; dee is an admin too but made the decision.
    assertEquals(notices.map((m) => m.to).sort(), ['T-bob', 'T-fay']);
    assertEquals(notices[0].title, 'A moderator removed your group’s picture');
    assertEquals(
      notices[0].body,
      'The picture of Morning Psalms broke the community guidelines. Tap to open the group.',
    );
    assertEquals(notices[0].data, { kind: 'group-post', groupId: GROUP_ID });
  },
);

Deno.test('a failed group lookup answers 500 and logs no names', async () => {
  const { handler, world } = setup({
    getGroupManagers: () => Promise.reject(new Error('down')),
  });
  const res = await json(await handler(call({ report_ids: [PICTURE_REMOVED.id] })));
  assertEquals(res.status, 500);
  assertEquals(world.logs, [{ event: 'lookup_failed', step: 'reports' }]);
});
