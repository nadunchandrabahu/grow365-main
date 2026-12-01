import { assertEquals } from 'jsr:@std/assert@1.0.13';

import { chunks, EXPO_RECEIPTS_URL, EXPO_SEND_URL, readReceipts, sendPushes } from './expo.ts';
import type { PushContent } from './message.ts';

// The Expo Push API calls (task 5.4), with fetch injected: batches of 100, tickets matched to
// tokens in order, failures kept as errors, receipts read by id.

const CONTENT: PushContent = {
  title: 'Morning Psalms',
  body: 'Bob: Hello',
  data: { kind: 'group-post', groupId: 'g', postId: 'p', tab: 'message' },
  channelId: 'group-messages',
};
const token = (n: number) => `ExponentPushToken[t${String(n).padStart(8, '0')}]`;

type Call = { url: string; init: RequestInit; body: unknown };

function fakeFetch(answer: (body: unknown, call: number) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url, init, body });
    return await answer(body, calls.length);
  };
  return { fn, calls };
}

Deno.test('chunks splits into batches of the given size', () => {
  assertEquals(chunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assertEquals(chunks([], 100), []);
});

Deno.test(
  'sends 100 per request, on the right channel, and matches tickets to tokens',
  async () => {
    const tokens = Array.from({ length: 250 }, (_, i) => token(i));
    const { fn, calls } = fakeFetch((body) =>
      Response.json({ data: (body as unknown[]).map((_, i) => ({ status: 'ok', id: `id-${i}` })) }),
    );
    const results = await sendPushes(fn, tokens, CONTENT, null);

    assertEquals(
      calls.map((c) => (c.body as unknown[]).length),
      [100, 100, 50],
    );
    assertEquals(calls[0].url, EXPO_SEND_URL);
    assertEquals((calls[0].body as Record<string, unknown>[])[0], {
      to: token(0),
      title: 'Morning Psalms',
      body: 'Bob: Hello',
      data: { kind: 'group-post', groupId: 'g', postId: 'p', tab: 'message' },
      channelId: 'group-messages',
      sound: 'default',
      priority: 'high',
    });
    assertEquals(results.length, 250);
    assertEquals(results[101], { token: token(101), ticket: { status: 'ok', id: 'id-1' } });
  },
);

Deno.test('a ticket error names the reason (DeviceNotRegistered)', async () => {
  const { fn } = fakeFetch(() =>
    Response.json({
      data: [
        { status: 'ok', id: 'a' },
        { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } },
      ],
    }),
  );
  const results = await sendPushes(fn, [token(1), token(2)], CONTENT, null);
  assertEquals(results[1].ticket, { status: 'error', error: 'DeviceNotRegistered' });
});

Deno.test(
  'a failed request marks its batch RequestFailed and the next batch still goes',
  async () => {
    const tokens = Array.from({ length: 150 }, (_, i) => token(i));
    const { fn } = fakeFetch((body, call) =>
      call === 1
        ? new Response('busy', { status: 503 })
        : Response.json({ data: (body as unknown[]).map(() => ({ status: 'ok', id: 'x' })) }),
    );
    const results = await sendPushes(fn, tokens, CONTENT, null);
    assertEquals(results[0].ticket, { status: 'error', error: 'RequestFailed' });
    assertEquals(results[120].ticket.status, 'ok');
  },
);

Deno.test('a network failure is a RequestFailed, not a crash', async () => {
  const results = await sendPushes(
    () => Promise.reject(new Error('down')),
    [token(1)],
    CONTENT,
    null,
  );
  assertEquals(results, [{ token: token(1), ticket: { status: 'error', error: 'RequestFailed' } }]);
});

Deno.test('the Expo access token goes in the Authorization header only when set', async () => {
  const { fn, calls } = fakeFetch(() => Response.json({ data: [{ status: 'ok', id: 'a' }] }));
  await sendPushes(fn, [token(1)], CONTENT, 'expo-access-token');
  await sendPushes(fn, [token(1)], CONTENT, null);
  const headers = calls.map((c) => c.init.headers as Record<string, string>);
  assertEquals(headers[0].authorization, 'Bearer expo-access-token');
  assertEquals(headers[1].authorization, undefined);
});

Deno.test('reads receipts by id, 1,000 per request, keeping each error reason', async () => {
  const ids = Array.from({ length: 1001 }, (_, i) => `id-${i}`);
  const { fn, calls } = fakeFetch((body) => {
    const asked = (body as { ids: string[] }).ids;
    const data: Record<string, unknown> = {};
    for (const id of asked) {
      data[id] =
        id === 'id-5'
          ? { status: 'error', details: { error: 'DeviceNotRegistered' } }
          : { status: 'ok' };
    }
    return Response.json({ data });
  });
  const receipts = await readReceipts(fn, ids, null);
  assertEquals(
    calls.map((c) => (c.body as { ids: string[] }).ids.length),
    [1000, 1],
  );
  assertEquals(calls[0].url, EXPO_RECEIPTS_URL);
  assertEquals(receipts.get('id-5'), { status: 'error', error: 'DeviceNotRegistered' });
  assertEquals(receipts.get('id-1000'), { status: 'ok' });
  assertEquals(receipts.size, 1001);
});

Deno.test('receipts not ready yet are simply missing; a failed request is skipped', async () => {
  const { fn } = fakeFetch((_body, call) =>
    call === 1 ? new Response('no', { status: 500 }) : Response.json({ data: {} }),
  );
  assertEquals((await readReceipts(fn, ['a'], null)).size, 0);
  assertEquals((await readReceipts(fn, ['a'], null)).size, 0);
});
