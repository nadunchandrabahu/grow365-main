// purge-closed-accounts entry point: wires the admin client, the deletion steps and Brevo into the
// pure handler (handler.ts). Called by pg_cron through pg_net, not by users: verify_jwt = false
// (supabase/config.toml) and the shared secret is checked in the handler.
// Function secrets (locally supabase/functions/.env; on cloud set in the dashboard or with
// `supabase secrets set`): PURGE_CLOSED_ACCOUNTS_SECRET, BREVO_API_KEY, ACCOUNT_EMAIL_SENDER
// (NOTIFY_REPORT_SENDER when unset), and the Apple secrets that delete-account uses.
import { createSupabaseContext } from 'npm:@supabase/server@1.9.2';

import { adminDeletionSteps, authEmail } from '../_shared/accountDeletionAdmin.ts';
import { readAppleConfig } from '../_shared/apple.ts';
import { parseSender, sendWithBrevo } from '../_shared/brevo.ts';
import { errorResponse } from '../_shared/http.ts';
import { createPurgeHandler } from './handler.ts';

const appleConfig = readAppleConfig((name) => Deno.env.get(name));
const apiKey = Deno.env.get('BREVO_API_KEY') ?? '';
const sender = parseSender(
  Deno.env.get('ACCOUNT_EMAIL_SENDER') ?? Deno.env.get('NOTIFY_REPORT_SENDER'),
);

Deno.serve(async (request) => {
  const { data: ctx, error } = await createSupabaseContext(request.clone(), { auth: 'none' });
  if (error !== null) {
    console.error(
      JSON.stringify({ fn: 'purge-closed-accounts', event: 'context_failed', code: error.code }),
    );
    return errorResponse(500, 'LOOKUP_FAILED', 'The server is not set up correctly.');
  }
  const admin = ctx.supabaseAdmin;

  const handler = createPurgeHandler({
    secret: Deno.env.get('PURGE_CLOSED_ACCOUNTS_SECRET') ?? '',
    now: () => new Date(),
    dueForDeletion: async (now, limit) => {
      const { data, error: dbError } = await admin
        .from('profiles')
        .select('id')
        .not('closed_at', 'is', null)
        .lte('delete_after', now.toISOString())
        .order('delete_after', { ascending: true })
        .limit(limit);
      if (dbError !== null || data === null) throw new Error('PROFILES_READ_FAILED');
      return data.map((row) => row.id as string);
    },
    dueForReminder: async (now, until, limit) => {
      const { data, error: dbError } = await admin
        .from('profiles')
        .select('id, delete_after, timezone')
        .not('closed_at', 'is', null)
        .is('deletion_reminded_at', null)
        .gt('delete_after', now.toISOString())
        .lte('delete_after', until.toISOString())
        .order('delete_after', { ascending: true })
        .limit(limit);
      if (dbError !== null || data === null) throw new Error('PROFILES_READ_FAILED');
      return data.map((row) => ({
        userId: row.id as string,
        deleteAfter: row.delete_after as string,
        timeZone: (row.timezone as string | null) ?? 'UTC',
      }));
    },
    markReminded: async (userId, now) => {
      const { error: dbError } = await admin
        .from('profiles')
        .update({ deletion_reminded_at: now.toISOString() })
        .eq('id', userId)
        .not('closed_at', 'is', null);
      if (dbError !== null) throw new Error('PROFILE_UPDATE_FAILED');
    },
    email: (userId) => authEmail(admin, userId),
    steps: adminDeletionSteps(admin),
    apple:
      appleConfig === null ? null : { config: appleConfig, fetch, now: () => Date.now() / 1000 },
    send: apiKey && sender ? (to, email) => sendWithBrevo({ apiKey, sender, to, email }) : null,
  });
  return handler(request);
});
