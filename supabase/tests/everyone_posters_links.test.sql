-- Lou's updates' posters by email, and link previews (the human's request, 2026-12-15; SPEC R16).
-- Posters: the accounts with the two named addresses, once confirmed; kept in step by a trigger on
-- auth.users. Link previews: written by the link-preview function (service role), read by everyone
-- signed in, nobody else. Rolled back at the end.
begin;
select plan(26);

create function pg_temp.lou() returns uuid language sql stable as $$
  select g.id from public.groups g where g.everyone;
$$;
-- Signs someone up the way the app does (terms accepted), unconfirmed.
create function pg_temp.sign_up(p_name text, p_email text) returns uuid language sql as $$
  select tests.create_supabase_user(p_name, p_email, null,
    jsonb_build_object('terms_accepted', true, 'display_name', p_name));
$$;
create function pg_temp.confirm(p_user uuid) returns void language sql as $$
  update auth.users set email_confirmed_at = '2026-12-15 09:00Z' where id = p_user;
$$;
create function pg_temp.poster(p_user uuid) returns boolean language sql stable as $$
  select exists (select 1 from public.group_posters gp
                  where gp.group_id = pg_temp.lou() and gp.user_id = p_user);
$$;

-- Posters by email --------------------------------------------------------------------------------
select results_eq(
  $$ select email from private.everyone_poster_emails order by email $$,
  $$ values ('lou@grow365.net'::text), ('nadun.c.97@gmail.com'::text) $$,
  'the posters are the two addresses the human named');

select pg_temp.sign_up('lou', 'lou@grow365.net');
select ok(not pg_temp.poster(tests.get_supabase_uid('lou')),
  'a named address that isn''t confirmed yet isn''t a poster');
select pg_temp.confirm(tests.get_supabase_uid('lou'));
select ok(pg_temp.poster(tests.get_supabase_uid('lou')),
  'confirming the address (the sign-up code) makes them a poster');

-- A social sign-in arrives confirmed, in any letter case.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data,
                        created_at, updated_at)
values ('00000000-0000-4000-8000-0000000c0de1', 'Nadun.C.97@Gmail.com', '2026-12-15 09:00Z',
        '{"full_name": "Nadun"}', '{"provider": "google"}', now(), now());
select ok(pg_temp.poster('00000000-0000-4000-8000-0000000c0de1'),
  'a social sign-in with the other named address is a poster at once, whatever the letter case');

select pg_temp.sign_up('amy', 'amy@example.com');
select pg_temp.confirm(tests.get_supabase_uid('amy'));
select ok(not pg_temp.poster(tests.get_supabase_uid('amy')),
  'any other confirmed address is not a poster');

-- Moving address (Auth changes `email` only once the new one is confirmed).
update auth.users set email = 'lou.fortier@example.com' where id = tests.get_supabase_uid('lou');
select ok(not pg_temp.poster(tests.get_supabase_uid('lou')),
  'a poster who moves to another address stops being one');
update auth.users set email = 'lou@grow365.net' where id = tests.get_supabase_uid('amy');
select ok(pg_temp.poster(tests.get_supabase_uid('amy')),
  'an account that moves to a named address becomes a poster');

-- Someone made a poster another way (the local seed's Bob) is left alone.
select pg_temp.sign_up('bea', 'bea@example.com');
select pg_temp.confirm(tests.get_supabase_uid('bea'));
insert into public.group_posters (group_id, user_id) values (pg_temp.lou(), tests.get_supabase_uid('bea'));
update auth.users set email = 'bea.b@example.com' where id = tests.get_supabase_uid('bea');
select ok(pg_temp.poster(tests.get_supabase_uid('bea')),
  'a poster added another way keeps posting when their address changes');

-- Posting: the named poster may, everyone else still can't.
select lives_ok(
  $$ select private.create_group_post(tests.get_supabase_uid('amy'), pg_temp.lou(), 'message',
       'Watch this: https://youtu.be/dQw4w9WgXcQ', null, null, '2026-12-15 09:10Z') $$,
  'a named poster posts an update with a link');
select throws_ok(
  $$ select private.create_group_post(tests.get_supabase_uid('lou'), pg_temp.lou(), 'message',
       'Hello', null, null, '2026-12-15 09:10Z') $$,
  'P0001', 'READ_ONLY_GROUP', 'a former poster can''t (READ_ONLY_GROUP)');

-- Nothing here is open to the app.
select ok(not has_function_privilege('authenticated', 'private.sync_everyone_poster()', 'execute'),
  'signed-in users can''t run the poster trigger');
select ok(not has_function_privilege('anon', 'private.sync_everyone_poster()', 'execute'),
  '... nor anon');
select tests.authenticate_as('amy');
select throws_ok(
  $$ select count(*) from private.everyone_poster_emails $$,
  '42501', null, 'signed-in users can''t read the named addresses');
select throws_ok(
  $$ insert into public.group_posters (group_id, user_id) values (pg_temp.lou(), auth.uid()) $$,
  '42501', null, 'nobody adds themselves as a poster');
select tests.clear_authentication();

-- Link previews -----------------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.link_previews'::regclass),
  'link_previews has RLS on');
-- The function writes as the service role.
set local role service_role;
select lives_ok(
  $$ insert into public.link_previews (url, kind, title, description, image_url, site_name)
     values ('https://example.org/news', 'page', 'News', 'What happened', 'https://example.org/a.jpg', 'Example') $$,
  'the service role saves a preview');
reset role;

select tests.authenticate_as('bea');
select results_eq(
  $$ select url, title from public.link_previews where url = 'https://example.org/news' $$,
  $$ values ('https://example.org/news'::text, 'News'::text) $$,
  'a signed-in user reads it');
select throws_ok(
  $$ insert into public.link_previews (url, kind) values ('https://example.org/mine', 'page') $$,
  '42501', null, 'a signed-in user can''t add one');
select throws_ok(
  $$ update public.link_previews set title = 'Changed' $$,
  '42501', null, '... nor change one');
select throws_ok(
  $$ delete from public.link_previews $$,
  '42501', null, '... nor delete one');
select tests.clear_authentication();
set local role anon;
select throws_ok(
  $$ select count(*) from public.link_previews $$,
  '42501', null, 'anon can''t read them');
reset role;
select is((select title from public.link_previews where url = 'https://example.org/news'), 'News',
  'the preview is unchanged');

-- What a row may hold.
select throws_ok(
  $$ insert into public.link_previews (url, kind) values ('http://example.org/plain', 'page') $$,
  '23514', null, 'only https links');
select throws_ok(
  $$ insert into public.link_previews (url, kind, image_url) values ('https://example.org/b', 'page', 'http://example.org/b.jpg') $$,
  '23514', null, 'only https pictures');
select throws_ok(
  $$ insert into public.link_previews (url, kind) values ('https://example.org/c', 'podcast') $$,
  '23514', null, 'a page or a video');
select throws_ok(
  $$ insert into public.link_previews (url, kind, title) values ('https://example.org/d', 'page', repeat('t', 301)) $$,
  '23514', null, 'a title of up to 300 characters');

select * from finish();
rollback;
