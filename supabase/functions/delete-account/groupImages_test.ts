import { assertEquals, assertRejects } from 'jsr:@std/assert@1.0.13';

import { AvatarRemovalError } from './avatars.ts';
import {
  type GroupImageBucket,
  GroupImageRemovalError,
  removeSoleGroupImages,
  type SoleGroups,
} from './groupImages.ts';

/** Sole groups that answer `ids`, recording what was cleared and when (in `log`). */
function soleGroups(
  ids: string[] | Error,
  log: string[] = [],
  clearFails = false,
): SoleGroups & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    find: (userId) => {
      asked.push(userId);
      return ids instanceof Error ? Promise.reject(ids) : Promise.resolve(ids);
    },
    clear: (groupIds) => {
      log.push(`clear:${groupIds.join(',')}`);
      return clearFails ? Promise.reject(new Error('db down')) : Promise.resolve();
    },
  };
}

// A fake of supabase-js's `storage.from('group-images')`, as in avatars_test.ts: a flat set of
// paths listed by folder (file names relative to the prefix).

const ALICE = '00000000-0000-4000-8000-00000000a11c';
const G1 = '00000000-0000-4000-8000-0000000000a1';
const G2 = '00000000-0000-4000-8000-0000000000b2';
const KEPT = '00000000-0000-4000-8000-0000000000c3';

function fakeBucket(paths: string[], options: { listError?: boolean } = {}) {
  const files = new Set(paths);
  const lists: string[] = [];
  const bucket: GroupImageBucket = {
    list: (prefix, { limit, offset }) => {
      lists.push(prefix);
      if (options.listError) return Promise.resolve({ data: null, error: { message: 'boom' } });
      const names = [...files]
        .filter((path) => path.startsWith(`${prefix}/`))
        .map((path) => path.slice(prefix.length + 1))
        .sort()
        .slice(offset, offset + limit);
      return Promise.resolve({
        data: names.map((name) => ({ name, id: `id-${name}` })),
        error: null,
      });
    },
    remove: (toRemove) => {
      toRemove.forEach((path) => files.delete(path));
      return Promise.resolve({ data: [], error: null });
    },
  };
  return { bucket, files, lists };
}

Deno.test(
  'removes the pictures of the groups that go with the account, and no others',
  async () => {
    const fake = fakeBucket([`${G1}/a.jpg`, `${G1}/b.jpg`, `${G2}/c.jpg`, `${KEPT}/d.jpg`]);
    const log: string[] = [];
    const groups = soleGroups([G1, G2], log);
    const list = fake.bucket.list;
    fake.bucket.list = (prefix, options) => {
      log.push(`list:${prefix}`);
      return list(prefix, options);
    };

    const removed = await removeSoleGroupImages(groups, fake.bucket, ALICE);

    assertEquals(removed, 3);
    assertEquals(groups.asked, [ALICE]);
    assertEquals(log[0], `clear:${G1},${G2}`, 'the pictures are cleared before any file goes');
    assertEquals([...fake.files], [`${KEPT}/d.jpg`], 'a group that lives on keeps its picture');
    assertEquals(fake.lists.includes(KEPT), false);
  },
);

Deno.test('does nothing when no group goes with the account', async () => {
  const fake = fakeBucket([`${KEPT}/d.jpg`]);

  const log: string[] = [];
  const removed = await removeSoleGroupImages(soleGroups([], log), fake.bucket, ALICE);

  assertEquals(removed, 0);
  assertEquals(fake.lists, []);
  assertEquals(log, [], 'nothing to clear');
});

Deno.test('fails when the groups cannot be read', async () => {
  const fake = fakeBucket([`${G1}/a.jpg`]);

  await assertRejects(
    () => removeSoleGroupImages(soleGroups(new Error('db down')), fake.bucket, ALICE),
    GroupImageRemovalError,
  );
  assertEquals(fake.files.size, 1);
});

Deno.test('never lists the bucket root for an id that is not a group id', async () => {
  const fake = fakeBucket([`${G1}/a.jpg`]);

  await assertRejects(
    () => removeSoleGroupImages(soleGroups([G1, '']), fake.bucket, ALICE),
    GroupImageRemovalError,
  );
  assertEquals(fake.lists, []);
  assertEquals(fake.files.size, 1);
});

Deno.test('fails when Storage fails', async () => {
  const fake = fakeBucket([`${G1}/a.jpg`], { listError: true });

  await assertRejects(
    () => removeSoleGroupImages(soleGroups([G1]), fake.bucket, ALICE),
    AvatarRemovalError,
  );
});

Deno.test('fails, removing no files, when the pictures cannot be cleared', async () => {
  const fake = fakeBucket([`${G1}/a.jpg`]);

  await assertRejects(
    () => removeSoleGroupImages(soleGroups([G1], [], true), fake.bucket, ALICE),
    GroupImageRemovalError,
  );
  assertEquals(fake.lists, []);
  assertEquals(fake.files.size, 1);
});
