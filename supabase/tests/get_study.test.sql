-- get_study (SPEC §6, §7, R1/R2; task 2.5): the reader's one study, only when the caller can
-- access it. Real clock through the public RPC (UTC users), fixed clocks through the private
-- body run as the server (UTC+14 and UTC−10, SPEC §10.1).
begin;
select plan(16);

select has_function('public', 'get_study', array['uuid'], 'public.get_study(uuid) exists');
select is(
  (select prosecdef from pg_proc where oid = 'public.get_study(uuid)'::regprocedure), false,
  'the public wrapper is SECURITY INVOKER'
);

-- This file owns its studies: clear the local seed (rolled back at the end).
delete from public.studies;

select tests.create_grow365_user('gina', 'Gina', 'UTC');
select tests.create_grow365_user('hugo', 'Hugo', 'UTC');
select tests.create_grow365_user('kiri', 'Kiri', 'Pacific/Kiritimati');
select tests.create_grow365_user('hana', 'Hana', 'Pacific/Honolulu');
insert into public.studies (study_date, title, express_url, cover_path, scripture_ref, is_published) values
  ((now() at time zone 'UTC')::date, 'Today', 'https://new.express.adobe.com/webpage/t', 'today.jpg', 'Psalm 1', true),
  ((now() at time zone 'UTC')::date - 1, 'Yesterday', 'https://new.express.adobe.com/webpage/y', null, null, true),
  ((now() at time zone 'UTC')::date + 1, 'Tomorrow', 'https://new.express.adobe.com/webpage/m', null, null, true),
  ((now() at time zone 'UTC')::date - 9, 'Old', 'https://new.express.adobe.com/webpage/o', null, null, true),
  ('2020-03-17', 'Fixed 17', 'https://new.express.adobe.com/webpage/f17', null, null, true),
  ('2020-03-20', 'Fixed 20', 'https://new.express.adobe.com/webpage/f20', null, null, true);
create temp table ids as select
  (select id from public.studies where title = 'Today') as today,
  (select id from public.studies where title = 'Yesterday') as yesterday,
  (select id from public.studies where title = 'Tomorrow') as tomorrow,
  (select id from public.studies where title = 'Old') as old,
  (select id from public.studies where title = 'Fixed 17') as f17,
  (select id from public.studies where title = 'Fixed 20') as f20;
grant select on ids to authenticated, anon;

-- Through the public RPC, as gina -------------------------------------------------------------
select tests.authenticate_as('gina');

select results_eq(
  $$ select title, cover_path, express_url, scripture_ref, reader_mode, study_date = (now() at time zone 'UTC')::date
       from public.get_study((select today from ids)) $$,
  $$ values ('Today'::text, 'today.jpg'::text, 'https://new.express.adobe.com/webpage/t'::text,
             'Psalm 1'::text, 'page'::text, true) $$,
  'today''s study comes back with its fields and the reader mode'
);
select is((select count(*) from public.get_study((select yesterday from ids))), 1::bigint,
  'R1 yesterday''s study opens');
select is((select count(*) from public.get_study((select tomorrow from ids))), 1::bigint,
  'R1 tomorrow''s study opens');
select throws_ok($$ select * from public.get_study((select old from ids)) $$,
  'STUDY_NOT_ACCESSIBLE', 'R1 a study outside the window (no interaction) is rejected');
select throws_ok($$ select * from public.get_study(gen_random_uuid()) $$,
  'STUDY_NOT_ACCESSIBLE', 'a study that doesn''t exist is rejected');
select throws_ok($$ select * from public.get_study(null) $$,
  'STUDY_NOT_ACCESSIBLE', 'a null id is rejected');
select throws_ok(
  $$ select * from private.get_study(tests.get_supabase_uid('hugo'), (select today from ids), now()) $$,
  'NOT_ALLOWED', 'a user cannot run the private body as someone else'
);
select tests.clear_authentication();

-- The reader mode follows app_config (decided in spike 0.7; "page" today).
reset role;  -- clear_authentication leaves the anon role; the setup below runs as the server
update public.app_config set value = '"static"' where key = 'reader_mode';
select tests.authenticate_as('gina');
select is((select reader_mode from public.get_study((select today from ids))), 'static',
  'reader_mode follows app_config');
select tests.clear_authentication();
reset role;
update public.app_config set value = '"page"' where key = 'reader_mode';

-- Unpublishing a study inside the window closes it.
update public.studies set is_published = false where id = (select tomorrow from ids);
select tests.authenticate_as('gina');
select throws_ok($$ select * from public.get_study((select tomorrow from ids)) $$,
  'STUDY_NOT_ACCESSIBLE', 'an unpublished study (inside the window) is rejected');
select tests.clear_authentication();
reset role;

-- Fixed clock, as the server: 2020-03-18 14:00 UTC is the 19th in Kiritimati (UTC+14) and
-- the 18th in Honolulu (UTC−10).
select is(
  (select count(*) from private.get_study(tests.get_supabase_uid('kiri'), (select f20 from ids),
     '2020-03-18 14:00:00+00')), 1::bigint,
  'UTC+14: the 20th is tomorrow, so it opens');
select throws_ok(
  $$ select * from private.get_study(tests.get_supabase_uid('kiri'), (select f17 from ids),
       '2020-03-18 14:00:00+00') $$,
  'STUDY_NOT_ACCESSIBLE', 'UTC+14: the 17th is two days ago, so it is rejected');
select is(
  (select count(*) from private.get_study(tests.get_supabase_uid('hana'), (select f17 from ids),
     '2020-03-18 14:00:00+00')), 1::bigint,
  'UTC−10: the 17th is yesterday, so it opens');
select throws_ok(
  $$ select * from private.get_study(tests.get_supabase_uid('hana'), (select f20 from ids),
       '2020-03-18 14:00:00+00') $$,
  'STUDY_NOT_ACCESSIBLE', 'UTC−10: the 20th is two days ahead, so it is rejected');

-- Anon gets nothing ----------------------------------------------------------------------------
set local role anon;
select throws_ok($$ select * from public.get_study((select today from ids)) $$,
  '42501', null, 'anon cannot call get_study');
reset role;

select * from finish();
rollback;
