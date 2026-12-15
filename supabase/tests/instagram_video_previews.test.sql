-- Instagram videos in Lou's updates (the human's request, 2026-12-15; SPEC R16). link_previews keeps
-- an Instagram video post's code (letters, digits, _ and - only) and its shape; the app plays it in
-- Instagram's embed page, built from the code. Written by the link-preview function (service role)
-- only, like the rest of the row. Rolled back at the end.
begin;
select plan(12);

select has_column('public', 'link_previews', 'instagram_code', 'link_previews has instagram_code');

set local role service_role;
select lives_ok(
  $$ insert into public.link_previews (url, kind, title, site_name, instagram_code, video_aspect)
     values ('https://www.instagram.com/reel/CVyZ5ZOhCYI/?igsh=pgtap', 'video', 'Today''s Bible study from Acts 28',
             'Instagram', 'CVyZ5ZOhCYI', 0.5625) $$,
  'the service role saves an Instagram video');
reset role;

-- What the code may be.
select throws_ok(
  $$ insert into public.link_previews (url, kind, instagram_code, video_aspect)
     values ('https://www.instagram.com/reel/a1/', 'video', 'CVy/../x', 0.56) $$,
  '23514', null, 'the code is letters, digits, _ and - only');
select throws_ok(
  $$ insert into public.link_previews (url, kind, instagram_code, video_aspect)
     values ('https://www.instagram.com/reel/a2/', 'video', 'C"><script>', 0.56) $$,
  '23514', null, '... nothing that could break out of an address');
select throws_ok(
  $$ insert into public.link_previews (url, kind, instagram_code, video_aspect)
     values ('https://www.instagram.com/reel/a3/', 'video', 'abc', 0.56) $$,
  '23514', null, '... and of a believable length');

-- What a row may hold.
select throws_ok(
  $$ insert into public.link_previews (url, kind, instagram_code, video_aspect)
     values ('https://www.instagram.com/reel/b1/', 'page', 'CVyZ5ZOhCYI', 0.56) $$,
  '23514', null, 'only a video has a code');
select throws_ok(
  $$ insert into public.link_previews (url, kind, instagram_code)
     values ('https://www.instagram.com/reel/b2/', 'video', 'CVyZ5ZOhCYI') $$,
  '23514', null, 'a code comes with its shape');
select throws_ok(
  $$ insert into public.link_previews (url, kind, facebook_video_id, instagram_code, video_aspect)
     values ('https://www.instagram.com/reel/b3/', 'video', '12345', 'CVyZ5ZOhCYI', 0.56) $$,
  '23514', null, 'a video is one site''s only (not Facebook''s too)');
select throws_ok(
  $$ insert into public.link_previews (url, kind, clapper_video_url, instagram_code, video_aspect)
     values ('https://www.instagram.com/reel/b4/', 'video', 'https://d-1.myclapper.com/v/a.mp4', 'CVyZ5ZOhCYI', 0.56) $$,
  '23514', null, '... nor Clapper''s');

-- Clapper's rule still holds alongside.
set local role service_role;
select lives_ok(
  $$ insert into public.link_previews (url, kind, clapper_video_url, video_aspect)
     values ('https://www.clapperapp.com/video/c1', 'video', 'https://d-1.myclapper.com/v/a.mp4', 0.5625) $$,
  'a Clapper video still saves');
reset role;

-- A signed-in user reads them like any preview, and can't write them.
select tests.create_grow365_user('fern');
select tests.authenticate_as('fern');
select results_eq(
  $$ select instagram_code, video_aspect from public.link_previews
     where url = 'https://www.instagram.com/reel/CVyZ5ZOhCYI/?igsh=pgtap' $$,
  $$ values ('CVyZ5ZOhCYI'::text, 0.5625::real) $$,
  'a signed-in user reads the code and shape');
select throws_ok(
  $$ update public.link_previews set instagram_code = 'Other12345'
     where url = 'https://www.instagram.com/reel/CVyZ5ZOhCYI/?igsh=pgtap' $$,
  '42501', null, '... and can''t change it');
select tests.clear_authentication();

select * from finish();
rollback;
