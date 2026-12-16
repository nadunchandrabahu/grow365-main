// Removes every file in the caller's avatar folder `avatars/{user_id}/` (R10, task 5.1).
//
// Storage rows can't be deleted with SQL (Storage blocks direct deletes so files aren't orphaned),
// and deleting the auth user doesn't touch Storage, so delete-account does this through the
// Storage API first. The bucket client is injected (index.ts passes the service-role one), so
// the Deno tests use a fake and need no network.

/** The part of supabase-js's `storage.from('avatars')` this uses. */
export type AvatarBucket = {
  list: (
    prefix: string,
    options: { limit: number; offset: number },
  ) => Promise<{ data: { name: string; id: string | null }[] | null; error: unknown }>;
  remove: (paths: string[]) => Promise<{ data: unknown; error: unknown }>;
};

/** Files listed and removed per round. */
export const PAGE_SIZE = 100;
/** Rounds before giving up: far more than one person's avatar history, and never endless. */
export const MAX_ROUNDS = 20;

export class AvatarRemovalError extends Error {
  constructor(public readonly step: 'list' | 'remove' | 'stuck') {
    super(`avatar removal failed at ${step}`);
    this.name = 'AvatarRemovalError';
  }
}

/**
 * Lists the folder a page at a time and removes what it finds, until nothing is left. Throws
 * AvatarRemovalError when Storage reports an error, or when files remain after MAX_ROUNDS (for
 * example if removes were silently ignored). Returns how many files were removed.
 */
export async function removeAvatarFolder(bucket: AvatarBucket, userId: string): Promise<number> {
  let removed = 0;
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const { data, error } = await bucket.list(userId, { limit: PAGE_SIZE, offset: 0 });
    if (error !== null || data === null) throw new AvatarRemovalError('list');
    // Entries without an id are folder placeholders, not files. The bucket's policies only allow
    // files directly in the user's folder, so there are none to remove.
    const files = data
      .filter((entry) => entry.id !== null)
      .map((entry) => `${userId}/${entry.name}`);
    if (files.length === 0) return removed;
    const result = await bucket.remove(files);
    if (result.error !== null) throw new AvatarRemovalError('remove');
    removed += files.length;
  }
  throw new AvatarRemovalError('stuck');
}
