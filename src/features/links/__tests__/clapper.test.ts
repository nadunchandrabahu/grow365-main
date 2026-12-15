import {
  clapperPlayerHtml,
  clapperVideoId,
  fetchClapperDetails,
  isClapperPoster,
  isClapperVideoFile,
  readClapperPage,
} from '@/features/links/lib/clapper';

const FILE =
  'https://d-1.myclapper.com/watermark_video_aws/KjJ5qmbNJp/04ec8eec-8020-11ec-b38b-0242ac110002.mp4';
const POSTER =
  'https://v13.myclapper.com/cdn-cgi/image/width=720,quality=90/video_cover_aws/KjJ5qmbNJp/b9f7e92c.jpg';

describe('Clapper videos (2026-12-15)', () => {
  it('plays only an https .mp4 on Clapper’s own servers, with nothing after it', () => {
    expect(isClapperVideoFile(FILE)).toBe(true);
    for (const file of [
      'http://d-1.myclapper.com/v/a.mp4',
      'https://evil.example.com/v/a.mp4',
      'https://d-1.myclapper.com.evil.example/v/a.mp4',
      'https://myclapper.com/v/a.mp4',
      'https://d-1.myclapper.com/v/a.html',
      'https://d-1.myclapper.com/v/a.mp4?x=1',
      'https://d-1.myclapper.com/v/a.mp4" onerror="alert(1)',
      'https://d-1.myclapper.com/v/<script>.mp4',
      'https://d-1.myclapper.com/v/../../a.mp4',
      `https://d-1.myclapper.com/${'a'.repeat(2048)}.mp4`,
    ]) {
      expect(isClapperVideoFile(file)).toBe(false);
    }
  });

  it('shows only Clapper’s own posters', () => {
    expect(isClapperPoster(POSTER)).toBe(true);
    expect(isClapperPoster('https://evil.example.com/a.jpg')).toBe(false);
    expect(isClapperPoster('https://v13.myclapper.com/a.jpg" onload="x')).toBe(false);
  });

  it('the player page plays the file inline, at once, with sound and the phone’s controls', () => {
    const html = clapperPlayerHtml(FILE, POSTER, '#0B1A2E');
    expect(html).toContain(`<video src="${FILE}" poster="${POSTER}" controls autoplay playsinline`);
    expect(html).toContain('v.muted=false');
    expect(html).toContain('background:#0B1A2E');
    expect(html).toContain('name="referrer" content="no-referrer"');
    // Nothing talks back to the app.
    expect(html).not.toContain('postMessage');
  });

  it('a poster that isn’t Clapper’s is left out; an odd colour falls back to black', () => {
    const html = clapperPlayerHtml(FILE, 'https://evil.example.com/a.jpg', 'red;}</style>');
    expect(html).not.toContain('poster=');
    expect(html).toContain('background:black');
    expect(clapperPlayerHtml(FILE, null, '#000')).not.toContain('poster=');
  });

  it('refuses to build a player for any other file', () => {
    expect(() => clapperPlayerHtml('https://evil.example.com/a.mp4', null, '#000')).toThrow(
      'INVALID_VIDEO_FILE',
    );
  });
});

// As Clapper's page has them (attribute order and U+FFFC marks).
const PAGE = `<head><meta data-n-head="ssr" charset="utf-8">
<meta data-n-head="ssr" data-hid="og:title" property="og:title" content="Grow365 Bible study from Genesis 41\uFFFC #Bible - Clapper">
<meta data-n-head="ssr" data-hid="og:video" property="og:video" content="${FILE}">
<meta data-n-head="ssr" data-hid="og:video:secure_url" property="og:video:secure_url" content="${FILE}">
<meta data-n-head="ssr" data-hid="og:video:width" property="og:video:width" content="375">
<meta data-n-head="ssr" data-hid="og:video:height" property="og:video:height" content="666">
<meta data-n-head="ssr" data-hid="og:image" property="og:image" content="${POSTER}">
</head>`;

describe('the poster’s phone reads Clapper’s page (2026-12-15)', () => {
  it('knows a Clapper video link, sharing extras and all', () => {
    expect(
      clapperVideoId(
        'https://www.clapperapp.com/video/b4JopkxYn30zgQKm?m=co&fbclid=IwY2&is_invite=1&r=KjJ5qmbNJp&c=sh',
      ),
    ).toBe('b4JopkxYn30zgQKm');
    expect(clapperVideoId('https://clapperapp.com/video/b4JopkxYn30zgQKm/')).toBe(
      'b4JopkxYn30zgQKm',
    );
    for (const link of [
      'http://www.clapperapp.com/video/b4JopkxYn30zgQKm',
      'https://www.clapperapp.com/@DoctorLou',
      'https://www.clapperapp.com/video/a/b',
      'https://www.clapperapp.com.evil.example/video/b4JopkxYn30zgQKm',
      'https://evil.example/video/b4JopkxYn30zgQKm',
    ]) {
      expect(clapperVideoId(link)).toBeNull();
    }
  });

  it('reads the video’s file, poster, title and size from the page', () => {
    expect(readClapperPage(PAGE)).toEqual({
      file: FILE,
      poster: POSTER,
      title: 'Grow365 Bible study from Genesis 41\uFFFC #Bible - Clapper',
      width: 375,
      height: 666,
    });
    // Entities in the page are decoded.
    expect(readClapperPage(PAGE.replace('Genesis 41', 'Genesis 41 &amp; 42'))?.title).toContain(
      'Genesis 41 & 42',
    );
  });

  it('a page without a Clapper .mp4 gives nothing; a foreign poster is left out', () => {
    expect(readClapperPage('<head><title>Just a moment...</title></head>')).toBeNull();
    expect(readClapperPage(PAGE.split(FILE).join('https://evil.example.com/a.mp4'))).toBeNull();
    expect(
      readClapperPage(PAGE.replace(POSTER, 'https://evil.example.com/a.jpg'))?.poster,
    ).toBeNull();
  });

  it('fetches only Clapper’s own page for the id, and gives up quietly', async () => {
    const ok = jest.fn(async () => new Response(PAGE, { status: 200 }));
    expect((await fetchClapperDetails('b4JopkxYn30zgQKm', ok))?.file).toBe(FILE);
    expect(ok).toHaveBeenCalledWith(
      'https://www.clapperapp.com/video/b4JopkxYn30zgQKm',
      expect.objectContaining({ headers: { accept: 'text/html' } }),
    );
    const refused = jest.fn(async () => new Response('', { status: 403 }));
    expect(await fetchClapperDetails('b4JopkxYn30zgQKm', refused)).toBeNull();
    const offline = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    expect(await fetchClapperDetails('b4JopkxYn30zgQKm', offline)).toBeNull();
    const never = jest.fn();
    expect(await fetchClapperDetails('../../evil', never)).toBeNull();
    expect(never).not.toHaveBeenCalled();
  });
});
