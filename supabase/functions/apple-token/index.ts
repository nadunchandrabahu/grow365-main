// apple-token entry point: wires the real session check, the caller's Apple identity, Apple and
// the token table into the pure handler (handler.ts). `@supabase/server` verifies the caller's
// JWT (auth mode 'user') and provides an admin client built from the project's secret key, which
// the platform injects; the key never appears in code or config.
import { createSupabaseContext } from 'npm:@supabase/server@1.9.2';

import { readAppleConfig } from '../_shared/apple.ts';
import { createAppleTokenHandler } from './handler.ts';

const config = readAppleConfig((name) => Deno.env.get(name));

const handler = createAppleTokenHandler({
  apple: config === null ? null : { config, fetch, now: () => Date.now() / 1000 },
  authenticate: async (request) => {
    const { data: ctx, error } = await createSupabaseContext(request, { auth: 'user' });
    if (error !== null || ctx.userClaims === null) return null;
    const userId = ctx.userClaims.id;
    const { data, error: userError } = await ctx.supabaseAdmin.auth.admin.getUserById(userId);
    if (userError !== null || data.user === null) return null;
    const apple = (data.user.identities ?? []).find((identity) => identity.provider === 'apple');
    const appleUserId =
      typeof apple?.identity_data?.sub === 'string' ? apple.identity_data.sub : (apple?.id ?? null);
    return {
      userId,
      appleUserId,
      saveToken: async (row) => {
        const { error: saveError } = await ctx.supabaseAdmin.from('apple_auth_tokens').upsert({
          user_id: row.userId,
          refresh_token: row.refreshToken,
          client_id: row.clientId,
          updated_at: new Date().toISOString(),
        });
        if (saveError !== null) throw new Error('SAVE_FAILED');
      },
    };
  },
});

Deno.serve(handler);
