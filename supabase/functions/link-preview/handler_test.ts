import { assertEquals } from 'jsr:@std/assert@1.0.13';

import {
  CACHE_DAYS,
  type Caller,
  clapperTitle,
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
    { url: 'https://www.clapperapp.com/video/b4JopkxYn30zgQKm', clapper: { file: 1 } },
    {
      url: 'https://www.clapperapp.com/video/b4JopkxYn30zgQKm',
      clapper: { file: 'x', poster: null, title: null, width: -5, height: null },
    },
  ]) {
    assertEquals(
      await code(await handler(post(body))),
      { status: 422, code: 'INVALID_INPUT' },
      JSON.stringify(body),
    );
  }
  assertEquals(
    await code(await handler(post({ url: `https://example.org/${'a'.repeat(9000)}` }))),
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

// Facebook videos (2026-12-15) ----------------------------------------------------------------------
const FB_ID = '1524370369546414';
const SHARE = 'https://www.facebook.com/share/r/1CpdAsbuF9/';
const REEL = `https://www.facebook.com/reel/${FB_ID}/?rdid=x&share_url=y`;
const PLAYER = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
  `https://www.facebook.com/watch/?v=${FB_ID}`,
)}&show_text=false&width=500`;
const PLAYABLE = '<div>{"original_width":1080,"original_height":1920,"hd_src":"x"}</div>';
const REEL_OG = `<head><meta property="og:title" content="9.6K views &#xb7; 149 reactions | Israel expected a warrior.&#10;&#10;Jesus stepped in.">
<meta property="og:description" content="Israel expected a warrior.">
<meta property="og:image" content="https://scontent.example.fbcdn.net/v/poster.jpg?oe=1"></head>`;

Deno.test(
  'a Facebook share link is followed to its video, which plays in Facebook’s player',
  async () => {
    const { handler, fetched, store } = setup({
      [SHARE]: { status: 302, location: REEL },
      [PLAYER]: { body: PLAYABLE },
      [REEL]: { body: REEL_OG },
    });
    const { preview } = await (await handler(post({ url: SHARE }))).json();
    const expected: Preview = {
      url: SHARE,
      kind: 'video',
      title: 'Israel expected a warrior.',
      description: null,
      imageUrl: 'https://scontent.example.fbcdn.net/v/poster.jpg?oe=1',
      siteName: 'Facebook',
      facebookVideoId: FB_ID,
      videoAspect: 0.5625,
    };
    assertEquals(preview, expected);
    assertEquals(store.get(SHARE)?.preview, expected);
    assertEquals(fetched, [SHARE, PLAYER, REEL]);
  },
);

Deno.test(
  'a link that names the video needs no redirect, and a wide video keeps its shape',
  async () => {
    const video = `https://www.facebook.com/desiringGod/videos/${FB_ID}/`;
    const { handler, fetched } = setup({
      [PLAYER]: { body: '{"original_width":1920,"original_height":1080}' },
      [video]: { body: '<title>Desiring God</title>' },
    });
    const { preview } = await (await handler(post({ url: video }))).json();
    assertEquals(preview.facebookVideoId, FB_ID);
    assertEquals(preview.videoAspect, 1920 / 1080);
    assertEquals(preview.title, 'Desiring God');
    assertEquals(fetched, [PLAYER, video]);
  },
);

Deno.test('a Facebook video whose page can’t be read still plays, with no title', async () => {
  const { handler } = setup({
    [SHARE]: { status: 302, location: REEL },
    [PLAYER]: { body: PLAYABLE },
  });
  const { preview } = await (await handler(post({ url: SHARE }))).json();
  assertEquals(preview.kind, 'video');
  assertEquals(preview.facebookVideoId, FB_ID);
  assertEquals(preview.title, null);
  assertEquals(preview.imageUrl, null);
});

Deno.test(
  'a Facebook video its player won’t play (private, removed) gets a page card',
  async () => {
    const { handler } = setup({
      [SHARE]: { status: 302, location: REEL },
      [PLAYER]: { body: '<div>This video can’t be embedded.</div>' },
      [REEL]: { body: REEL_OG },
    });
    const { preview } = await (await handler(post({ url: SHARE }))).json();
    assertEquals(preview.kind, 'page');
    assertEquals(preview.facebookVideoId, undefined);
    assertEquals(preview.title, 'Israel expected a warrior.');
  },
);

Deno.test(
  'a share link that leads away from Facebook, or nowhere, is not taken for a video',
  async () => {
    for (const location of ['https://example.org/elsewhere', 'https://www.facebook.com/login/']) {
      const { handler, fetched } = setup({
        [SHARE]: { status: 302, location },
        [location]: { body: OG },
      });
      const { preview } = await (await handler(post({ url: SHARE }))).json();
      assertEquals(preview.kind, 'page', location);
      assertEquals(preview.facebookVideoId, undefined, location);
      assertEquals(fetched.includes(PLAYER), false, location);
    }
  },
);

Deno.test('a player that reports an unbelievable shape is not trusted', async () => {
  const { handler } = setup({
    [SHARE]: { status: 302, location: REEL },
    [PLAYER]: { body: '{"original_width":5000,"original_height":10}' },
    [REEL]: { body: REEL_OG },
  });
  const { preview } = await (await handler(post({ url: SHARE }))).json();
  assertEquals(preview.kind, 'page');
});

Deno.test('a Facebook video page is read only until its title and poster are in', async () => {
  // A 400 KB page served in 16 KB pieces, counting how much is taken.
  const pieces = [REEL_OG, ...('x'.repeat(400 * 1024).match(/.{1,16384}/g) ?? [])];
  let served = 0;
  const page = () =>
    new Response(
      new ReadableStream({
        pull(controller) {
          const next = pieces.shift();
          if (next === undefined) return controller.close();
          served += next.length;
          controller.enqueue(new TextEncoder().encode(next));
        },
      }),
      { headers: { 'content-type': 'text/html' } },
    );
  const handler = createLinkPreviewHandler({
    authenticate: () =>
      Promise.resolve({
        userId: POSTER,
        isPoster: () => Promise.resolve(true),
        cached: () => Promise.resolve(null),
        save: () => Promise.resolve(),
      }),
    fetch: (input) => {
      const url = String(input);
      if (url === REEL) return Promise.resolve(page());
      if (url === SHARE) {
        return Promise.resolve(new Response(null, { status: 302, headers: { location: REEL } }));
      }
      return Promise.resolve(new Response(PLAYABLE, { headers: { 'content-type': 'text/html' } }));
    },
    now: () => NOW,
  });
  const { preview } = await (await handler(post({ url: SHARE }))).json();
  assertEquals(preview.title, 'Israel expected a warrior.');
  assertEquals(preview.imageUrl, 'https://scontent.example.fbcdn.net/v/poster.jpg?oe=1');
  // The tags came in the first piece; the rest of the page was never pulled.
  assertEquals(served < 40 * 1024, true, `read ${served} characters`);
});

// Clapper videos (2026-12-15) -----------------------------------------------------------------------
const CLAPPER_SHARE =
  'https://www.clapperapp.com/video/b4JopkxYn30zgQKm?m=co&fbclid=IwY2&is_invite=1&r=KjJ5qmbNJp&c=sh';
const CLAPPER_PAGE = 'https://www.clapperapp.com/video/b4JopkxYn30zgQKm';
const CLAPPER_FILE =
  'https://d-1.myclapper.com/watermark_video_aws/KjJ5qmbNJp/04ec8eec-8020-11ec-b38b-0242ac110002.mp4';
const CLAPPER_POSTER = 'https://v13.myclapper.com/cdn-cgi/image/width=720/video_cover_aws/a.jpg';
// As Clapper's page has them (attribute order, U+FFFC marks and all).
const clapperOg = (file: string, size = { w: '375', h: '666' }) => `<head>
<meta data-hid="og:title" property="og:title" content="Grow365 Bible study from Genesis 41\uFFFC #Bible #BibleStudy #Grow365 #Genesis\uFFFC\uFFFC - Clapper">
<meta data-hid="og:description" property="og:description" content="Dr Lou @DoctorLou has created a short video on Clapper">
<meta data-hid="og:video" property="og:video" content="${file}">
<meta data-hid="og:video:secure_url" property="og:video:secure_url" content="${file}">
<meta data-hid="og:video:type" property="og:video:type" content="video/mp4">
<meta data-hid="og:video:width" property="og:video:width" content="${size.w}">
<meta data-hid="og:video:height" property="og:video:height" content="${size.h}">
<meta data-hid="og:image" property="og:image" content="${CLAPPER_POSTER}"></head>`;

Deno.test(
  'a Clapper link reads Clapper’s own page (no sharing extras) and keeps its video file',
  async () => {
    const { handler, fetched, store } = setup({
      [CLAPPER_PAGE]: { body: clapperOg(CLAPPER_FILE) },
    });
    const { preview } = await (await handler(post({ url: CLAPPER_SHARE }))).json();
    const expected: Preview = {
      url: CLAPPER_SHARE,
      kind: 'video',
      title: 'Grow365 Bible study from Genesis 41',
      description: null,
      imageUrl: CLAPPER_POSTER,
      siteName: 'Clapper',
      clapperVideoUrl: CLAPPER_FILE,
      videoAspect: 375 / 666,
    };
    assertEquals(preview, expected);
    assertEquals(store.get(CLAPPER_SHARE)?.preview, expected);
    assertEquals(fetched, [CLAPPER_PAGE]);
  },
);

Deno.test('a Clapper page that gives no shape is taken as an upright 9:16 video', async () => {
  const { handler } = setup({
    [CLAPPER_PAGE]: { body: clapperOg(CLAPPER_FILE, { w: '', h: '0' }) },
  });
  const { preview } = await (await handler(post({ url: CLAPPER_PAGE }))).json();
  assertEquals(preview.videoAspect, 9 / 16);
});

Deno.test(
  'a Clapper page whose video file isn’t an .mp4 on Clapper’s servers gets a page card',
  async () => {
    for (const file of [
      'https://evil.example.com/a.mp4',
      'http://d-1.myclapper.com/a.mp4',
      'https://d-1.myclapper.com/a.mp4?x=&quot;&gt;',
      'https://d-1.myclapper.com/../a.mp4',
      '',
    ]) {
      const { handler, fetched } = setup({ [CLAPPER_PAGE]: { body: clapperOg(file) } });
      const { preview } = await (await handler(post({ url: CLAPPER_SHARE }))).json();
      assertEquals(preview.kind, 'page', file);
      assertEquals(preview.clapperVideoUrl, undefined, file);
      assertEquals(preview.title, 'Grow365 Bible study from Genesis 41', file);
      assertEquals(preview.siteName, 'Clapper', file);
      // The card comes from the same page: nothing else is fetched.
      assertEquals(fetched, [CLAPPER_PAGE], file);
    }
  },
);

Deno.test('a Clapper page that can’t be read gives no preview', async () => {
  const { handler, store, fetched } = setup({});
  const { preview } = await (await handler(post({ url: CLAPPER_SHARE }))).json();
  assertEquals(preview, null);
  assertEquals(store.size, 0);
  assertEquals(fetched, [CLAPPER_PAGE]);
});

Deno.test('Clapper titles lose their hashtags, picture marks and " - Clapper"', () => {
  assertEquals(
    clapperTitle(
      'Grow365 Bible study from Genesis 41\uFFFC #Bible #BibleStudy #Grow365 #Genesis\uFFFC\uFFFC - Clapper',
    ),
    'Grow365 Bible study from Genesis 41',
  );
  assertEquals(
    clapperTitle('Pray #daily for your family - Clapper'),
    'Pray #daily for your family',
  );
  assertEquals(clapperTitle('#Bible #Grow365 - Clapper'), null);
  assertEquals(clapperTitle(undefined), null);
});

Deno.test('why a Clapper page gave no video is logged, without the link or the page', async () => {
  const logged: string[] = [];
  const warn = console.warn;
  console.warn = (line: string) => logged.push(line);
  try {
    for (const page of [
      { status: 403, body: '<title>Just a moment...</title>' },
      { body: '<head><title>Clapper</title></head>' },
    ]) {
      const { handler } = setup({ [CLAPPER_PAGE]: page });
      await handler(post({ url: CLAPPER_SHARE }));
    }
    const { handler } = setup({});
    await handler(post({ url: CLAPPER_SHARE }));
  } finally {
    console.warn = warn;
  }
  assertEquals(
    logged.map((line) => JSON.parse(line)),
    [
      { fn: 'link-preview', event: 'clapper-page', status: 403 },
      { fn: 'link-preview', event: 'clapper-page', video: 'none', read: 35, title: false },
      { fn: 'link-preview', event: 'clapper-page', failed: 'TypeError' },
    ],
  );
  assertEquals(logged.join('').includes('clapperapp'), false);
});

// The poster's phone reads Clapper's page (2026-12-15): Clapper refuses the server (403). -------------
const fromPhone = (extra: Record<string, unknown> = {}) => ({
  url: CLAPPER_SHARE,
  clapper: {
    file: CLAPPER_FILE,
    poster: CLAPPER_POSTER,
    title: 'Grow365 Bible study from Genesis 41\uFFFC #Bible #Grow365\uFFFC - Clapper',
    width: 375,
    height: 666,
    ...extra,
  },
});

Deno.test(
  'what the poster’s phone read on Clapper’s page is checked and saved; the server fetches nothing',
  async () => {
    const { handler, fetched, store } = setup({ [CLAPPER_PAGE]: { status: 403 } });
    const { preview } = await (await handler(post(fromPhone()))).json();
    const expected: Preview = {
      url: CLAPPER_SHARE,
      kind: 'video',
      title: 'Grow365 Bible study from Genesis 41',
      description: null,
      imageUrl: CLAPPER_POSTER,
      siteName: 'Clapper',
      clapperVideoUrl: CLAPPER_FILE,
      videoAspect: 375 / 666,
    };
    assertEquals(preview, expected);
    assertEquals(store.get(CLAPPER_SHARE)?.preview, expected);
    assertEquals(fetched, []);
  },
);

Deno.test(
  'from the phone: a poster that isn’t Clapper’s is dropped; no shape is 9:16',
  async () => {
    for (const [extra, imageUrl, aspect] of [
      [{ poster: 'https://evil.example.com/a.jpg' }, null, 375 / 666],
      [{ poster: null, width: null }, null, 9 / 16],
      [{ width: 5000, height: 10 }, CLAPPER_POSTER, 9 / 16],
    ] as const) {
      const { handler } = setup({});
      const { preview } = await (await handler(post(fromPhone(extra)))).json();
      assertEquals(preview.imageUrl, imageUrl, JSON.stringify(extra));
      assertEquals(preview.videoAspect, aspect, JSON.stringify(extra));
    }
  },
);

Deno.test(
  'from the phone: a file that isn’t an .mp4 on Clapper’s servers is never saved',
  async () => {
    for (const file of [
      'https://evil.example.com/a.mp4',
      'https://d-1.myclapper.com/a.mp4?x=1',
      'https://d-1.myclapper.com/../a.mp4',
    ]) {
      // The server then reads the page itself, which Clapper refuses: no preview.
      const { handler, fetched, store } = setup({ [CLAPPER_PAGE]: { status: 403 } });
      const { preview } = await (await handler(post(fromPhone({ file })))).json();
      assertEquals(preview, null, file);
      assertEquals(store.size, 0, file);
      assertEquals(fetched, [CLAPPER_PAGE], file);
    }
  },
);

Deno.test('details sent with a link that isn’t Clapper’s are ignored', async () => {
  const { handler } = setup({ 'https://example.org/easter': { body: OG } });
  const { preview } = await (
    await handler(post({ ...fromPhone(), url: 'https://example.org/easter' }))
  ).json();
  assertEquals(preview.kind, 'page');
  assertEquals(preview.clapperVideoUrl, undefined);
});

// Instagram videos (2026-12-15) ---------------------------------------------------------------------
const IG_SHARE = 'https://www.instagram.com/share/GI4NGLnCP';
const IG_CODE = 'CVyZ5ZOhCYI';
const IG_POST = `https://www.instagram.com/tv/${IG_CODE}/?gwpx=NTc4&utm_source=ig_web_copy_link`;
const IG_EMBED = `https://www.instagram.com/p/${IG_CODE}/embed/captioned/`;
const IG_POSTER =
  'https://instagram.fsyd15-2.fna.fbcdn.net/v/t51.71878-15/628884989_n.jpg?stp=dst-jpg_e15&_nc_cat=111';

/** As Instagram's embed page has it: the poster and caption as HTML, the post's data escaped. */
function igEmbed({
  type = 'GraphVideo',
  code = IG_CODE,
  width = 720,
  height = 1280,
  poster = IG_POSTER,
  caption = 'Today&#x2019;s Bible study from Acts 28<br /><br />#Bible #Grow365',
} = {}) {
  return String.raw`<html><head><meta charset="utf-8" /></head><body><div class="Embed">
<div class="EmbeddedMedia"><img class="EmbeddedMediaImage" alt="Instagram post shared by &#064;grow365net" src="${poster.replace(/&/g, '&amp;')}" /></div>
<div class="Caption"><a class="CaptionUsername" href="https://www.instagram.com/grow365net/" target="_blank">grow365net</a><br /><br />${caption}</div>
<div class="Footer">Add a comment...</div></div>
<script>s.handle({"contextJSON":"{\"context\":{\"type\":\"${type}\",\"shortcode\":\"${code}\",\"copyright_blocked\":false},\"gql_data\":{\"shortcode_media\":{\"__typename\":\"${type}\",\"id\":\"2698333022008387080\",\"shortcode\":\"${code}\",\"dimensions\":{\"height\":${height},\"width\":${width}},\"is_video\":true}}}"});</script>
</body></html>`;
}

const IG_PAGES = (embed: Page = { body: igEmbed() }): Record<string, Page> => ({
  [IG_SHARE]: { status: 302, location: IG_POST },
  [IG_EMBED]: embed,
});

Deno.test(
  'an Instagram share link is followed to its post; the embed page gives shape, caption and poster',
  async () => {
    const { handler, fetched, store } = setup(IG_PAGES());
    const { preview } = await (await handler(post({ url: IG_SHARE }))).json();
    const expected: Preview = {
      url: IG_SHARE,
      kind: 'video',
      title: 'Today’s Bible study from Acts 28',
      description: null,
      imageUrl: IG_POSTER,
      siteName: 'Instagram',
      instagramCode: IG_CODE,
      videoAspect: 720 / 1280,
    };
    assertEquals(preview, expected);
    assertEquals(store.get(IG_SHARE)?.preview, expected);
    // The post's own page is never fetched: its address names the post.
    assertEquals(fetched, [IG_SHARE, IG_EMBED]);
  },
);

Deno.test('a link that names the post reads only the embed page', async () => {
  for (const url of [
    `https://www.instagram.com/reel/${IG_CODE}/?igsh=abc`,
    `https://instagram.com/p/${IG_CODE}`,
    `https://www.instagram.com/grow365net/reel/${IG_CODE}/`,
  ]) {
    const { handler, fetched } = setup({ [IG_EMBED]: { body: igEmbed() } });
    const { preview } = await (await handler(post({ url }))).json();
    assertEquals(preview.instagramCode, IG_CODE, url);
    assertEquals(fetched, [IG_EMBED], url);
  }
});

Deno.test(
  'a photo, a carousel, another post’s data or an unbelievable shape gets a page card',
  async () => {
    for (const body of [
      igEmbed({ type: 'GraphImage' }),
      igEmbed({ type: 'GraphSidecar' }),
      igEmbed({ code: 'SomeOtherPost1' }),
      igEmbed({ width: 5000, height: 10 }),
      igEmbed({ width: 0 }),
      '<html><body>Sorry, this page isn’t available.</body></html>',
    ]) {
      const pages = IG_PAGES({ body });
      // The page card is read from the link itself, as for any page.
      pages[IG_POST] = { body: OG };
      const { handler } = setup(pages);
      const { preview } = await (await handler(post({ url: IG_SHARE }))).json();
      assertEquals(preview.kind, 'page', body.slice(-200));
      assertEquals(preview.instagramCode, undefined);
      assertEquals(preview.videoAspect, undefined);
    }
  },
);

Deno.test('an embed page Instagram won’t give falls back to a page card', async () => {
  const pages = IG_PAGES({ status: 429 });
  pages[IG_POST] = { body: OG };
  const { handler } = setup(pages);
  const { preview } = await (await handler(post({ url: IG_SHARE }))).json();
  assertEquals(preview.kind, 'page');
  assertEquals(preview.title, 'Easter Sunday');
});

Deno.test('a share link that leads to Instagram’s sign-in page is not a video', async () => {
  const login = 'https://www.instagram.com/accounts/login/?next=%2Fshare%2FGI4NGLnCP';
  const { handler, fetched } = setup({
    [IG_SHARE]: { status: 302, location: login },
    [login]: { body: OG },
  });
  const { preview } = await (await handler(post({ url: IG_SHARE }))).json();
  assertEquals(preview.kind, 'page');
  assertEquals(fetched.includes(IG_EMBED), false);
});

Deno.test('a share link that redirects off Instagram is not followed for a post', async () => {
  const away = `https://evil.example.com/reel/${IG_CODE}/`;
  const { handler, fetched } = setup({ [IG_SHARE]: { status: 302, location: away } });
  await handler(post({ url: IG_SHARE }));
  assertEquals(fetched.includes(IG_EMBED), false);
});

Deno.test(
  'the poster must be one of Instagram’s own pictures; no caption is no title',
  async () => {
    const { handler } = setup(
      IG_PAGES({ body: igEmbed({ poster: 'https://evil.example.com/a.jpg', caption: '' }) }),
    );
    const { preview } = await (await handler(post({ url: IG_SHARE }))).json();
    assertEquals(preview.kind, 'video');
    assertEquals(preview.imageUrl, null);
    assertEquals(preview.title, null);
  },
);

Deno.test(
  'a saved Instagram page card is read again (it may be a video); a saved video is not',
  async () => {
    const card: Preview = {
      url: IG_SHARE,
      kind: 'page',
      title: 'Grow365 on Instagram',
      description: null,
      imageUrl: null,
      siteName: 'Instagram',
    };
    const again = setup(IG_PAGES(), [card]);
    const { preview } = await (await again.handler(post({ url: IG_SHARE }))).json();
    assertEquals(preview.instagramCode, IG_CODE);
    assertEquals(again.store.get(IG_SHARE)?.preview.kind, 'video');

    const video: Preview = { ...card, kind: 'video', instagramCode: IG_CODE, videoAspect: 0.5625 };
    const kept = setup({}, [video]);
    assertEquals((await (await kept.handler(post({ url: IG_SHARE }))).json()).preview, video);
    assertEquals(kept.fetched, []);

    const other: Preview = { ...card, url: 'https://example.org/' };
    const page = setup({}, [other]);
    await page.handler(post({ url: 'https://example.org/' }));
    assertEquals(page.fetched, []);
  },
);
