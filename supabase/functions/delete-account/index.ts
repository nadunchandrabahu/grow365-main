// delete-account entry point: wires the real session check, the caller's own client, the Auth
// admin client and Brevo into the pure handler (handler.ts). `@supabase/server` verifies the
// caller's JWT (auth mode 'user') and provides an admin client built from the project's secret key,
// which the platform injects; the key never appears in code or config.
// Email (6.1aa) uses the same function secrets as notify-report: BREVO_API_KEY and
// ACCOUNT_EMAIL_SENDER ("Grow365 <address on the verified Brevo domain>"; NOTIFY_REPORT_SENDER
// when unset). Without them no email is sent, and the account is still closed or deleted.
import { createSupabaseContext } from 'npm:@supabase/server@1.9.2';

import { adminDeletionSteps, authEmail, profileTimeZone } from '../_shared/accountDeletionAdmin.ts';
import { readAppleConfig } from '../_shared/apple.ts';
import { parseSender, sendWithBrevo } from '../_shared/brevo.ts';
import { CloseError, createDeleteAccountHandler } from './handler.ts';

const appleConfig = readAppleConfig((name) => Deno.env.get(name));
const apiKey = Deno.env.get('BREVO_API_KEY') ?? '';
const sender = parseSender(
  Deno.env.get('ACCOUNT_EMAIL_SENDER') ?? Deno.env.get('NOTIFY_REPORT_SENDER'),
);

function bearer(request: Request): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '');
  return match === null ? null : match[1];
}

const handler = createDeleteAccountHandler({
  apple: appleConfig === null ? null : { config: appleConfig, fetch, now: () => Date.now() / 1000 },
  send: apiKey && sender ? (to, email) => sendWithBrevo({ apiKey, sender, to, email }) : null,
  authenticate: async (request) => {
    // A clone: the handler reads the body afterwards.
    const { data: ctx, error } = await createSupabaseContext(request.clone(), { auth: 'user' });
    if (error !== null || ctx.userClaims === null) return null;
    const userId = ctx.userClaims.id;
    const admin = ctx.supabaseAdmin;
    return {
      userId,
      ...adminDeletionSteps(admin),
      // As the caller, so close_account's own checks (assert_caller) decide.
      closeAccount: async () => {
        const { data, error: rpcError } = await ctx.supabase.rpc('close_account');
        if (rpcError !== null) {
          throw new CloseError(
            rpcError.message === 'ACCOUNT_CLOSED' ? 'ACCOUNT_CLOSED' : 'CLOSE_FAILED',
          );
        }
        if (typeof data !== 'string') throw new CloseError('CLOSE_FAILED');
        return new Date(data).toISOString();
      },
      signOutEverywhere: async () => {
        const jwt = bearer(request);
        if (jwt === null) throw new Error('NO_JWT');
        const { error: signOutError } = await admin.auth.admin.signOut(jwt, 'global');
        if (signOutError !== null) throw new Error('SIGN_OUT_FAILED');
      },
      contact: async () => ({
        email: await authEmail(admin, userId),
        timeZone: await profileTimeZone(admin, userId),
      }),
    };
  },
});

Deno.serve(handler);
