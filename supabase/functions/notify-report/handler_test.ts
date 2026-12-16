import { assert, assertEquals, assertFalse, assertStringIncludes } from 'jsr:@std/assert@1.0.13';

import { sameSecret } from '../_shared/secret.ts';
import { BREVO_URL, parseSender, sendWithBrevo } from '../_shared/brevo.ts';
import { composeReportEmail, formatReportTime } from './email.ts';
import {
  createNotifyReportHandler,
  type NotifyDeps,
  recipients,
  type ReportRow,
  SECRET_HEADER,
} from './handler.ts';
import type { ReportEmail } from './email.ts';

// notify-report is pure: the database, the moderators' addresses and the email provider are
// injected, so these tests need no network, keys or running stack. index.ts wires the real ones.

const SECRET = 'test-webhook-secret';
const REPORT_ID = '00000000-0000-4000-8000-0000000000a1';
const OPEN: ReportRow = {
  id: REPORT_ID,
  targetType: 'post',
  status: 'open',
  createdAt: '2026-11-30T09:41:00+00:00',
};

type Sent = { to: string; email: ReportEmail };

function deps(overrides: Partial<NotifyDeps> = {}, sent: Sent[] = [], logs: unknown[] = []) {
  const base: NotifyDeps = {
    secret: SECRET,
    getReport: (id) => Promise.resolve(id === REPORT_ID ? OPEN : null),
    moderatorEmails: () => Promise.resolve(['mod1@example.org', 'mod2@example.org']),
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
    body: method === 'GET' ? undefined : JSON.stringify(body),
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
  const handler = createNotifyReportHandler(deps({}, sent));
  for (const secret of [null, '', 'wrong', `${SECRET}x`, SECRET.slice(0, -1)]) {
    const response = await handler(call({ report_id: REPORT_ID }, secret));
    assertEquals(response.status, 401);
    assertEquals(await errorCode(response), 'BAD_SECRET');
  }
  const unconfigured = createNotifyReportHandler(deps({ secret: '' }, sent));
  assertEquals((await unconfigured(call({ report_id: REPORT_ID }, ''))).status, 401);
  assertEquals(sent, []);
});

Deno.test('needs a report id', async () => {
  const handler = createNotifyReportHandler(deps());
  for (const body of [null, [], {}, { report_id: 'nope' }, { report_id: 42 }]) {
    const response = await handler(call(body));
    assertEquals(response.status, 422);
    assertEquals(await errorCode(response), 'INVALID_INPUT');
  }
  const broken = new Request('http://localhost/functions/v1/notify-report', {
    method: 'POST',
    headers: { [SECRET_HEADER]: SECRET },
    body: '{not json',
  });
  assertEquals((await handler(broken)).status, 422);
});

Deno.test('emails each moderator separately about a new open report', async () => {
  const sent: Sent[] = [];
  const logs: unknown[] = [];
  const response = await createNotifyReportHandler(deps({}, sent, logs))(
    call({ report_id: REPORT_ID }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { sent: 2, failed: 0 });
  assertEquals(
    sent.map((s) => s.to),
    ['mod1@example.org', 'mod2@example.org'],
  );
  assertEquals(sent[0]?.email.subject, 'Grow365: a post was reported');
  // The log never carries an address.
  assertFalse(JSON.stringify(logs).includes('@'));
});

Deno.test('says 404 for an unknown report and sends nothing for a settled one', async () => {
  const sent: Sent[] = [];
  const handler = createNotifyReportHandler(
    deps(
      {
        getReport: (id) =>
          Promise.resolve(id === REPORT_ID ? { ...OPEN, status: 'dismissed' } : null),
      },
      sent,
    ),
  );
  const missing = await handler(call({ report_id: '00000000-0000-4000-8000-000000000000' }));
  assertEquals(missing.status, 404);
  assertEquals(await errorCode(missing), 'REPORT_NOT_FOUND');
  const settled = await handler(call({ report_id: REPORT_ID }));
  assertEquals(await settled.json(), { sent: 0, failed: 0, skipped: 'NOT_OPEN' });
  assertEquals(sent, []);
});

Deno.test('sends nothing, successfully, with no moderators or no email set up', async () => {
  const none = await createNotifyReportHandler(
    deps({ moderatorEmails: () => Promise.resolve([]) }),
  )(call({ report_id: REPORT_ID }));
  assertEquals(await none.json(), { sent: 0, failed: 0, skipped: 'NO_MODERATORS' });
  const unset = await createNotifyReportHandler(deps({ send: null }))(
    call({ report_id: REPORT_ID }),
  );
  assertEquals(unset.status, 200);
  assertEquals(await unset.json(), { sent: 0, failed: 0, skipped: 'EMAIL_NOT_CONFIGURED' });
});

Deno.test('counts partial failures, and says 502 when nothing could be sent', async () => {
  let n = 0;
  const flaky = createNotifyReportHandler(
    deps({
      send: () => {
        n += 1;
        return n === 1
          ? Promise.resolve({ ok: false, status: 400 })
          : Promise.reject(new Error('x'));
      },
    }),
  );
  const allFailed = await flaky(call({ report_id: REPORT_ID }));
  assertEquals(allFailed.status, 502);
  assertEquals(await errorCode(allFailed), 'SEND_FAILED');

  let m = 0;
  const half = createNotifyReportHandler(
    deps({
      send: () => {
        m += 1;
        return Promise.resolve({ ok: m === 2, status: m === 2 ? 201 : 500 });
      },
    }),
  );
  assertEquals(await (await half(call({ report_id: REPORT_ID }))).json(), { sent: 1, failed: 1 });
});

Deno.test('reports lookup failures without details', async () => {
  const response = await createNotifyReportHandler(
    deps({ getReport: () => Promise.reject(new Error('db down: secret stuff')) }),
  )(call({ report_id: REPORT_ID }));
  assertEquals(response.status, 500);
  const text = await response.text();
  assertStringIncludes(text, 'LOOKUP_FAILED');
  assertFalse(text.includes('secret stuff'));
});

Deno.test('recipients: one each, cleaned, real addresses only', () => {
  assertEquals(
    recipients([' Mod@Example.org ', 'mod@example.org', null, undefined, '', 'not-an-email']),
    ['mod@example.org'],
  );
});

Deno.test('the email names the kind of report and where to look, and nothing else', () => {
  const email = composeReportEmail('user', '2026-11-30T09:41:00Z');
  assertEquals(email.subject, 'Grow365: a person was reported');
  assertStringIncludes(
    email.text,
    'Someone reported a person in Grow365 (30 Nov 2026, 09:41 UTC).',
  );
  assertStringIncludes(email.text, 'within 24 hours');
  assertStringIncludes(email.text, 'Profile, then Moderation');
  assertStringIncludes(email.html, '<b>Moderation</b>');
  assertEquals(composeReportEmail('group', 'x').subject, 'Grow365: a group was reported');
  assertEquals(formatReportTime('not a date'), 'just now');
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
