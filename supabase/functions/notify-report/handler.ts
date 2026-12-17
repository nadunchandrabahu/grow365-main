// notify-report (SPEC R6, §6; task 4.4, a summary twice a day since 6.1ad on 2026-12-17). Called
// by the database (pg_cron job report-digests → private.send_report_digests, through pg_net) with
// the moderators due a summary at 08:00 or 18:00 in their own timezone, and counts only. It
// emails each of them, one email each so no moderator sees another's address. verify_jwt = false:
// the caller is the database, which sends the shared secret in x-grow365-webhook-secret (Vault
// notify_report_secret = function secret NOTIFY_REPORT_SECRET).
//
// The request carries moderator ids, timezones and counts; the addresses are read here with the
// service role. The email holds no reported text, names, reason or addresses (email.ts).
//
// Pure module: the moderators' addresses and the email provider are injected (index.ts wires the
// real ones), so the Deno tests need no network or keys. Never log addresses, keys or the request
// body; the log lines carry counts and codes only.
import { z } from 'npm:zod@4.6.7';

import { errorResponse, jsonResponse } from '../_shared/http.ts';
import { sameSecret } from '../_shared/secret.ts';
import { composeDigestEmail, type ReportEmail } from './email.ts';

export const SECRET_HEADER = 'x-grow365-webhook-secret';

const Digest = z
  .object({
    moderator_id: z.guid(),
    timezone: z.string().min(1).max(64),
    open_things: z.number().int().min(1).max(100_000),
    new_things: z.number().int().min(0).max(100_000),
    oldest_open_at: z.iso.datetime({ offset: true }),
  })
  .refine((d) => d.new_things <= d.open_things);

export const DigestBody = z.object({ digests: z.array(Digest).min(1).max(500) });

export type NotifyDeps = {
  /** NOTIFY_REPORT_SECRET. Empty means not configured: every call is refused. */
  secret: string;
  /** A moderator's sign-in address, or null when it can't be read. */
  moderatorEmail: (id: string) => Promise<string | null>;
  /** Null when email isn't set up here (no API key or sender): the call succeeds, sending nothing. */
  send: ((to: string, email: ReportEmail) => Promise<{ ok: boolean; status: number }>) | null;
  log?: (line: Record<string, unknown>) => void;
};

/** Trimmed and lower-cased, or null when it isn't an address. */
export function cleanAddress(email: string | null | undefined): string | null {
  const clean = (email ?? '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) ? clean : null;
}

export function createNotifyReportHandler(deps: NotifyDeps) {
  const log = deps.log ?? ((line) => console.log(JSON.stringify({ fn: 'notify-report', ...line })));
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') {
      return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST.');
    }
    if (!(await sameSecret(request.headers.get(SECRET_HEADER), deps.secret))) {
      return errorResponse(401, 'BAD_SECRET', 'This call is not allowed.');
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      body = undefined;
    }
    const parsed = DigestBody.safeParse(body);
    if (!parsed.success) {
      return errorResponse(422, 'INVALID_INPUT', 'Send { "digests": [ ... ] } from the database.');
    }

    // One email per moderator, even if the same one is listed twice.
    const digests = [...new Map(parsed.data.digests.map((d) => [d.moderator_id, d])).values()];

    if (deps.send === null) {
      log({ event: 'email_not_configured', moderators: digests.length });
      return jsonResponse({ sent: 0, failed: 0, skipped: 'EMAIL_NOT_CONFIGURED' });
    }
    const send = deps.send;

    const results = await Promise.all(
      digests.map(async (digest) => {
        let address: string | null;
        try {
          address = cleanAddress(await deps.moderatorEmail(digest.moderator_id));
        } catch {
          address = null;
        }
        if (address === null) return { ok: false, status: -1 };
        const email = composeDigestEmail({
          timezone: digest.timezone,
          openThings: digest.open_things,
          newThings: digest.new_things,
          oldestOpenAt: digest.oldest_open_at,
        });
        return send(address, email).catch(() => ({ ok: false, status: 0 }));
      }),
    );
    const sent = results.filter((r) => r.ok).length;
    const unreadable = results.filter((r) => r.status === -1).length;
    const failed = results.length - sent;
    log({
      event: 'sent',
      sent,
      failed,
      unreadable,
      statuses: [...new Set(results.filter((r) => !r.ok && r.status !== -1).map((r) => r.status))],
    });
    if (sent === 0) {
      return errorResponse(502, 'SEND_FAILED', 'No email could be sent.');
    }
    return jsonResponse({ sent, failed });
  };
}
