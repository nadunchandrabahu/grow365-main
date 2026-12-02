import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { invalidateGroups } from '@/features/groups/api/groups';
import type { AppSupabaseClient } from '@/lib/supabase';

/**
 * A group's picture (task 6.1c; SPEC R5, §4). The owner and admins upload a prepared JPEG into
 * the group's folder of the public group-images bucket, then point the group at it with
 * set_group_image, which returns the previous picture so its file can go. Every picture gets a
 * new path (never overwritten), so caches never show an old one. Removing old files is best
 * effort: a leftover has an unguessable name and nothing points at it.
 */

export const GROUP_IMAGES_BUCKET = 'group-images';

/** A fresh, unguessable path in the group's folder: `{group_id}/{uuid}.jpg`. */
export function newGroupImagePath(groupId: string, uuid: string = Crypto.randomUUID()): string {
  return `${groupId}/${uuid}.jpg`;
}

const previousPath = z.string().nullable();

async function setGroupImage(
  client: AppSupabaseClient,
  groupId: string,
  path: string | null,
): Promise<string | null> {
  const { data, error } = await client.rpc('set_group_image', {
    p_group_id: groupId,
    // The generated type has no null; the server takes null as "remove the picture".
    p_path: path as string,
  });
  if (error) throw error;
  return previousPath.parse(data ?? null);
}

/** Best effort (see above): failures are ignored. */
async function removeFile(client: AppSupabaseClient, path: string | null): Promise<void> {
  if (path === null) return;
  try {
    await client.storage.from(GROUP_IMAGES_BUCKET).remove([path]);
  } catch {
    // Ignored on purpose.
  }
}

/**
 * Clears a group's picture and removes its file. Used before the owner deletes the group or
 * leaves it as the last member, so the file goes with the group (R10).
 */
export async function clearGroupImage(client: AppSupabaseClient, groupId: string): Promise<void> {
  const previous = await setGroupImage(client, groupId, null);
  await removeFile(client, previous);
}

/**
 * Uploads a prepared picture under a new path and makes it the group's picture, then removes the
 * old file. If the group can't be pointed at it, the new file is removed again.
 */
export function useSetGroupImage() {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ groupId, bytes }: { groupId: string; bytes: ArrayBuffer }) => {
      const path = newGroupImagePath(groupId);
      const upload = await client.storage.from(GROUP_IMAGES_BUCKET).upload(path, bytes, {
        contentType: 'image/jpeg',
        cacheControl: '31536000',
        upsert: false,
      });
      if (upload.error) throw upload.error;
      let previous: string | null;
      try {
        previous = await setGroupImage(client, groupId, path);
      } catch (error) {
        await removeFile(client, path);
        throw error;
      }
      if (previous !== path) await removeFile(client, previous);
    },
    onSuccess: () => invalidateGroups(queryClient),
  });
}

/** Removes the group's picture (owner or admin); the group shows its first letter again. */
export function useRemoveGroupImage() {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (groupId: string) => clearGroupImage(client, groupId),
    onSuccess: () => invalidateGroups(queryClient),
  });
}

/**
 * Moderators remove a reported group's picture (resolve_report 'remove_group_image'), then its
 * file. The path is read from the group before resolving, since the server clears it.
 */
export async function removeReportedGroupImageFile(
  client: AppSupabaseClient,
  path: string | null,
): Promise<void> {
  await removeFile(client, path);
}
