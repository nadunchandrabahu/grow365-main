-- Facebook videos in Lou's updates (the human's request, 2026-12-15; SPEC R16). link_previews keeps
-- a Facebook video's numeric id and its shape (width / height); the app builds Facebook's player
-- address from the id itself, so nothing saved can point the player anywhere else. Written by the
-- link-preview function (service role) only, like the rest of the row. Rolled back at the end.
begin;
select plan(11);

select has_column('public', 'link_previews', 'facebook_video_id', 'link_previews has facebook_video_id');
select has_column('public', 'link_previews', 'video_aspect', 'link_previews has video_aspect');

set local role service_role;
select lives_ok(
  $$ insert into public.link_previews (url, kind, title, site_name, facebook_video_id, video_aspect)
     values ('https://www.facebook.com/share/r/abc/', 'video', 'A reel', 'Facebook', '1524370369546414', 0.5625) $$,
  'the service role saves a Facebook video (a vertical reel)');
select lives_ok(
  $$ insert into public.link_previews (url, kind, facebook_video_id, video_aspect)
     values ('https://www.facebook.com/page/videos/1/', 'video', '12345', 1.7778) $$,
  '... and a wide one');
reset role;

-- What a row may hold.
select throws_ok(
  $$ insert into public.link_previews (url, kind, facebook_video_id, video_aspect)
     values ('https://www.facebook.com/x/', 'video', '123abc', 1) $$,
  '23514', null, 'an id is digits only');
select throws_ok(
  $$ insert into public.link_previews (url, kind, facebook_video_id, video_aspect)
     values ('https://www.facebook.com/y/', 'video', '1234/../plugins', 1) $$,
  '23514', null, '... never a path');
select throws_ok(
  $$ insert into public.link_previews (url, kind, facebook_video_id, video_aspect)
     values ('https://www.facebook.com/z/', 'page', '12345', 1) $$,
  '23514', null, 'only a video has an id');
select throws_ok(
  $$ insert into public.link_previews (url, kind, facebook_video_id)
     values ('https://www.facebook.com/w/', 'video', '12345') $$,
  '23514', null, 'an id comes with its shape');
select throws_ok(
  $$ insert into public.link_previews (url, kind, facebook_video_id, video_aspect)
     values ('https://www.facebook.com/v/', 'video', '12345', 9) $$,
  '23514', null, 'a believable shape (between 1:4 and 4:1)');
select throws_ok(
  $$ insert into public.link_previews (url, kind, video_aspect)
     values ('https://www.facebook.com/u/', 'video', 1) $$,
  '23514', null, 'no shape without an id');

-- A signed-in user reads them like any preview, and can't write them.
select tests.create_grow365_user('fern');
select tests.authenticate_as('fern');
select results_eq(
  $$ select facebook_video_id, video_aspect from public.link_previews
     where url = 'https://www.facebook.com/share/r/abc/' $$,
  $$ values ('1524370369546414'::text, 0.5625::real) $$,
  'a signed-in user reads the id and shape');
select tests.clear_authentication();

select * from finish();
rollback;
