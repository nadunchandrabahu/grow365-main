import { assertEquals } from 'jsr:@std/assert@1.0.13';

import {
  clapperPageUrl,
  clapperVideoId,
  facebookVideoId,
  facebookWatchUrl,
  isClapperVideoFile,
  isFacebookHost,
  isPublicHostname,
  mayBeFacebookVideo,
  publicHttpsUrl,
  youtubeVideoId,
} from './links.ts';
import { instagramCode, isInstagramPoster, mayBeInstagramVideo } from './links.ts';

Deno.test('public https links pass, with the fragment dropped', () => {
  assertEquals(publicHttpsUrl('https://example.org/a?b=1#top')?.href, 'https://example.org/a?b=1');
  assertEquals(publicHttpsUrl('https://www.example.org:443/')?.href, 'https://www.example.org/');
  assertEquals(publicHttpsUrl('/next', 'https://example.org/a')?.href, 'https://example.org/next');
});

Deno.test('the server never fetches plain http, local or odd addresses', () => {
  for (const link of [
    'http://example.org/',
    'ftp://example.org/',
    'https://localhost/',
    'https://db.localhost/',
    'https://printer.local/',
    'https://intranet/',
    'https://127.0.0.1/',
    'https://169.254.169.254/latest/meta-data',
    'https://[::1]/',
    'https://0x7f000001/',
    'https://2130706433/',
    'https://user:pass@example.org/',
    'https://example.org:8443/',
    'https://kong.internal/',
    'not a link',
    '',
  ]) {
    assertEquals(publicHttpsUrl(link), null, link);
  }
  assertEquals(isPublicHostname('example.org.'), true);
  assertEquals(isPublicHostname('10.0.0.1'), false);
});

// Same cases as src/features/links/__tests__/links.test.ts.
Deno.test('YouTube links give their video id', () => {
  const id = 'dQw4w9WgXcQ';
  for (const link of [
    `https://www.youtube.com/watch?v=${id}`,
    `https://youtube.com/watch?v=${id}&t=42s`,
    `https://m.youtube.com/watch?feature=share&v=${id}`,
    `https://music.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}`,
    `https://youtu.be/${id}?si=abc`,
    `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube.com/live/${id}?feature=shared`,
    `https://www.youtube.com/embed/${id}`,
    `https://www.youtube-nocookie.com/embed/${id}`,
    `http://www.youtube.com/watch?v=${id}`,
  ]) {
    assertEquals(youtubeVideoId(link), id, link);
  }
  for (const link of [
    'https://www.youtube.com/',
    'https://www.youtube.com/@GrowMinistries',
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/playlist?list=PL123',
    `https://notyoutube.com/watch?v=${id}`,
    `https://youtube.com.evil.example/watch?v=${id}`,
    'https://example.org/',
  ]) {
    assertEquals(youtubeVideoId(link), null, link);
  }
});

// Facebook videos (2026-12-15). Same cases as src/features/links/__tests__/links.test.ts.
Deno.test('Facebook video links give their numeric id', () => {
  const id = '1524370369546414';
  for (const link of [
    `https://www.facebook.com/reel/${id}`,
    `https://www.facebook.com/reel/${id}/?rdid=x&share_url=y`,
    `https://m.facebook.com/reel/${id}`,
    `https://www.facebook.com/reels/${id}/`,
    `https://www.facebook.com/desiringGod/videos/the-savior-israel-never-expected/${id}/`,
    `https://www.facebook.com/desiringGod/videos/${id}`,
    `https://www.facebook.com/watch/?v=${id}`,
    `https://web.facebook.com/watch?v=${id}&ref=sharing`,
    `https://www.facebook.com/watch/live/?v=${id}`,
    `https://www.facebook.com/video.php?v=${id}`,
  ]) {
    assertEquals(facebookVideoId(link), id, link);
    assertEquals(mayBeFacebookVideo(link), true, link);
  }
});

Deno.test('share and fb.watch links may be videos, but name none until they redirect', () => {
  for (const link of [
    'https://www.facebook.com/share/r/1CpdAsbuF9/',
    'https://www.facebook.com/share/v/1CYmU76DYb/',
    'https://m.facebook.com/share/r/1CpdAsbuF9',
    'https://fb.watch/abcDEF123/',
  ]) {
    assertEquals(facebookVideoId(link), null, link);
    assertEquals(mayBeFacebookVideo(link), true, link);
  }
});

Deno.test('other Facebook links and look-alikes are not videos', () => {
  for (const link of [
    'https://www.facebook.com/desiringGod',
    'https://www.facebook.com/share/p/1Abc/',
    'https://www.facebook.com/photo/?fbid=123',
    'https://www.facebook.com/reel/abc',
    'https://www.facebook.com/reel/123/extra',
    'https://www.facebook.com/watch/?v=12a3',
    'https://www.facebook.com/page/videos/',
    'https://facebook.com.evil.example/reel/123',
    'https://evil.example/www.facebook.com/reel/123',
    'http://www.facebook.com/reel/123',
    'https://fb.watch/',
    'not a link',
  ]) {
    assertEquals(facebookVideoId(link), null, link);
    assertEquals(mayBeFacebookVideo(link), false, link);
  }
  assertEquals(isFacebookHost('https://www.facebook.com/x'), true);
  assertEquals(isFacebookHost('https://facebook.com.evil.example/'), false);
  assertEquals(facebookWatchUrl('42'), 'https://www.facebook.com/watch/?v=42');
});

const SAMPLE_CLAPPER =
  'https://www.clapperapp.com/video/b4JopkxYn30zgQKm?m=co&fbclid=IwY2xjawWNzkNleHRuA2FlbQIxMQBwZG9m&is_invite=1&r=KjJ5qmbNJp&c=sh';

Deno.test('Clapper video links give their id, sharing extras and all', () => {
  assertEquals(clapperVideoId(SAMPLE_CLAPPER), 'b4JopkxYn30zgQKm');
  assertEquals(clapperVideoId('https://clapperapp.com/video/b4JopkxYn30zgQKm'), 'b4JopkxYn30zgQKm');
  assertEquals(
    clapperVideoId('https://www.clapperapp.com/video/b4JopkxYn30zgQKm/'),
    'b4JopkxYn30zgQKm',
  );
  assertEquals(
    clapperPageUrl('b4JopkxYn30zgQKm'),
    'https://www.clapperapp.com/video/b4JopkxYn30zgQKm',
  );
});

Deno.test('other Clapper links and look-alikes are not videos', () => {
  for (const link of [
    'http://www.clapperapp.com/video/b4JopkxYn30zgQKm',
    'https://www.clapperapp.com/',
    'https://www.clapperapp.com/@DoctorLou',
    'https://www.clapperapp.com/video/',
    'https://www.clapperapp.com/video/a/b',
    'https://www.clapperapp.com/video/%2e%2e',
    'https://www.clapperapp.com.evil.example/video/b4JopkxYn30zgQKm',
    'https://evil.example/video/b4JopkxYn30zgQKm',
  ]) {
    assertEquals(clapperVideoId(link), null, link);
  }
});

Deno.test("only an .mp4 on Clapper's own servers is a video file the app may play", () => {
  assertEquals(
    isClapperVideoFile(
      'https://d-1.myclapper.com/watermark_video_aws/KjJ5qmbNJp/04ec8eec-8020-11ec-b38b-0242ac110002.mp4',
    ),
    true,
  );
  for (const file of [
    'http://d-1.myclapper.com/v/a.mp4',
    'https://evil.example.com/v/a.mp4',
    'https://d-1.myclapper.com.evil.example/v/a.mp4',
    'https://d-1.myclapper.com/v/a.html',
    'https://d-1.myclapper.com/v/a.mp4?x=1',
    'https://d-1.myclapper.com/v/a.mp4"><script>',
    'https://d-1.myclapper.com/v/../../a.mp4',
    `https://d-1.myclapper.com/${'a'.repeat(2048)}.mp4`,
  ]) {
    assertEquals(isClapperVideoFile(file), false, file);
  }
});

Deno.test(
  'Instagram post links give the post’s code; share links name none until they redirect',
  () => {
    const code = 'CVyZ5ZOhCYI';
    for (const link of [
      `https://www.instagram.com/reel/${code}/`,
      `https://www.instagram.com/reels/${code}`,
      `https://www.instagram.com/p/${code}/?igsh=MWQ1ZGUxMzBkMA==`,
      `https://www.instagram.com/tv/${code}/?gwpx=NTc4&utm_source=ig_web_copy_link`,
      `https://instagram.com/grow365net/reel/${code}/`,
      `https://m.instagram.com/p/${code}`,
    ]) {
      assertEquals(instagramCode(link), code, link);
      assertEquals(mayBeInstagramVideo(link), true, link);
    }
    for (const link of [
      'https://www.instagram.com/share/GI4NGLnCP',
      'https://www.instagram.com/share/reel/BAdSNFjPeB',
      `http://www.instagram.com/reel/${code}/`,
      `https://www.instagram.com.evil.example/reel/${code}/`,
      `https://evil.example/reel/${code}/`,
      'https://www.instagram.com/grow365net/',
      `https://www.instagram.com/stories/grow365net/${code}/`,
      `https://www.instagram.com/p/${code}/embed/`,
      'https://www.instagram.com/reel/a"b/',
    ]) {
      assertEquals(instagramCode(link), null, link);
    }
    assertEquals(mayBeInstagramVideo('https://www.instagram.com/share/GI4NGLnCP'), true);
    assertEquals(mayBeInstagramVideo('https://www.instagram.com/share/reel/BAdSNFjPeB'), true);
    assertEquals(mayBeInstagramVideo('https://www.instagram.com/grow365net/'), false);
    assertEquals(mayBeInstagramVideo('https://www.instagram.com/share/'), false);
    assertEquals(mayBeInstagramVideo('https://example.org/share/GI4NGLnCP'), false);
  },
);

Deno.test('Instagram posters come from Instagram’s own picture servers only', () => {
  assertEquals(isInstagramPoster('https://instagram.fsyd15-2.fna.fbcdn.net/v/a.jpg?x=1&y=2'), true);
  assertEquals(isInstagramPoster('https://scontent.cdninstagram.com/v/a.jpg'), true);
  assertEquals(isInstagramPoster('http://scontent.cdninstagram.com/v/a.jpg'), false);
  assertEquals(isInstagramPoster('https://fbcdn.net.evil.example/a.jpg'), false);
  assertEquals(isInstagramPoster('https://evil.example/a.jpg'), false);
  assertEquals(isInstagramPoster('not a link'), false);
});
