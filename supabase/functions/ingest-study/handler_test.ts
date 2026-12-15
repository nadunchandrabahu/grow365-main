import { assertEquals, assertNotEquals } from 'jsr:@std/assert@1.0.13';

import { createIngestHandler, type IngestDeps, type StudyRow } from './handler.ts';
import { sign } from './signature.ts';

// In-memory stand-ins for the studies table, the study-covers bucket and the network. The real
// ones are wired in index.ts and exercised against the local stack (PROGRESS, task 2.2).

const SECRET = 'handler-test-secret';
const NOW = 1_795_800_000;
const PAGE = 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh';
const OG_IMAGE = `${PAGE}/resources/1794782073725?asset_id=rendition`;
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const sampleHtml = await Deno.readTextFile(
  new URL('./fixtures/sample-page.property.html', import.meta.url),
);

type World = {
  studies: Map<string, StudyRow>;
  objects: Map<string, { bytes: Uint8Array; contentType: string }>;
  pages: Map<string, string | Error>;
  images: Map<string, { status: number; contentType: string; bytes: Uint8Array } | Error>;
  logs: { event: string; fields: Record<string, unknown> }[];
  signedUploads: string[];
};

/** The fake table's key: a date holds one daily study and one special per label (any case). */
function key(date: string, special: string | null): string {
  return `${date}|${special?.toLowerCase() ?? ''}`;
}

function world(): World {
  return {
    studies: new Map(),
    objects: new Map(),
    pages: new Map([[PAGE, sampleHtml]]),
    images: new Map([[OG_IMAGE, { status: 200, contentType: 'image/jpeg', bytes: JPEG }]]),
    logs: [],
    signedUploads: [],
  };
}

function deps(w: World, overrides: Partial<IngestDeps> = {}): IngestDeps {
  let nextId = 1;
  let nextVersion = 1;
  return {
    secret: SECRET,
    nowSeconds: () => NOW,
    studies: {
      find: (date, special) => Promise.resolve(w.studies.get(key(date, special)) ?? null),
      save: (row, id) => {
        const existing = [...w.studies.values()].find((s) => s.id === id);
        if (existing) w.studies.delete(key(existing.study_date, existing.special_label));
        const saved: StudyRow = {
          id: existing?.id ?? `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`,
          cover_path: existing?.cover_path ?? null,
          ...row,
        };
        w.studies.set(key(row.study_date, row.special_label), saved);
        return Promise.resolve({ id: saved.id });
      },
      setCoverPath: (id, path) => {
        const row = [...w.studies.values()].find((s) => s.id === id);
        if (row) row.cover_path = path;
        return Promise.resolve();
      },
    },
    covers: {
      put: (path, bytes, contentType) => {
        w.objects.set(path, { bytes, contentType });
        return Promise.resolve();
      },
      createSignedUpload: (path) => {
        w.signedUploads.push(path);
        return Promise.resolve({ signedUrl: `https://storage.test/upload/${path}?token=t` });
      },
      exists: (path) => Promise.resolve(w.objects.has(path)),
      move: (from, to) => {
        const object = w.objects.get(from);
        if (object === undefined) return Promise.reject(new Error('not found'));
        w.objects.delete(from);
        w.objects.set(to, object);
        return Promise.resolve();
      },
      remove: (path) => {
        w.objects.delete(path);
        return Promise.resolve();
      },
    },
    // Real versions are random (index.ts); here they count, so tests can name the files.
    coverVersion: () => `v${nextVersion++}`,
    fetchPage: (url) => {
      const page = w.pages.get(url);
      if (page === undefined) return Promise.reject(new Error('404'));
      return page instanceof Error ? Promise.reject(page) : Promise.resolve(page);
    },
    fetchImage: (url) => {
      const image = w.images.get(url);
      if (image === undefined)
        return Promise.resolve({ status: 404, contentType: 'text/html', bytes: new Uint8Array() });
      return image instanceof Error ? Promise.reject(image) : Promise.resolve(image);
    },
    log: (event, fields) => w.logs.push({ event, fields }),
    ...overrides,
  };
}

async function signedRequest(
  body: unknown,
  opts: { timestamp?: number; secret?: string; method?: string } = {},
) {
  const text = JSON.stringify(body);
  const timestamp = String(opts.timestamp ?? NOW);
  return new Request('http://localhost/functions/v1/ingest-study', {
    method: opts.method ?? 'POST',
    headers: {
      'content-type': 'application/json',
      'x-grow365-timestamp': timestamp,
      'x-grow365-signature': await sign(opts.secret ?? SECRET, timestamp, text),
    },
    body: opts.method === 'GET' ? undefined : text,
  });
}

const ROW = {
  action: 'upsert',
  study_date: '2026-12-01',
  title: 'Walking in the Light',
  express_url: `${PAGE}?utm=1`,
  scripture_ref: '1 John 1:5-7',
  source_row: 14,
};

async function json(response: Response) {
  return (await response.json()) as Record<string, unknown>;
}

// --- Authentication -----------------------------------------------------------------------

Deno.test('rejects a bad signature and writes nothing', async () => {
  const w = world();
  const response = await createIngestHandler(deps(w))(
    await signedRequest(ROW, { secret: 'wrong' }),
  );
  assertEquals(response.status, 401);
  assertEquals((await json(response)).error, {
    code: 'BAD_SIGNATURE',
    message: 'The request signature is wrong. Check the shared secret in Script Properties.',
  });
  assertEquals(w.studies.size, 0);
});

Deno.test('rejects a replayed request with an old timestamp', async () => {
  const w = world();
  const response = await createIngestHandler(deps(w))(
    await signedRequest(ROW, { timestamp: NOW - 301 }),
  );
  assertEquals(response.status, 401);
  assertEquals(((await json(response)).error as { code: string }).code, 'STALE_TIMESTAMP');
  assertEquals(w.studies.size, 0);
});

Deno.test('only accepts POST', async () => {
  const response = await createIngestHandler(deps(world()))(
    await signedRequest(ROW, { method: 'GET' }),
  );
  assertEquals(response.status, 405);
});

Deno.test('checks the signature before reading the body', async () => {
  const request = new Request('http://localhost/functions/v1/ingest-study', {
    method: 'POST',
    headers: { 'x-grow365-timestamp': String(NOW), 'x-grow365-signature': '00'.repeat(32) },
    body: 'not json at all',
  });
  const response = await createIngestHandler(deps(world()))(request);
  assertEquals(response.status, 401);
});

// --- Validation --------------------------------------------------------------------------

Deno.test('explains invalid rows in plain words (for the Sheet)', async () => {
  const w = world();
  const response = await createIngestHandler(deps(w))(
    await signedRequest({ ...ROW, express_url: 'https://example.com/study' }),
  );
  assertEquals(response.status, 422);
  const error = (await json(response)).error as { code: string; message: string };
  assertEquals(error.code, 'INVALID_INPUT');
  assertEquals(error.message.startsWith('The Adobe Express link'), true);
  assertEquals(w.studies.size, 0);
});

Deno.test('rejects a signed body that is not JSON', async () => {
  const text = 'not json';
  const request = new Request('http://localhost/functions/v1/ingest-study', {
    method: 'POST',
    headers: {
      'x-grow365-timestamp': String(NOW),
      'x-grow365-signature': await sign(SECRET, String(NOW), text),
    },
    body: text,
  });
  const response = await createIngestHandler(deps(world()))(request);
  assertEquals(response.status, 422);
});

// --- Upsert and the og:image cover ---------------------------------------------------------

Deno.test('creates a study with the normalised link and copies the og:image cover', async () => {
  const w = world();
  const response = await createIngestHandler(deps(w))(await signedRequest(ROW));
  assertEquals(response.status, 200);
  const body = await json(response);
  assertEquals(body.status, 'created');
  assertEquals(body.warnings, []);

  const row = w.studies.get('2026-12-01|');
  assertEquals(body.study_id, row?.id);
  assertEquals(row?.express_url, PAGE);
  assertEquals(row?.title, 'Walking in the Light');
  assertEquals(row?.is_published, true);
  assertEquals(row?.cover_path, '2026-12-01-v1.jpg');
  assertEquals(w.objects.get('2026-12-01-v1.jpg'), { bytes: JPEG, contentType: 'image/jpeg' });
});

Deno.test('re-sending the same date updates that study and logs what changed', async () => {
  const w = world();
  const handler = createIngestHandler(deps(w));
  const first = await json(await handler(await signedRequest(ROW)));
  const second = await json(
    await handler(
      await signedRequest({ ...ROW, title: 'Walking in the Light (revised)', is_published: false }),
    ),
  );

  assertEquals(second.status, 'updated');
  assertEquals(second.study_id, first.study_id);
  assertEquals(w.studies.size, 1);
  assertEquals(w.studies.get('2026-12-01|')?.title, 'Walking in the Light (revised)');
  assertEquals(w.studies.get('2026-12-01|')?.is_published, false);
  assertEquals(w.logs.find((entry) => entry.event === 'study_updated')?.fields, {
    study_date: '2026-12-01',
    special: false,
    changed: ['title', 'is_published'],
  });
});

// --- Specials (6.1g, SPEC R14) ------------------------------------------------------------

Deno.test('a special and the daily study can share a date, each with its own cover', async () => {
  const w = world();
  const handler = createIngestHandler(deps(w));
  const daily = await json(await handler(await signedRequest(ROW)));
  const special = await json(
    await handler(
      await signedRequest({ ...ROW, title: 'The Word became flesh', special: 'Christmas' }),
    ),
  );

  assertEquals([daily.status, special.status], ['created', 'created']);
  assertNotEquals(special.study_id, daily.study_id);
  assertEquals(w.studies.size, 2);
  assertEquals(w.studies.get('2026-12-01|')?.special_label, null);
  assertEquals(w.studies.get('2026-12-01|christmas')?.special_label, 'Christmas');
  assertEquals(w.studies.get('2026-12-01|')?.cover_path, '2026-12-01-v1.jpg');
  assertEquals(w.studies.get('2026-12-01|christmas')?.cover_path, '2026-12-01-christmas-v2.jpg');
  assertEquals(w.objects.has('2026-12-01-christmas-v2.jpg'), true);
});

Deno.test('"No" in the Special column is a daily study', async () => {
  const w = world();
  const response = await json(
    await createIngestHandler(deps(w))(await signedRequest({ ...ROW, special: 'No' })),
  );
  assertEquals(response.status, 'created');
  assertEquals(w.studies.get('2026-12-01|')?.special_label, null);
});

Deno.test(
  're-sending a special matches its label in any case and keeps the new spelling',
  async () => {
    const w = world();
    const handler = createIngestHandler(deps(w));
    const first = await json(await handler(await signedRequest({ ...ROW, special: 'easter' })));
    const second = await json(await handler(await signedRequest({ ...ROW, special: 'Easter' })));

    assertEquals(second.status, 'updated');
    assertEquals(second.study_id, first.study_id);
    assertEquals(w.studies.size, 1);
    assertEquals(w.studies.get('2026-12-01|easter')?.special_label, 'Easter');
    assertEquals(w.logs.find((entry) => entry.event === 'study_updated')?.fields, {
      study_date: '2026-12-01',
      special: true,
      changed: ['special_label'],
    });
  },
);

Deno.test('an uploaded cover for a special is finalised on the special', async () => {
  const w = world();
  const handler = createIngestHandler(deps(w));
  await handler(await signedRequest(ROW));
  const first = await json(
    await handler(
      await signedRequest({
        ...ROW,
        special: 'New Year',
        cover: 'upload',
        cover_type: 'image/png',
      }),
    ),
  );
  assertEquals(first.upload, {
    path: 'incoming/2026-12-01-new-year.png',
    signed_url: 'https://storage.test/upload/incoming/2026-12-01-new-year.png?token=t',
  });

  w.objects.set('incoming/2026-12-01-new-year.png', {
    bytes: new Uint8Array([1]),
    contentType: 'image/png',
  });
  const done = await json(
    await handler(
      await signedRequest({
        action: 'finalise_cover',
        study_date: '2026-12-01',
        special: 'New Year',
        cover_type: 'image/png',
      }),
    ),
  );
  assertEquals(done.status, 'cover_saved');
  assertEquals(done.study_id, first.study_id);
  assertEquals(w.studies.get('2026-12-01|new year')?.cover_path, '2026-12-01-new-year-v2.png');
  assertEquals(
    w.studies.get('2026-12-01|')?.cover_path,
    '2026-12-01-v1.jpg',
    'the daily keeps its own',
  );
});

Deno.test('re-syncing an unchanged row is safe and keeps the existing cover', async () => {
  const w = world();
  const handler = createIngestHandler(deps(w));
  await handler(await signedRequest(ROW));
  w.objects.clear();
  const again = await json(await handler(await signedRequest(ROW)));

  assertEquals(again.status, 'unchanged');
  assertEquals(w.studies.get('2026-12-01|')?.cover_path, '2026-12-01-v1.jpg');
  assertEquals(w.objects.size, 0, 'the cover is not fetched again');
});

Deno.test('a new link fetches a new og:image cover', async () => {
  const w = world();
  const handler = createIngestHandler(deps(w));
  await handler(await signedRequest(ROW));
  const other = 'https://new.express.adobe.com/webpage/OtherStudy1';
  w.pages.set(
    other,
    '<meta property="og:image" content="https://new.express.adobe.com/webpage/OtherStudy1/resources/2">',
  );
  w.images.set('https://new.express.adobe.com/webpage/OtherStudy1/resources/2', {
    status: 200,
    contentType: 'image/png',
    bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
  });
  const body = await json(await handler(await signedRequest({ ...ROW, express_url: other })));

  assertEquals(body.status, 'updated');
  // A new name, so phones and the CDN can't keep showing the old picture; the old file goes.
  assertEquals(w.studies.get('2026-12-01|')?.cover_path, '2026-12-01-v2.png');
  assertEquals([...w.objects.keys()], ['2026-12-01-v2.png']);
});

Deno.test('a page without an image still saves the study, with a warning', async () => {
  const w = world();
  w.pages.set(PAGE, '<html><head><title>No image</title></head></html>');
  const body = await json(await createIngestHandler(deps(w))(await signedRequest(ROW)));

  assertEquals(body.status, 'created');
  assertEquals(w.studies.get('2026-12-01|')?.cover_path, null);
  assertEquals(body.warnings, [
    {
      code: 'COVER_NOT_FOUND',
      message:
        'The study page has no preview image. Add a cover image in the form, or set one in Adobe Express.',
    },
  ]);
});

Deno.test('an unreachable page or image still saves the study, with a warning', async () => {
  for (const [label, setup, code] of [
    ['page down', (w: World) => w.pages.set(PAGE, new Error('timeout')), 'PAGE_UNREACHABLE'],
    ['image 404', (w: World) => w.images.delete(OG_IMAGE), 'COVER_DOWNLOAD_FAILED'],
    [
      'not an image',
      (w: World) => w.images.set(OG_IMAGE, { status: 200, contentType: 'text/html', bytes: JPEG }),
      'COVER_DOWNLOAD_FAILED',
    ],
    [
      'too big',
      (w: World) =>
        w.images.set(OG_IMAGE, {
          status: 200,
          contentType: 'image/jpeg',
          bytes: new Uint8Array(5 * 1024 * 1024 + 1),
        }),
      'COVER_TOO_LARGE',
    ],
  ] as const) {
    const w = world();
    setup(w);
    const body = await json(await createIngestHandler(deps(w))(await signedRequest(ROW)));
    assertEquals(body.status, 'created', label);
    assertEquals(w.studies.get('2026-12-01|')?.cover_path, null, label);
    assertEquals(
      (body.warnings as { code: string }[]).map((x) => x.code),
      [code],
      label,
    );
  }
});

Deno.test('copies an og:image cover of up to 5 MB', async () => {
  const w = world();
  const big = new Uint8Array(5 * 1024 * 1024);
  w.images.set(OG_IMAGE, { status: 200, contentType: 'image/jpeg', bytes: big });
  const body = await json(await createIngestHandler(deps(w))(await signedRequest(ROW)));

  assertEquals(body.warnings, []);
  assertEquals(w.studies.get('2026-12-01|')?.cover_path, '2026-12-01-v1.jpg');
  assertEquals(w.objects.get('2026-12-01-v1.jpg')?.bytes.byteLength, 5 * 1024 * 1024);
});

// --- Uploaded cover: signed upload, then finalise -------------------------------------------

Deno.test(
  'a row with a cover file gets a signed upload URL, then finalise sets the cover',
  async () => {
    const w = world();
    const handler = createIngestHandler(deps(w));
    const first = await json(
      await handler(await signedRequest({ ...ROW, cover: 'upload', cover_type: 'image/png' })),
    );

    assertEquals(first.status, 'awaiting_cover');
    assertEquals(first.upload, {
      path: 'incoming/2026-12-01.png',
      signed_url: 'https://storage.test/upload/incoming/2026-12-01.png?token=t',
    });
    assertEquals(
      w.studies.get('2026-12-01|')?.cover_path,
      null,
      'no og:image copy when a file is coming',
    );

    // Apps Script uploads the Drive file to the signed URL…
    w.objects.set('incoming/2026-12-01.png', {
      bytes: new Uint8Array([1]),
      contentType: 'image/png',
    });
    // …then asks to finalise.
    const done = await json(
      await handler(
        await signedRequest({
          action: 'finalise_cover',
          study_date: '2026-12-01',
          cover_type: 'image/png',
        }),
      ),
    );
    assertEquals(done.status, 'cover_saved');
    assertEquals(done.study_id, first.study_id);
    assertEquals(w.studies.get('2026-12-01|')?.cover_path, '2026-12-01-v1.png');
    assertEquals([...w.objects.keys()], ['2026-12-01-v1.png'], 'nothing left in incoming');
  },
);

// --- Replacing a study's cover (bug, 2026-12-15) --------------------------------------------
// A new cover for the same date used to overwrite the same file name, so the address the app
// loads never changed and phones (and the CDN) kept showing the old picture.

Deno.test(
  'a new uploaded cover replaces the old one under a new name, and the old file goes',
  async () => {
    const w = world();
    const handler = createIngestHandler(deps(w));
    await handler(await signedRequest(ROW));
    assertEquals(w.studies.get('2026-12-01|')?.cover_path, '2026-12-01-v1.jpg');

    const first = await json(
      await handler(
        await signedRequest({
          ...ROW,
          title: 'A different study',
          cover: 'upload',
          cover_type: 'image/jpeg',
        }),
      ),
    );
    assertEquals((first.upload as { path: string }).path, 'incoming/2026-12-01.jpg');
    // Until it's finalised, the live cover is untouched.
    assertEquals(w.studies.get('2026-12-01|')?.cover_path, '2026-12-01-v1.jpg');
    assertEquals(w.objects.get('2026-12-01-v1.jpg')?.bytes, JPEG);

    const fresh = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9]);
    w.objects.set('incoming/2026-12-01.jpg', { bytes: fresh, contentType: 'image/jpeg' });
    const done = await json(
      await handler(
        await signedRequest({
          action: 'finalise_cover',
          study_date: '2026-12-01',
          cover_type: 'image/jpeg',
        }),
      ),
    );
    assertEquals(done.status, 'cover_saved');
    assertEquals(w.studies.get('2026-12-01|')?.cover_path, '2026-12-01-v2.jpg');
    assertEquals(w.studies.get('2026-12-01|')?.title, 'A different study');
    assertEquals([...w.objects.keys()], ['2026-12-01-v2.jpg']);
    assertEquals(w.objects.get('2026-12-01-v2.jpg')?.bytes, fresh);
  },
);

Deno.test('a cover from before versioned names is replaced and removed too', async () => {
  const w = world();
  w.studies.set('2026-12-01|', {
    id: '00000000-0000-4000-8000-0000000000aa',
    study_date: '2026-12-01',
    title: 'Walking in the Light',
    express_url: PAGE,
    scripture_ref: null,
    summary: null,
    special_label: null,
    is_published: true,
    source_row: 2,
    cover_path: '2026-12-01.jpg',
  });
  w.objects.set('2026-12-01.jpg', { bytes: JPEG, contentType: 'image/jpeg' });
  const handler = createIngestHandler(deps(w));
  await handler(await signedRequest({ ...ROW, cover: 'upload', cover_type: 'image/jpeg' }));
  // The old name is the old upload path; the upload no longer lands on it.
  assertEquals(w.objects.get('2026-12-01.jpg')?.bytes, JPEG);
  w.objects.set('incoming/2026-12-01.jpg', {
    bytes: new Uint8Array([7]),
    contentType: 'image/jpeg',
  });
  await handler(
    await signedRequest({
      action: 'finalise_cover',
      study_date: '2026-12-01',
      cover_type: 'image/jpeg',
    }),
  );
  assertEquals(w.studies.get('2026-12-01|')?.cover_path, '2026-12-01-v1.jpg');
  assertEquals([...w.objects.keys()], ['2026-12-01-v1.jpg']);
});

Deno.test("the new cover is kept even when the old file can't be removed", async () => {
  const w = world();
  const base = deps(w);
  const handler = createIngestHandler({
    ...base,
    covers: { ...base.covers, remove: () => Promise.reject(new Error('storage down')) },
  });
  await handler(await signedRequest(ROW));
  const other = 'https://new.express.adobe.com/webpage/OtherStudy1';
  w.pages.set(
    other,
    '<meta property="og:image" content="https://new.express.adobe.com/webpage/OtherStudy1/resources/3">',
  );
  w.images.set('https://new.express.adobe.com/webpage/OtherStudy1/resources/3', {
    status: 200,
    contentType: 'image/jpeg',
    bytes: new Uint8Array([0xff, 0xd8, 1]),
  });
  const body = await json(await handler(await signedRequest({ ...ROW, express_url: other })));
  assertEquals(body.warnings, []);
  assertEquals(w.studies.get('2026-12-01|')?.cover_path, '2026-12-01-v2.jpg');
  assertEquals(w.logs.find((entry) => entry.event === 'old_cover_not_removed')?.fields, {
    study_date: '2026-12-01',
    path: '2026-12-01-v1.jpg',
  });
});

Deno.test('finalise refuses when the file never arrived', async () => {
  const w = world();
  const handler = createIngestHandler(deps(w));
  await handler(await signedRequest({ ...ROW, cover: 'upload', cover_type: 'image/jpeg' }));
  const response = await handler(
    await signedRequest({
      action: 'finalise_cover',
      study_date: '2026-12-01',
      cover_type: 'image/jpeg',
    }),
  );
  assertEquals(response.status, 422);
  assertEquals(((await json(response)).error as { code: string }).code, 'COVER_NOT_UPLOADED');
});

Deno.test('finalise for a date with no study is refused', async () => {
  const response = await createIngestHandler(deps(world()))(
    await signedRequest({
      action: 'finalise_cover',
      study_date: '2026-12-09',
      cover_type: 'image/jpeg',
    }),
  );
  assertEquals(response.status, 404);
  assertEquals(((await json(response)).error as { code: string }).code, 'STUDY_NOT_FOUND');
});

// --- Failures ------------------------------------------------------------------------------

Deno.test('a database failure is reported without internal details', async () => {
  const w = world();
  const response = await createIngestHandler(
    deps(w, {
      studies: {
        find: () => Promise.resolve(null),
        save: () => Promise.reject(new Error('connection refused at 10.0.0.5:5432')),
        setCoverPath: () => Promise.resolve(),
      },
    }),
  )(await signedRequest(ROW));
  const text = await response.text();
  assertEquals(response.status, 500);
  assertEquals(text.includes('10.0.0.5'), false);
  assertEquals((JSON.parse(text) as { error: { code: string } }).error.code, 'SAVE_FAILED');
});

Deno.test('a missing secret refuses every request (misconfiguration fails closed)', async () => {
  const response = await createIngestHandler(deps(world(), { secret: '' }))(
    await signedRequest(ROW, { secret: 'whatever-the-caller-used' }),
  );
  assertEquals(response.status, 401);
});
