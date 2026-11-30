// notify-report (SPEC R6, §6; task 4.4). Called by the database (trigger reports_notify_moderators,
// through pg_net) when a new open report is saved. It emails every moderator, one email each so no
// moderator sees another's address. verify_jwt = false: the caller is the database, which sends
// the shared secret in x-grow365-webhook-secret (Vault notify_report_secret = function secret
// NOTIFY_REPORT_SECRET).
//
// The request carries only the report id; the report kind and time are read here with the service
// role. The email holds no reported text, names, reason or addresses (email.ts).
//
// Pure module: the database, the moderators' addresses and the email provider are injected
// (index.ts wires the real ones), so the Deno tests need no network or keys. Never log addresses,
// keys or the request body; the log lines carry counts and codes only.
import { errorResponse, jsonResponse } from '../_shared/http.ts';
import { sameSecret } from '../_shared/secret.ts';
import { composeReportEmail, type ReportEmail, type ReportKind } from './email.ts';

export const SECRET_HEADER = 'x-grow365-webhook-secret';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ReportRow = { id: string; targetType: ReportKind; status: string; createdAt: string };

export type NotifyDeps = {
  /** NOTIFY_REPORT_SECRET. Empty means not configured: every call is refused. */
  secret: string;
  getReport: (id: string) => Promise<ReportRow | null>;
  /** The moderators' email addresses (profiles.is_moderator), without duplicates. */
  moderatorEmails: () => Promise<string[]>;
  /** Null when email isn't set up here (no API key or sender): the call succeeds, sending nothing. */
  send: ((to: string, email: ReportEmail) => Promise<{ ok: boolean; status: number }>) | null;
  log?: (line: Record<string, unknown>) => void;
};

/** One address each, trimmed and lower-cased, dropping anything that isn't an address. */
export function recipients(emails: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  for (const email of emails) {
    const clean = (email ?? '').trim().toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) seen.add(clean);
  }
  return [...seen];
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

    let reportId: unknown;
    try {
      const body: unknown = await request.json();
      reportId =
        typeof body === 'object' && body !== null && !Array.isArray(body)
          ? (body as Record<string, unknown>).report_id
          : undefined;
    } catch {
      reportId = undefined;
    }
    if (typeof reportId !== 'string' || !UUID.test(reportId)) {
      return errorResponse(422, 'INVALID_INPUT', 'Send { "report_id": "<uuid>" }.');
    }

    let report: ReportRow | null;
    try {
      report = await deps.getReport(reportId);
    } catch {
      log({ event: 'lookup_failed' });
      return errorResponse(500, 'LOOKUP_FAILED', 'The report could not be read.');
    }
    if (report === null) {
      return errorResponse(404, 'REPORT_NOT_FOUND', 'No such report.');
    }
    // Already settled (a moderator was quicker than the queue): nothing to tell anyone.
    if (report.status !== 'open') {
      return jsonResponse({ sent: 0, failed: 0, skipped: 'NOT_OPEN' });
    }

    let to: string[];
    try {
      to = recipients(await deps.moderatorEmails());
    } catch {
      log({ event: 'moderators_failed' });
      return errorResponse(500, 'LOOKUP_FAILED', 'The moderators could not be read.');
    }
    if (to.length === 0) {
      log({ event: 'no_moderators' });
      return jsonResponse({ sent: 0, failed: 0, skipped: 'NO_MODERATORS' });
    }
    if (deps.send === null) {
      log({ event: 'email_not_configured', moderators: to.length });
      return jsonResponse({ sent: 0, failed: 0, skipped: 'EMAIL_NOT_CONFIGURED' });
    }

    const email = composeReportEmail(report.targetType, report.createdAt);
    const send = deps.send;
    const results = await Promise.all(
      to.map((address) => send(address, email).catch(() => ({ ok: false, status: 0 }))),
    );
    const sent = results.filter((r) => r.ok).length;
    const failed = results.length - sent;
    log({
      event: 'sent',
      sent,
      failed,
      statuses: [...new Set(results.filter((r) => !r.ok).map((r) => r.status))],
    });
    if (sent === 0) {
      return errorResponse(502, 'SEND_FAILED', 'No email could be sent.');
    }
    return jsonResponse({ sent, failed });
  };
}
