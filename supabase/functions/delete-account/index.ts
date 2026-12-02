// delete-account entry point: wires the real session check and Auth admin client into the pure
// handler (handler.ts). `@supabase/server` verifies the caller's JWT (auth mode 'user') and
// provides an admin client built from the project's secret key, which the platform injects;
// the key never appears in code or config.
import { createSupabaseContext } from 'npm:@supabase/server@1.9.2';

import { readAppleConfig } from '../_shared/apple.ts';
import { removeAvatarFolder } from './avatars.ts';
import { removeSoleGroupImages } from './groupImages.ts';
import { createDeleteAccountHandler } from './handler.ts';

const appleConfig = readAppleConfig((name) => Deno.env.get(name));

const handler = createDeleteAccountHandler({
  apple: appleConfig === null ? null : { config: appleConfig, fetch, now: () => Date.now() / 1000 },
  authenticate: async (request) => {
    const { data: ctx, error } = await createSupabaseContext(request, { auth: 'user' });
    if (error !== null || ctx.userClaims === null) return null;
    return {
      userId: ctx.userClaims.id,
      removeAvatars: (userId) =>
        removeAvatarFolder(ctx.supabaseAdmin.storage.from('avatars'), userId),
      // Groups the caller owns with nobody else in them: the trigger deletes them with the account.
      removeGroupImages: (userId) =>
        removeSoleGroupImages(
          {
            // The owner is always a member, so 1 means nobody else; <= 1 also covers a drifted count.
            find: async (id) => {
              const { data, error: readError } = await ctx.supabaseAdmin
                .from('groups')
                .select('id')
                .eq('owner_id', id)
                .lte('member_count', 1);
              if (readError !== null || data === null) throw new Error('GROUPS_READ_FAILED');
              return data.map((row) => row.id as string);
            },
            clear: async (ids) => {
              const { error: clearError } = await ctx.supabaseAdmin
                .from('groups')
                .update({ image_path: null })
                .in('id', ids);
              if (clearError !== null) throw new Error('GROUPS_CLEAR_FAILED');
            },
          },
          ctx.supabaseAdmin.storage.from('group-images'),
          userId,
        ),
      appleToken: async (userId) => {
        const { data, error: readError } = await ctx.supabaseAdmin
          .from('apple_auth_tokens')
          .select('refresh_token, client_id')
          .eq('user_id', userId)
          .maybeSingle();
        if (readError !== null) throw new Error('APPLE_TOKEN_READ_FAILED');
        return data === null
          ? null
          : { refreshToken: data.refresh_token as string, clientId: data.client_id as string };
      },
      deleteAuthUser: async (userId) => {
        const { error: deleteError } = await ctx.supabaseAdmin.auth.admin.deleteUser(userId);
        return {
          error:
            deleteError === null
              ? null
              : {
                  status: deleteError.status,
                  code: deleteError.code,
                  message: deleteError.message,
                },
        };
      },
    };
  },
});

Deno.serve(handler);
