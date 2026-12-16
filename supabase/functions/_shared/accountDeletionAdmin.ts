// The deletion steps (accountDeletion.ts) bound to the admin client (the project's secret key,
// which the platform injects; never in code). Shared by delete-account and purge-closed-accounts
// so both delete an account the same way. Not unit-tested itself: it only maps each step to one
// supabase-js call; the steps' order and failure handling are tested through accountDeletion.ts.
import type { SupabaseContext } from 'npm:@supabase/server@1.9.2';

import type { DeletionSteps } from './accountDeletion.ts';
import { removeAvatarFolder } from './avatars.ts';
import { removeSoleGroupImages } from './groupImages.ts';

export type AdminClient = SupabaseContext['supabaseAdmin'];

export function adminDeletionSteps(admin: AdminClient): DeletionSteps {
  return {
    removeAvatars: (userId) => removeAvatarFolder(admin.storage.from('avatars'), userId),
    // Groups the person owns with nobody else in them: the trigger deletes them with the account.
    removeGroupImages: (userId) =>
      removeSoleGroupImages(
        {
          // The owner is a member, so 1 means nobody else; <= 1 also covers a drifted count and a
          // closed account's kept groups (0: their membership is set aside, 6.1aa).
          find: async (id) => {
            const { data, error } = await admin
              .from('groups')
              .select('id')
              .eq('owner_id', id)
              .lte('member_count', 1);
            if (error !== null || data === null) throw new Error('GROUPS_READ_FAILED');
            return data.map((row) => row.id as string);
          },
          clear: async (ids) => {
            const { error } = await admin.from('groups').update({ image_path: null }).in('id', ids);
            if (error !== null) throw new Error('GROUPS_CLEAR_FAILED');
          },
        },
        admin.storage.from('group-images'),
        userId,
      ),
    appleToken: async (userId) => {
      const { data, error } = await admin
        .from('apple_auth_tokens')
        .select('refresh_token, client_id')
        .eq('user_id', userId)
        .maybeSingle();
      if (error !== null) throw new Error('APPLE_TOKEN_READ_FAILED');
      return data === null
        ? null
        : { refreshToken: data.refresh_token as string, clientId: data.client_id as string };
    },
    deleteAuthUser: async (userId) => {
      const { error } = await admin.auth.admin.deleteUser(userId);
      return {
        error:
          error === null
            ? null
            : { status: error.status, code: error.code, message: error.message },
      };
    },
  };
}

/** The person's sign-in address (null without one); throws when it can't be read. */
export async function authEmail(admin: AdminClient, userId: string): Promise<string | null> {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error !== null) throw new Error('USER_READ_FAILED');
  return data.user?.email ?? null;
}

/** The person's time zone from their profile (UTC when unset); throws when it can't be read. */
export async function profileTimeZone(admin: AdminClient, userId: string): Promise<string> {
  const { data, error } = await admin
    .from('profiles')
    .select('timezone')
    .eq('id', userId)
    .maybeSingle();
  if (error !== null) throw new Error('PROFILE_READ_FAILED');
  return (data?.timezone as string | undefined) ?? 'UTC';
}
