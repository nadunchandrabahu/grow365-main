import { assertEquals, assertRejects } from 'jsr:@std/assert@1.0.13';

import {
  type AvatarBucket,
  AvatarRemovalError,
  MAX_ROUNDS,
  PAGE_SIZE,
  removeAvatarFolder,
} from './avatars.ts';

// A fake of supabase-js's `storage.from('avatars')`: a flat map of paths, listed by folder the way
// Storage lists them (file names relative to the prefix, folders without an id). Calls are
// recorded so the tests can check the user's prefix is the only one touched.

const ALICE = '00000000-0000-4000-8000-00000000a11c';
const BOB = '00000000-0000-4000-8000-000000000b0b';

type FakeOptions = {
  listError?: boolean;
  removeError?: boolean;
  /** Removes report success but delete nothing (as an RLS-filtered delete would). */
  removeIsNoop?: boolean;
};

function fakeBucket(paths: string[], options: FakeOptions = {}) {
  const files = new Set(paths);
  const lists: string[] = [];
  const removes: string[][] = [];
  const bucket: AvatarBucket = {
    list: (prefix, { limit, offset }) => {
      lists.push(prefix);
      if (options.listError) return Promise.resolve({ data: null, error: { message: 'boom' } });
      const inFolder = [...files]
        .filter((path) => path.startsWith(`${prefix}/`))
        .map((path) => path.slice(prefix.length + 1));
      const entries = new Map<string, { name: string; id: string | null }>();
      for (const rest of inFolder) {
        const [head, ...tail] = rest.split('/');
        entries.set(head, { name: head, id: tail.length === 0 ? `id-${head}` : null });
      }
      return Promise.resolve({
        data: [...entries.values()]
          .sort((a, b) => a.name.localeCompare(b.name))
          .slice(offset, offset + limit),
        error: null,
      });
    },
    remove: (toRemove) => {
      removes.push(toRemove);
      if (options.removeError) return Promise.resolve({ data: null, error: { message: 'boom' } });
      if (!options.removeIsNoop) toRemove.forEach((path) => files.delete(path));
      return Promise.resolve({ data: [], error: null });
    },
  };
  return { bucket, files, lists, removes };
}

Deno.test("removes every file in the user's folder and nothing else", async () => {
  const fake = fakeBucket([`${ALICE}/a.jpg`, `${ALICE}/b.jpg`, `${BOB}/c.jpg`]);

  const removed = await removeAvatarFolder(fake.bucket, ALICE);

  assertEquals(removed, 2);
  assertEquals([...fake.files], [`${BOB}/c.jpg`]);
  assertEquals(new Set(fake.lists), new Set([ALICE]), "only the user's own prefix is listed");
  assertEquals(fake.removes, [[`${ALICE}/a.jpg`, `${ALICE}/b.jpg`]]);
});

Deno.test('an empty folder removes nothing and succeeds', async () => {
  const fake = fakeBucket([`${BOB}/c.jpg`]);

  assertEquals(await removeAvatarFolder(fake.bucket, ALICE), 0);
  assertEquals(fake.removes, []);
});

Deno.test('works through more files than one page', async () => {
  const many = Array.from(
    { length: PAGE_SIZE * 2 + 5 },
    (_, i) => `${ALICE}/${String(i).padStart(4, '0')}.jpg`,
  );
  const fake = fakeBucket(many);

  assertEquals(await removeAvatarFolder(fake.bucket, ALICE), many.length);
  assertEquals(fake.files.size, 0);
  assertEquals(fake.removes.length, 3);
});

Deno.test('ignores folder placeholders (no id) so it never loops on them', async () => {
  const fake = fakeBucket([`${ALICE}/a.jpg`, `${ALICE}/nested/x.jpg`]);

  assertEquals(await removeAvatarFolder(fake.bucket, ALICE), 1);
  assertEquals(fake.removes, [[`${ALICE}/a.jpg`]]);
});

Deno.test('a list error fails the removal', async () => {
  const fake = fakeBucket([`${ALICE}/a.jpg`], { listError: true });

  const error = await assertRejects(
    () => removeAvatarFolder(fake.bucket, ALICE),
    AvatarRemovalError,
  );
  assertEquals(error.step, 'list');
});

Deno.test('a remove error fails the removal', async () => {
  const fake = fakeBucket([`${ALICE}/a.jpg`], { removeError: true });

  const error = await assertRejects(
    () => removeAvatarFolder(fake.bucket, ALICE),
    AvatarRemovalError,
  );
  assertEquals(error.step, 'remove');
});

Deno.test(
  'removes that silently delete nothing fail after a bounded number of rounds',
  async () => {
    const fake = fakeBucket([`${ALICE}/a.jpg`], { removeIsNoop: true });

    const error = await assertRejects(
      () => removeAvatarFolder(fake.bucket, ALICE),
      AvatarRemovalError,
    );
    assertEquals(error.step, 'stuck');
    assertEquals(fake.removes.length, MAX_ROUNDS);
  },
);
