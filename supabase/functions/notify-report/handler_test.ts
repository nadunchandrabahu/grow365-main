import { assert, assertEquals, assertFalse, assertStringIncludes } from 'jsr:@std/assert@1.0.13';

import { sameSecret } from '../_shared/secret.ts';
import { BREVO_URL, parseSender, sendWithBrevo } from '../_shared/brevo.ts';
import { composeDigestEmail, formatReportTime } from './email.ts';
import {
  cleanAddress,
  createNotifyReportHandler,
  type NotifyDeps,
  SECRET_HEADER,
} from './handler.ts';
import type { ReportEmail } from './email.ts';

// notify-report is pure: the moderators' addresses and the email provider are injected, so these
// tests need no network, keys or running stack. index.ts wires the real ones. Since 6.1ad
// (2026-12-17) the database calls it twice a day per moderator with counts only.

const SECRET = 'test-webhook-secret';
const MO = '00000000-0000-4000-8000-0000000000a1';
const KIRI = '00000000-0000-4000-8000-0000000000a2';
const ADDRESSES: Record<string, string> = { [MO]: 'Mo@Example.org ', [KIRI]: 'kiri@example.org' };

const MO_DIGEST = {
  moderator_id: MO,
  timezone: 'UTC',
  open_things: 3,
  new_things: 2,
  oldest_open_at: '2026-12-16T09:41:00.123456+00:00',
};
const KIRI_DIGEST = {
  moderator_id: KIRI,
  timezone: 'Pacific/Kiritimati',
  open_things: 1,
  new_things: 1,
  oldest_open_at: '2026-12-17T02:00:00+00:00',
};

type Sent = { to: string; email: ReportEmail };

function deps(overrides: Partial<NotifyDeps> = {}, sent: Sent[] = [], logs: unknown[] = []) {
  const base: NotifyDeps = {
    secret: SECRET,
    moderatorEmail: (id) => Promise.resolve(ADDRESSES[id] ?? null),
    send: (to, email) => {
      sent.push({ to, email });
      return Promise.resolve({ ok: true, status: 201 });
    },
    log: (line) => logs.push(line),
  };
  return { ...base, ...overrides };
}

function call(body: unknown, secret: string | null = SECRET, method = 'POST'): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (secret !== null) headers[SECRET_HEADER] = secret;
  return new Request('http://localhost/functions/v1/notify-report', {
    method,
    headers,
    body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}

async function errorCode(response: Response): Promise<string> {
  const body = await response.json();
  return body.error.code;
}

Deno.test('refuses anything but POST', async () => {
  const response = await createNotifyReportHandler(deps())(call(null, SECRET, 'GET'));
  assertEquals(response.status, 405);
  assertEquals(await errorCode(response), 'METHOD_NOT_ALLOWED');
});

Deno.test('refuses a missing or wrong secret, and every call when none is configured', async () => {
  const sent: Sent[] = [];
  const body = { digests: [MO_DIGEST] };
  for (const request of [call(body, null), call(body, 'wrong')]) {
    const response = await createNotifyReportHandler(deps({}, sent))(request);
    assertEquals(response.status, 401);
    assertEquals(await errorCode(response), 'BAD_SECRET');
  }
  const unset = await createNotifyReportHandler(deps({ secret: '' }, sent))(call(body, ''));
  assertEquals(unset.status, 401);
  assertEquals(sent.length, 0);
});

Deno.test('refuses anything but a list of summaries with sane counts', async () => {
  const bad: unknown[] = [
    'not json',
    {},
    { report_id: MO },
    { digests: [] },
    { digests: [{ ...MO_DIGEST, moderator_id: 'nope' }] },
    { digests: [{ ...MO_DIGEST, open_things: 0, new_things: 0 }] },
    { digests: [{ ...MO_DIGEST, new_things: 4 }] },
    { digests: [{ ...MO_DIGEST, new_things: -1 }] },
    { digests: [{ ...MO_DIGEST, open_things: 1.5 }] },
    { digests: [{ ...MO_DIGEST, oldest_open_at: 'yesterday' }] },
    { digests: [{ ...MO_DIGEST, timezone: '' }] },
    { digests: Array.from({ length: 501 }, () => MO_DIGEST) },
  ];
  const sent: Sent[] = [];
  for (const body of bad) {
    const response = await createNotifyReportHandler(deps({}, sent))(call(body));
    assertEquals(response.status, 422, JSON.stringify(body).slice(0, 80));
    assertEquals(await errorCode(response), 'INVALID_INPUT');
  }
  assertEquals(sent.length, 0);
});

Deno.test('emails each moderator their own summary, separately', async () => {
  const sent: Sent[] = [];
  const response = await createNotifyReportHandler(deps({}, sent))(
    call({ digests: [MO_DIGEST, KIRI_DIGEST] }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { sent: 2, failed: 0 });
  assertEquals(sent.map((s) => s.to).sort(), ['kiri@example.org', 'mo@example.org']);
  const mo = sent.find((s) => s.to === 'mo@example.org');
  assertEquals(mo?.email.subject, 'Grow365: 3 reports to review');
  assertStringIncludes(mo?.email.text ?? '', '2 are new since your last summary');
  const kiri = sent.find((s) => s.to === 'kiri@example.org');
  assertEquals(kiri?.email.subject, 'Grow365: 1 report to review');
  // Kiri's oldest report is shown in her own timezone (UTC+14): 02:00Z is 16:00 there.
  assertStringIncludes(kiri?.email.text ?? '', '17 Dec 2026, 16:00 GMT+14');
});

Deno.test('one email per moderator even if listed twice', async () => {
  const sent: Sent[] = [];
  const response = await createNotifyReportHandler(deps({}, sent))(
    call({ digests: [MO_DIGEST, MO_DIGEST] }),
  );
  assertEquals(await response.json(), { sent: 1, failed: 0 });
  assertEquals(sent.length, 1);
});

Deno.test('sends nothing, successfully, when email is not set up', async () => {
  const logs: unknown[] = [];
  const response = await createNotifyReportHandler(deps({ send: null }, [], logs))(
    call({ digests: [MO_DIGEST] }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { sent: 0, failed: 0, skipped: 'EMAIL_NOT_CONFIGURED' });
  assertEquals(logs, [{ event: 'email_not_configured', moderators: 1 }]);
});

Deno.test('counts unreadable addresses and failed sends; 502 when nothing went', async () => {
  const sent: Sent[] = [];
  const logs: unknown[] = [];
  const partly = await createNotifyReportHandler(
    deps(
      {
        moderatorEmail: (id) =>
          id === MO
            ? Promise.reject(new Error('auth down'))
            : Promise.resolve(ADDRESSES[id] ?? null),
      },
      sent,
      logs,
    ),
  )(call({ digests: [MO_DIGEST, KIRI_DIGEST] }));
  assertEquals(partly.status, 200);
  assertEquals(await partly.json(), { sent: 1, failed: 1 });
  assertEquals(logs, [{ event: 'sent', sent: 1, failed: 1, unreadable: 1, statuses: [] }]);

  const failing = await createNotifyReportHandler(
    deps({ send: () => Promise.resolve({ ok: false, status: 401 }) }),
  )(call({ digests: [MO_DIGEST, KIRI_DIGEST] }));
  assertEquals(failing.status, 502);
  assertEquals(await errorCode(failing), 'SEND_FAILED');

  const throwing = await createNotifyReportHandler(
    deps({ send: () => Promise.reject(new Error('offline')) }),
  )(call({ digests: [KIRI_DIGEST] }));
  assertEquals(throwing.status, 502);
});

Deno.test('logs carry counts and codes only, never addresses', async () => {
  const logs: unknown[] = [];
  await createNotifyReportHandler(deps({}, [], logs))(call({ digests: [MO_DIGEST, KIRI_DIGEST] }));
  const text = JSON.stringify(logs);
  assertFalse(text.includes('@'));
  assertFalse(text.includes(MO));
});

Deno.test('cleanAddress: trimmed, lower-cased, real addresses only', () => {
  assertEquals(cleanAddress(' Mo@Example.org '), 'mo@example.org');
  assertEquals(cleanAddress('not an address'), null);
  assertEquals(cleanAddress(null), null);
  assertEquals(cleanAddress(undefined), null);
});

Deno.test('the summary gives counts, the oldest time and where to look, and nothing else', () => {
  const email = composeDigestEmail({
    timezone: 'Pacific/Honolulu',
    openThings: 3,
    newThings: 2,
    oldestOpenAt: '2026-12-16T09:41:00+00:00',
  });
  assertEquals(email.subject, 'Grow365: 3 reports to review');
  assertStringIncludes(email.text, '3 reported things are waiting for review in Grow365.');
  assertStringIncludes(email.text, '2 are new since your last summary.');
  // 09:41Z is 23:41 the day before in Honolulu (UTC-10).
  assertStringIncludes(email.text, 'The oldest was reported on 15 Dec 2026, 23:41 GMT-10.');
  assertStringIncludes(email.text, 'Profile, Safety, Moderation');
  assertStringIncludes(email.text, '8:00 and 18:00');
  assertStringIncludes(email.html, '<b>Moderation</b>');

  const one = composeDigestEmail({
    timezone: 'UTC',
    openThings: 1,
    newThings: 1,
    oldestOpenAt: '2026-12-17T08:00:00Z',
  });
  assertEquals(one.subject, 'Grow365: 1 report to review');
  assertStringIncludes(one.text, '1 reported thing is waiting for review in Grow365. It is new');

  const allNew = composeDigestEmail({
    ...{ timezone: 'UTC', oldestOpenAt: '2026-12-17T08:00:00Z' },
    openThings: 2,
    newThings: 2,
  });
  assertStringIncludes(allNew.text, 'All are new since your last summary.');
  const noneNew = composeDigestEmail({
    ...{ timezone: 'UTC', oldestOpenAt: '2026-12-17T08:00:00Z' },
    openThings: 2,
    newThings: 0,
  });
  assertStringIncludes(noneNew.text, 'None are new since your last summary.');
  const oneNew = composeDigestEmail({
    ...{ timezone: 'UTC', oldestOpenAt: '2026-12-17T08:00:00Z' },
    openThings: 4,
    newThings: 1,
  });
  assertStringIncludes(oneNew.text, '1 is new since your last summary.');
});

Deno.test('times: in the moderator timezone, UTC for an unknown one, across a DST change', () => {
  assertEquals(formatReportTime('2026-12-17T02:00:00Z', 'UTC'), '17 Dec 2026, 02:00 UTC');
  assertEquals(formatReportTime('2026-12-17T02:00:00Z', 'Not/AZone'), '17 Dec 2026, 02:00 UTC');
  assertEquals(
    formatReportTime('2026-03-07T13:00:00Z', 'America/New_York'),
    '7 Mar 2026, 08:00 GMT-5',
  );
  assertEquals(
    formatReportTime('2026-03-08T12:00:00Z', 'America/New_York'),
    '8 Mar 2026, 08:00 GMT-4',
  );
  assertEquals(formatReportTime('not a date', 'UTC'), 'recently');
});

Deno.test('sendWithBrevo posts one message to Brevo with the key in its header', async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const result = await sendWithBrevo({
    apiKey: 'test-key',
    sender: { name: 'Grow365', email: 'noreply@grow365.test' },
    to: 'mod@example.org',
    email: { subject: 'S', text: 'T', html: '<p>H</p>' },
    fetchFn: (url, init) => {
      calls.push({ url, init });
      return Promise.resolve(new Response('{"messageId":"x"}', { status: 201 }));
    },
  });
  assertEquals(result, { ok: true, status: 201 });
  assertEquals(calls[0]?.url, BREVO_URL);
  assertEquals((calls[0]?.init.headers as Record<string, string>)['api-key'], 'test-key');
  assertEquals(JSON.parse(String(calls[0]?.init.body)), {
    sender: { name: 'Grow365', email: 'noreply@grow365.test' },
    to: [{ email: 'mod@example.org' }],
    subject: 'S',
    textContent: 'T',
    htmlContent: '<p>H</p>',
  });
  const down = await sendWithBrevo({
    apiKey: 'k',
    sender: { name: 'G', email: 'a@b.co' },
    to: 'c@d.co',
    email: { subject: 'S', text: 'T', html: 'H' },
    fetchFn: () => Promise.reject(new Error('offline')),
  });
  assertEquals(down, { ok: false, status: 0 });
});

Deno.test('parseSender reads "Name <address>" or a bare address', () => {
  assertEquals(parseSender('Grow365 <noreply@grow365.net>'), {
    name: 'Grow365',
    email: 'noreply@grow365.net',
  });
  assertEquals(parseSender('noreply@grow365.net'), {
    name: 'Grow365',
    email: 'noreply@grow365.net',
  });
  assertEquals(parseSender(undefined), null);
  assertEquals(parseSender('Grow365'), null);
});

Deno.test('sameSecret compares exactly', async () => {
  assert(await sameSecret('abc', 'abc'));
  assertFalse(await sameSecret('abd', 'abc'));
  assertFalse(await sameSecret(null, 'abc'));
  assertFalse(await sameSecret('', ''));
});
