// purge-closed-accounts (SPEC R10, task 6.1aa). Called once a day by pg_cron
// (private.call_purge_closed_accounts, through pg_net), never by users: verify_jwt = false and the
// shared secret in x-grow365-webhook-secret (Vault purge_closed_accounts_secret = function secret
// PURGE_CLOSED_ACCOUNTS_SECRET) is checked here.
//
// 1. Closed accounts whose 30 days are up (profiles.delete_after <= now) are deleted for good, the
//    same way as Delete everything now (_shared/accountDeletion.ts), then sent the confirmation
//    email Apple asks for. Once delete_after has passed, restore_account refuses (TOO_LATE), so a
//    person can't restore an account while it's being deleted.
// 2. Closed accounts with 7 days or less left that haven't had the reminder get it, and
//    deletion_reminded_at is set so they get it once. When the send fails it's tried the next day.
//
// At most BATCH accounts each way per run, so a run fits the platform's time limit; any more are
// done the next day. Pure module: the queries, the deletion steps and email are injected (index.ts
// wires the real ones). The log lines and the answer carry counts and codes only: never ids,
// addresses or names.

import type { AppleDeps } from '../_shared/apple.ts';
import { deleteAccountForGood, type DeletionSteps } from '../_shared/accountDeletion.ts';
import { deletedEmail, deletionDate, reminderEmail } from '../_shared/accountEmails.ts';
import type { Email, SendResult } from '../_shared/brevo.ts';
import { errorResponse, jsonResponse } from '../_shared/http.ts';
import { sameSecret } from '../_shared/secret.ts';

export const SECRET_HEADER = 'x-grow365-webhook-secret';
export const BATCH = 50;
export const REMINDER_DAYS = 7;

export type DueReminder = { userId: string; deleteAfter: string; timeZone: string };

export type PurgeDeps = {
  /** PURGE_CLOSED_ACCOUNTS_SECRET. Empty means not configured: every call is refused. */
  secret: string;
  now: () => Date;
  /** Closed accounts with delete_after <= now, oldest first, at most `limit`. */
  dueForDeletion: (now: Date, limit: number) => Promise<string[]>;
  /** Closed accounts not yet reminded with now < delete_after <= until, at most `limit`. */
  dueForReminder: (now: Date, until: Date, limit: number) => Promise<DueReminder[]>;
  /** Sets deletion_reminded_at, only while the account is still closed. */
  markReminded: (userId: string, now: Date) => Promise<void>;
  /** The person's sign-in address (null without one); throws when it can't be read. */
  email: (userId: string) => Promise<string | null>;
  steps: DeletionSteps;
  apple: AppleDeps | null;
  /** Null when email isn't set up (no API key or sender): nothing is sent, nobody is marked. */
  send: ((to: string, email: Email) => Promise<SendResult>) | null;
  log?: (line: Record<string, unknown>) => void;
};

export type PurgeSummary = {
  deleted: number;
  failed: number;
  confirmed: number;
  reminded: number;
  remindFailed: number;
};

async function readEmail(deps: PurgeDeps, userId: string): Promise<string | null> {
  try {
    return await deps.email(userId);
  } catch {
    return null;
  }
}

export function createPurgeHandler(deps: PurgeDeps) {
  const log =
    deps.log ?? ((line) => console.log(JSON.stringify({ fn: 'purge-closed-accounts', ...line })));
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') {
      return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST.');
    }
    if (!(await sameSecret(request.headers.get(SECRET_HEADER), deps.secret))) {
      return errorResponse(401, 'BAD_SECRET', 'This call is not allowed.');
    }

    const now = deps.now();
    const summary: PurgeSummary = {
      deleted: 0,
      failed: 0,
      confirmed: 0,
      reminded: 0,
      remindFailed: 0,
    };

    let due: string[];
    try {
      due = await deps.dueForDeletion(now, BATCH);
    } catch {
      log({ event: 'lookup_failed', step: 'deletion' });
      return errorResponse(500, 'LOOKUP_FAILED', 'The closed accounts could not be read.');
    }
    for (const userId of due) {
      // Read before the account goes: afterwards there's nobody to ask.
      const address = await readEmail(deps, userId);
      const result = await deleteAccountForGood(deps.steps, deps.apple, userId);
      if (!result.ok) {
        summary.failed += 1;
        log({ event: 'delete_failed', code: result.code });
        continue;
      }
      summary.deleted += 1;
      if (deps.send !== null && address !== null) {
        const sent = await deps.send(address, deletedEmail());
        if (sent.ok) summary.confirmed += 1;
        else log({ event: 'confirmation_failed', status: sent.status });
      }
    }

    if (deps.send !== null) {
      const until = new Date(now.getTime() + REMINDER_DAYS * 86_400_000);
      let reminders: DueReminder[];
      try {
        reminders = await deps.dueForReminder(now, until, BATCH);
      } catch {
        log({ event: 'lookup_failed', step: 'reminder' });
        reminders = [];
        summary.remindFailed += 1;
      }
      for (const due of reminders) {
        try {
          const address = await deps.email(due.userId);
          if (address !== null) {
            const sent = await deps.send(
              address,
              reminderEmail(deletionDate(due.deleteAfter, due.timeZone)),
            );
            if (!sent.ok) throw new Error(`send ${sent.status}`);
          }
          // Marked once sent, or when there's no address to send to (so it isn't tried daily).
          await deps.markReminded(due.userId, now);
          summary.reminded += 1;
        } catch {
          summary.remindFailed += 1;
        }
      }
    }

    log({ event: 'done', ...summary });
    return jsonResponse(summary);
  };
}
