import { assertEquals } from 'jsr:@std/assert@1.0.13';

import {
  CACHE_DAYS,
  type Caller,
  createLinkPreviewHandler,
  type LinkPreviewDeps,
  MAX_BYTES,
  MAX_REDIRECTS,
  type Preview,
} from './handler.ts';

// The handler is pure: the session, database and fetch are injected, so these tests need no
// network, keys or running stack. index.ts wires the real ones.

const POSTER = '00000000-0000-4000-8000-0000000000aa';
const MEMBER = '00000000-0000-4000-8000-0000000000bb';
const NOW = new Date('2026-12-15T09:00:00Z');
const ID = 'dQw4w9WgXcQ';

type Page = { status?: number; type?: string; body?: string; location?: string };

function setup(pages: Record<string, Page> = {}, saved: Preview[] = []) {
  const fetched: string[] = [];
  const store = new Map<string, { preview: Preview; at: Date }>();
  for (const preview of saved) store.set(preview.url, { preview, at: NOW });
  const caller = (userId: string): Caller => ({
    userId,
    isPoster: () => Promise.resolve(userId === POSTER),
    cached: (url, since) => {
      const row = store.get(url);
      return Promise.resolve(row !== undefined && row.at >= since ? row.preview : null);
    },
    save: (preview) => {
      store.set(preview.url, { preview, at: NOW });
      return Promise.resolve();
    },
  });
  const deps: LinkPreviewDeps = {
    authenticate: (request) => {
      const auth = request.headers.get('authorization');
      return Promise.resolve(
        auth === 'Bearer poster'
          ? caller(POSTER)
          : auth === 'Bearer member'
            ? caller(MEMBER)
            : null,
      );
    },
    fetch: (input) => {
      const url = String(input);
      fetched.push(url);
      const page = pages[url];
      if (page === undefined) return Promise.reject(new TypeError('network'));
      const headers = new Headers({ 'content-type': page.type ?? 'text/html; charset=utf-8' });
      if (page.location) headers.set('location', page.location);
      return Promise.resolve(
        new Response(page.body ?? '', { status: page.status ?? 200, headers }),
      );
    },
    now: () => NOW,
  };
  return { handler: createLinkPreviewHandler(deps), fetched, store };
}

function post(body: unknown, auth = 'poster', method = 'POST') {
  return new Request('http://localhost/link-preview', {
    method,
    headers: { authorization: `Bearer ${auth}`, 'content-type': 'application/json' },
    body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
}

async function code(response: Response) {
  return { status: response.status, code: (await response.json()).error?.code };
}

const OG = `<head><meta property="og:title" content="Easter Sunday"><meta property="og:description" content="Join us.">
<meta property="og:image" content="https://example.org/e.jpg"><meta property="og:site_name" content="Grow"></head>`;

Deno.test('a poster gets a page preview, and it is saved for everyone', async () => {
  const { handler, store } = setup({ 'https://example.org/easter': { body: OG } });
  const response = await handler(post({ url: 'https://example.org/easter' }));
  assertEquals(response.status, 200);
  const expected: Preview = {
    url: 'https://example.org/easter',
    kind: 'page',
    title: 'Easter Sunday',
    description: 'Join us.',
    imageUrl: 'https://example.org/e.jpg',
    siteName: 'Grow',
  };
  assertEquals(await response.json(), { preview: expected });
  assertEquals(store.get('https://example.org/easter')?.preview, expected);
});

Deno.test('the site name falls back to the host', async () => {
  const { handler } = setup({
    'https://www.example.org/a': { body: '<title>Only a title</title>' },
  });
  const { preview } = await (await handler(post({ url: 'https://www.example.org/a' }))).json();
  assertEquals(preview.siteName, 'example.org');
});

Deno.test('a YouTube link reads oEmbed and uses the video thumbnail', async () => {
  const oembed = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${ID}`)}`;
  const { handler, fetched } = setup({
    [oembed]: {
      type: 'application/json',
      body: JSON.stringify({ title: 'Easter message', author_name: 'Grow Ministries' }),
    },
  });
  const { preview } = await (await handler(post({ url: `https://youtu.be/${ID}?si=x` }))).json();
  assertEquals(preview, {
    url: `https://youtu.be/${ID}?si=x`,
    kind: 'video',
    title: 'Easter message',
    description: 'Grow Ministries',
    imageUrl: `https://i.ytimg.com/vi/${ID}/hqdefault.jpg`,
    siteName: 'YouTube',
  });
  assertEquals(fetched, [oembed]);
});

Deno.test('a YouTube video oEmbed can’t describe still gets a card', async () => {
  const { handler } = setup();
  const { preview } = await (
    await handler(post({ url: `https://www.youtube.com/watch?v=${ID}` }))
  ).json();
  assertEquals(preview.kind, 'video');
  assertEquals(preview.title, null);
  assertEquals(preview.imageUrl, `https://i.ytimg.com/vi/${ID}/hqdefault.jpg`);
});

Deno.test(
  'a fresh saved preview is returned without fetching again; an old one is read again',
  async () => {
    const old: Preview = {
      url: 'https://example.org/easter',
      kind: 'page',
      title: 'Old',
      description: null,
      imageUrl: null,
      siteName: null,
    };
    const fresh = setup({}, [old]);
    assertEquals((await (await fresh.handler(post({ url: old.url }))).json()).preview.title, 'Old');
    assertEquals(fresh.fetched, []);

    const stale = setup({ 'https://example.org/easter': { body: OG } });
    stale.store.set(old.url, {
      preview: old,
      at: new Date(NOW.getTime() - (CACHE_DAYS + 1) * 86_400_000),
    });
    assertEquals(
      (await (await stale.handler(post({ url: old.url }))).json()).preview.title,
      'Easter Sunday',
    );
  },
);

Deno.test('redirects are followed while they stay public https', async () => {
  const { handler, fetched } = setup({
    'https://example.org/go': { status: 301, location: '/landing' },
    'https://example.org/landing': { status: 302, location: 'https://www.example.org/final' },
    'https://www.example.org/final': { body: OG },
  });
  const { preview } = await (await handler(post({ url: 'https://example.org/go' }))).json();
  assertEquals(preview.title, 'Easter Sunday');
  assertEquals(preview.url, 'https://example.org/go');
  assertEquals(fetched.length, 3);
});

Deno.test('a redirect to a private or plain-http address is not followed', async () => {
  for (const location of [
    'http://example.org/',
    'https://127.0.0.1/',
    'https://localhost/admin',
    'https://169.254.169.254/',
  ]) {
    const { handler, fetched } = setup({ 'https://example.org/go': { status: 302, location } });
    const response = await handler(post({ url: 'https://example.org/go' }));
    assertEquals(await response.json(), { preview: null }, location);
    assertEquals(fetched, ['https://example.org/go'], location);
  }
});

Deno.test(`no more than ${MAX_REDIRECTS} redirects`, async () => {
  const pages: Record<string, Page> = {};
  for (let i = 0; i < 10; i++)
    pages[`https://example.org/${i}`] = { status: 302, location: `/${i + 1}` };
  const { handler, fetched } = setup(pages);
  assertEquals(await (await handler(post({ url: 'https://example.org/0' }))).json(), {
    preview: null,
  });
  assertEquals(fetched.length, MAX_REDIRECTS + 1);
});

Deno.test('only HTML is read, and only the first part of a big page', async () => {
  const pdf = setup({ 'https://example.org/a.pdf': { type: 'application/pdf', body: OG } });
  assertEquals(await (await pdf.handler(post({ url: 'https://example.org/a.pdf' }))).json(), {
    preview: null,
  });

  const big = setup({
    'https://example.org/big': {
      body: `<title>Early</title>${'x'.repeat(MAX_BYTES)}<meta property="og:title" content="Too late">`,
    },
  });
  assertEquals(
    (await (await big.handler(post({ url: 'https://example.org/big' }))).json()).preview.title,
    'Early',
  );
});

Deno.test('a page that fails or says nothing gives no preview and saves nothing', async () => {
  const { handler, store } = setup({
    'https://example.org/missing': { status: 404, body: OG },
    'https://example.org/empty': { body: '<p>hi</p>' },
  });
  for (const url of [
    'https://example.org/missing',
    'https://example.org/empty',
    'https://example.org/offline',
  ]) {
    const response = await handler(post({ url }));
    assertEquals(response.status, 200, url);
    assertEquals(await response.json(), { preview: null }, url);
  }
  assertEquals(store.size, 0);
});

Deno.test('only POST', async () => {
  const { handler } = setup();
  assertEquals(await code(await handler(post(null, 'poster', 'GET'))), {
    status: 405,
    code: 'METHOD_NOT_ALLOWED',
  });
});

Deno.test('no session: NOT_AUTHENTICATED', async () => {
  const { handler, fetched } = setup();
  assertEquals(await code(await handler(post({ url: 'https://example.org/' }, 'nobody'))), {
    status: 401,
    code: 'NOT_AUTHENTICATED',
  });
  assertEquals(fetched, []);
});

Deno.test('someone who doesn’t post updates: NOT_ALLOWED, and nothing is fetched', async () => {
  const { handler, fetched } = setup({ 'https://example.org/': { body: OG } });
  assertEquals(await code(await handler(post({ url: 'https://example.org/' }, 'member'))), {
    status: 403,
    code: 'NOT_ALLOWED',
  });
  assertEquals(fetched, []);
});

Deno.test('bad input: INVALID_INPUT or TOO_LARGE', async () => {
  const { handler, fetched } = setup();
  for (const body of [
    'not json',
    {},
    { url: 42 },
    { url: '' },
    { url: 'http://example.org/' },
    { url: 'HTTPS://example.org/' },
    { url: 'https://localhost/' },
    { url: 'https://10.0.0.5/' },
    { url: 'https://example.org/a b' },
    { url: 'https://example.org/', extra: true },
  ]) {
    assertEquals(
      await code(await handler(post(body))),
      { status: 422, code: 'INVALID_INPUT' },
      JSON.stringify(body),
    );
  }
  assertEquals(
    await code(await handler(post({ url: `https://example.org/${'a'.repeat(5000)}` }))),
    {
      status: 413,
      code: 'TOO_LARGE',
    },
  );
  assertEquals(fetched, []);
});

Deno.test('a failed save: SAVE_FAILED', async () => {
  const handler = createLinkPreviewHandler({
    authenticate: () =>
      Promise.resolve({
        userId: POSTER,
        isPoster: () => Promise.resolve(true),
        cached: () => Promise.resolve(null),
        save: () => Promise.reject(new Error('db down')),
      }),
    fetch: () => Promise.resolve(new Response(OG, { headers: { 'content-type': 'text/html' } })),
    now: () => NOW,
  });
  assertEquals(await code(await handler(post({ url: 'https://example.org/easter' }))), {
    status: 500,
    code: 'SAVE_FAILED',
  });
});
