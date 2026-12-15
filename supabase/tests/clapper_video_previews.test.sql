-- Clapper videos in Lou's updates (the human's request, 2026-12-15; SPEC R16). link_previews keeps a
-- Clapper video's .mp4 address (only https, only on Clapper's myclapper.com servers) and its shape;
-- the app plays the file inline. Written by the link-preview function (service role) only, like
-- the rest of the row. Rolled back at the end.
begin;
select plan(14);

select has_column('public', 'link_previews', 'clapper_video_url', 'link_previews has clapper_video_url');

set local role service_role;
select lives_ok(
  $$ insert into public.link_previews (url, kind, title, site_name, clapper_video_url, video_aspect)
     values ('https://www.clapperapp.com/video/abc', 'video', 'Genesis 41', 'Clapper',
             'https://d-1.myclapper.com/watermark_video_aws/KjJ5qmbNJp/04ec8eec-8020.mp4', 0.5631) $$,
  'the service role saves a Clapper video');
reset role;

-- Where the file may be.
select throws_ok(
  $$ insert into public.link_previews (url, kind, clapper_video_url, video_aspect)
     values ('https://www.clapperapp.com/video/a1', 'video', 'http://d-1.myclapper.com/v/a.mp4', 0.56) $$,
  '23514', null, 'the file is https');
select throws_ok(
  $$ insert into public.link_previews (url, kind, clapper_video_url, video_aspect)
     values ('https://www.clapperapp.com/video/a2', 'video', 'https://evil.example.com/v/a.mp4', 0.56) $$,
  '23514', null, '... on Clapper''s servers');
select throws_ok(
  $$ insert into public.link_previews (url, kind, clapper_video_url, video_aspect)
     values ('https://www.clapperapp.com/video/a3', 'video', 'https://d-1.myclapper.com.evil.example/a.mp4', 0.56) $$,
  '23514', null, '... not a look-alike host');
select throws_ok(
  $$ insert into public.link_previews (url, kind, clapper_video_url, video_aspect)
     values ('https://www.clapperapp.com/video/a4', 'video', 'https://d-1.myclapper.com/v/a.html', 0.56) $$,
  '23514', null, '... and an .mp4');
select throws_ok(
  $$ insert into public.link_previews (url, kind, clapper_video_url, video_aspect)
     values ('https://www.clapperapp.com/video/a5', 'video', 'https://d-1.myclapper.com/v/a.mp4?x="><script>', 0.56) $$,
  '23514', null, '... with nothing after it');
select throws_ok(
  $$ insert into public.link_previews (url, kind, clapper_video_url, video_aspect)
     values ('https://www.clapperapp.com/video/a6', 'video', 'https://d-1.myclapper.com/v/../../a.mp4', 0.56) $$,
  '23514', null, '... and no way out of its folder');

-- What a row may hold.
select throws_ok(
  $$ insert into public.link_previews (url, kind, clapper_video_url, video_aspect)
     values ('https://www.clapperapp.com/video/b1', 'page', 'https://d-1.myclapper.com/v/a.mp4', 0.56) $$,
  '23514', null, 'only a video has a file');
select throws_ok(
  $$ insert into public.link_previews (url, kind, clapper_video_url)
     values ('https://www.clapperapp.com/video/b2', 'video', 'https://d-1.myclapper.com/v/a.mp4') $$,
  '23514', null, 'a file comes with its shape');
select throws_ok(
  $$ insert into public.link_previews (url, kind, facebook_video_id, clapper_video_url, video_aspect)
     values ('https://www.clapperapp.com/video/b3', 'video', '12345', 'https://d-1.myclapper.com/v/a.mp4', 0.56) $$,
  '23514', null, 'a video is Facebook''s or Clapper''s, never both');

-- Facebook's rule still holds alongside.
set local role service_role;
select lives_ok(
  $$ insert into public.link_previews (url, kind, facebook_video_id, video_aspect)
     values ('https://www.facebook.com/reel/1/', 'video', '1', 0.5625) $$,
  'a Facebook video still saves');
reset role;

-- A signed-in user reads them like any preview, and can't write them.
select tests.create_grow365_user('fern');
select tests.authenticate_as('fern');
select results_eq(
  $$ select clapper_video_url, video_aspect from public.link_previews
     where url = 'https://www.clapperapp.com/video/abc' $$,
  $$ values ('https://d-1.myclapper.com/watermark_video_aws/KjJ5qmbNJp/04ec8eec-8020.mp4'::text, 0.5631::real) $$,
  'a signed-in user reads the file and shape');
select throws_ok(
  $$ update public.link_previews set clapper_video_url = 'https://d-1.myclapper.com/v/other.mp4'
     where url = 'https://www.clapperapp.com/video/abc' $$,
  '42501', null, '... and can''t change it');
select tests.clear_authentication();

select * from finish();
rollback;
