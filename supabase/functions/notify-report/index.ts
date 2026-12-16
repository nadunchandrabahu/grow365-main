// notify-report entry point: wires the database, the Auth admin API and Brevo into the pure
// handler. Called by the database through pg_net, not by users: verify_jwt = false
// (supabase/config.toml) and the shared secret is checked in the handler.
// Function secrets (locally supabase/functions/.env; on cloud set in the dashboard or with
// `supabase secrets set`): NOTIFY_REPORT_SECRET, BREVO_API_KEY, NOTIFY_REPORT_SENDER
// ("Grow365 <address on the verified Brevo domain>"). Without the last two it sends nothing.
// @supabase/server provides the admin client from the platform's secret key (never in code).
import { createSupabaseContext } from 'npm:@supabase/server@1.9.2';

import { parseSender, sendWithBrevo } from '../_shared/brevo.ts';
import { createNotifyReportHandler, type ReportRow } from './handler.ts';

Deno.serve(async (request) => {
  const { data: ctx, error } = await createSupabaseContext(request.clone(), { auth: 'none' });
  if (error !== null) {
    console.error(
      JSON.stringify({ fn: 'notify-report', event: 'context_failed', code: error.code }),
    );
    return Response.json(
      { error: { code: 'LOOKUP_FAILED', message: 'The server is not set up correctly.' } },
      { status: 500 },
    );
  }
  const admin = ctx.supabaseAdmin;
  const apiKey = Deno.env.get('BREVO_API_KEY') ?? '';
  const sender = parseSender(Deno.env.get('NOTIFY_REPORT_SENDER'));

  const handler = createNotifyReportHandler({
    secret: Deno.env.get('NOTIFY_REPORT_SECRET') ?? '',
    getReport: async (id) => {
      const { data, error: dbError } = await admin
        .from('reports')
        .select('id, target_type, status, created_at')
        .eq('id', id)
        .maybeSingle();
      if (dbError) throw new Error('reports lookup failed');
      if (data === null) return null;
      const row: ReportRow = {
        id: data.id,
        targetType: data.target_type as ReportRow['targetType'],
        status: data.status,
        createdAt: data.created_at,
      };
      return row;
    },
    moderatorEmails: async () => {
      const { data, error: dbError } = await admin
        .from('profiles')
        .select('id')
        .eq('is_moderator', true);
      if (dbError) throw new Error('moderators lookup failed');
      const emails = await Promise.all(
        (data ?? []).map(async ({ id }) => {
          try {
            const { data: user, error: userError } = await admin.auth.admin.getUserById(id);
            return userError ? null : (user?.user?.email ?? null);
          } catch {
            return null;
          }
        }),
      );
      const found = emails.filter((e): e is string => e !== null);
      // A moderator whose address couldn't be read is skipped; say how many (never who).
      if (found.length < emails.length) {
        console.log(
          JSON.stringify({
            fn: 'notify-report',
            event: 'moderator_address_unreadable',
            count: emails.length - found.length,
          }),
        );
      }
      return found;
    },
    send: apiKey && sender ? (to, email) => sendWithBrevo({ apiKey, sender, to, email }) : null,
  });
  return handler(request);
});
