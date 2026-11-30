// delete-account entry point: wires the real session check and Auth admin client into the pure
// handler (handler.ts). `@supabase/server` verifies the caller's JWT (auth mode 'user') and
// provides an admin client built from the project's secret key, which the platform injects;
// the key never appears in code or config.
import { createSupabaseContext } from 'npm:@supabase/server@1.9.2';

import { removeAvatarFolder } from './avatars.ts';
import { createDeleteAccountHandler } from './handler.ts';

const handler = createDeleteAccountHandler({
  authenticate: async (request) => {
    const { data: ctx, error } = await createSupabaseContext(request, { auth: 'user' });
    if (error !== null || ctx.userClaims === null) return null;
    return {
      userId: ctx.userClaims.id,
      removeAvatars: (userId) =>
        removeAvatarFolder(ctx.supabaseAdmin.storage.from('avatars'), userId),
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
