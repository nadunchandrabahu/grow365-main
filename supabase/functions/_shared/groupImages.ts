// Removes the pictures of groups that go with the caller's account (R10, task 6.1c).
//
// Before the auth user is deleted, a trigger hands each group the caller owns to its
// longest-standing admin or member, and deletes the groups nobody else is in. Those groups'
// pictures live in Storage (`group-images/{group_id}/`), which deleting rows never touches, so
// delete-account removes them first through the Storage API. Groups that live on keep their
// picture: it belongs to the group, like its name.
//
// Pure module: the query for those groups and the bucket client are injected (index.ts passes
// the service-role ones), so the Deno tests use fakes and need no network.

import { type AvatarBucket, removeAvatarFolder } from './avatars.ts';

/** The part of supabase-js's `storage.from('group-images')` this uses (same shape as avatars). */
export type GroupImageBucket = AvatarBucket;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class GroupImageRemovalError extends Error {
  constructor(public readonly step: 'query' | 'id' | 'clear') {
    super(`group image removal failed at ${step}`);
    this.name = 'GroupImageRemovalError';
  }
}

/** The two database calls this needs (index.ts wires the service-role ones). */
export type SoleGroups = {
  /** The groups the caller owns with nobody else in them. */
  find: (userId: string) => Promise<string[]>;
  /** Points those groups at no picture, before their files go. */
  clear: (groupIds: string[]) => Promise<void>;
};

/**
 * Removes every file in `group-images/{id}/` for each group that will be deleted with the account
 * (the caller owns it and is its only member). The groups' pictures are cleared first, so if the
 * account isn't deleted after all (or someone joins in between), no group is left pointing at a
 * missing file. Throws when a database call or Storage fails, or when an id isn't a group id
 * (never list a bucket's root by mistake). Returns how many files went.
 */
export async function removeSoleGroupImages(
  groups: SoleGroups,
  bucket: GroupImageBucket,
  userId: string,
): Promise<number> {
  let ids: string[];
  try {
    ids = await groups.find(userId);
  } catch {
    throw new GroupImageRemovalError('query');
  }
  if (!ids.every((id) => UUID.test(id))) throw new GroupImageRemovalError('id');
  if (ids.length === 0) return 0;
  try {
    await groups.clear(ids);
  } catch {
    throw new GroupImageRemovalError('clear');
  }
  let removed = 0;
  for (const id of ids) removed += await removeAvatarFolder(bucket, id);
  return removed;
}
