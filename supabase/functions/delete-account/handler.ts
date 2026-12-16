// delete-account (SPEC R10, §6; tasks 1.5, 6.1aa). Closes or deletes the signed-in caller's account.
//
// The account comes only from the verified session (the JWT), never from the request: the body
// can only choose what happens to it, so nobody can close or delete someone else.
//
// Body `{ "mode": "close" }` (Close my account, 6.1aa): close_account runs as the caller (their
// memberships are set aside, their posts hidden, groups with someone else in them passed on; see
// the closed_accounts migration). Then, best effort: an email with the date it will be deleted,
// and every session signed out. Answers `{ closed: true, deleteAfter }`. Already closed:
// 409 ACCOUNT_CLOSED. The daily job (purge-closed-accounts) deletes it 30 days later.
//
// No body, or `{ "mode": "now" }` (Delete everything now; what every app version before 6.1aa
// sends): the account is deleted for good (_shared/accountDeletion.ts: avatars, group pictures,
// the Apple token, then the auth user; a failed step keeps the account and answers 500
// DELETE_FAILED). Then, best effort, an email confirming it's done (Apple asks for one).
// Answers `{ deleted: true }`.
//
// Pure module: the caller and the admin actions are injected (index.ts wires the real ones), so
// the Deno tests need no network or keys. Never log the token, the email address or the body.

import type { AppleDeps } from '../_shared/apple.ts';
import { deleteAccountForGood, type DeletionSteps } from '../_shared/accountDeletion.ts';
import { closedEmail, deletedEmail, deletionDate } from '../_shared/accountEmails.ts';
import type { Email, SendResult } from '../_shared/brevo.ts';
import { errorResponse, jsonResponse } from '../_shared/http.ts';

export type { DeleteAuthUserResult, StoredAppleToken } from '../_shared/accountDeletion.ts';

/** Where the account emails go: the address (null without one) and the time zone for dates. */
export type Contact = { email: string | null; timeZone: string };

export class CloseError extends Error {
  constructor(public readonly code: 'ACCOUNT_CLOSED' | 'CLOSE_FAILED') {
    super(code);
    this.name = 'CloseError';
  }
}

/** The verified caller, with the actions bound to them (index.ts). */
export type Caller = DeletionSteps & {
  userId: string;
  /** close_account as the caller; resolves with when the account will be deleted (ISO time). */
  closeAccount: () => Promise<string>;
  /** Ends the caller's sessions on every device. */
  signOutEverywhere: () => Promise<unknown>;
  /** Where to email them; throws when it can't be read. */
  contact: () => Promise<Contact>;
};

export type DeleteAccountDeps = {
  /** Resolves the caller from the request's session, or null when it isn't a valid user JWT. */
  authenticate: (request: Request) => Promise<Caller | null>;
  /** Apple's endpoints and the signing key; null when the Apple secrets aren't set. */
  apple: AppleDeps | null;
  /** Sends an email (Brevo); null when the email secrets aren't set, so none are sent. */
  send: ((to: string, email: Email) => Promise<SendResult>) | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Mode = 'close' | 'now';

/** The mode from the body; no body or no mode is "now" (older apps). Null when it's malformed. */
async function readMode(request: Request): Promise<Mode | null> {
  let text: string;
  try {
    text = await request.text();
  } catch {
    return null;
  }
  if (text.trim() === '') return 'now';
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const mode = (body as Record<string, unknown>).mode;
  if (mode === undefined) return 'now';
  return mode === 'close' || mode === 'now' ? mode : null;
}

async function readContact(caller: Caller): Promise<Contact | null> {
  try {
    return await caller.contact();
  } catch {
    console.error('delete-account: CONTACT_READ_FAILED');
    return null;
  }
}

/** Best effort: a missing address or a failed send is logged as a code and nothing more. */
async function mail(deps: DeleteAccountDeps, contact: Contact | null, email: Email, kind: string) {
  if (deps.send === null || contact === null || contact.email === null) return;
  const result = await deps.send(contact.email, email);
  if (!result.ok) console.error(`delete-account: ${kind}_EMAIL_FAILED ${result.status}`);
}

export function createDeleteAccountHandler(deps: DeleteAccountDeps) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') {
      return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST.');
    }

    let caller: Caller | null;
    try {
      caller = await deps.authenticate(request);
    } catch {
      caller = null;
    }
    if (caller === null || !UUID.test(caller.userId)) {
      return errorResponse(401, 'NOT_AUTHENTICATED', 'Sign in again, then try again.');
    }

    const mode = await readMode(request);
    if (mode === null) {
      return errorResponse(400, 'INVALID_INPUT', 'Send { "mode": "close" } or { "mode": "now" }.');
    }

    if (mode === 'close') {
      let deleteAfter: string;
      try {
        deleteAfter = await caller.closeAccount();
      } catch (error) {
        if (error instanceof CloseError && error.code === 'ACCOUNT_CLOSED') {
          return errorResponse(409, 'ACCOUNT_CLOSED', 'This account is already closed.');
        }
        console.error('delete-account: CLOSE_FAILED');
        return errorResponse(500, 'CLOSE_FAILED', 'The account could not be closed. Try again.');
      }
      const contact = await readContact(caller);
      await mail(
        deps,
        contact,
        closedEmail(deletionDate(deleteAfter, contact?.timeZone ?? 'UTC')),
        'CLOSED',
      );
      try {
        await caller.signOutEverywhere();
      } catch {
        // The app signs itself out too; other devices find out when their session next refreshes.
        console.error('delete-account: SIGN_OUT_FAILED');
      }
      return jsonResponse({ closed: true, deleteAfter });
    }

    // Read before the account goes: afterwards there's nobody to ask.
    const contact = await readContact(caller);
    const result = await deleteAccountForGood(caller, deps.apple, caller.userId);
    if (!result.ok) {
      // Logged as a code only: never the user id, token or file names.
      console.error(`delete-account: ${result.code}`);
      return errorResponse(500, 'DELETE_FAILED', 'The account could not be deleted. Try again.');
    }
    await mail(deps, contact, deletedEmail(), 'DELETED');
    return jsonResponse({ deleted: true });
  };
}
