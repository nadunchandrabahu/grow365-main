-- my_library (SPEC R2, §6; task 3.3): every published study the caller has interacted with
-- (bookmark or linked journal entry), newest first, with whether it opens now. Proves the
-- PLAN 3.3 rows: an old study opens with an interaction and doesn't without one; with the
-- paywall on and no entitlement it is locked.
-- UTC users at T = 2026-11-18 12:00Z (today 18 Nov). Interactions are made on the day the
-- study was "today", because they need access at the time.
begin;
select plan(27);

delete from public.studies;
insert into public.studies (study_date, title, express_url, cover_path, is_published) values
  ('2026-11-10', 'Blessed is the man', 'https://new.express.adobe.com/webpage/m1110', '2026-11-10/cover.jpg', true),
  ('2026-11-11', 'Withdrawn study', 'https://new.express.adobe.com/webpage/m1111', null, true),
  ('2026-11-12', 'The Lord is my shepherd', 'https://new.express.adobe.com/webpage/m1112', null, true),
  ('2026-11-17', 'Yesterday''s study', 'https://new.express.adobe.com/webpage/m1117', null, true),
  ('2026-11-18', 'Walking in the Light', 'https://new.express.adobe.com/webpage/m1118', '2026-11-18/cover.jpg', true),
  ('2026-11-19', 'Tomorrow''s study', 'https://new.express.adobe.com/webpage/m1119', null, true);

create temporary table ids on commit drop as
  select (select id from public.studies where study_date = '2026-11-10') as s10,
         (select id from public.studies where study_date = '2026-11-11') as s11,
         (select id from public.studies where study_date = '2026-11-12') as s12,
         (select id from public.studies where study_date = '2026-11-18') as s18;
grant select on ids to authenticated, anon;

select tests.create_grow365_user('nia', 'Nia', 'UTC');
select tests.create_grow365_user('owen', 'Owen', 'UTC');
select tests.create_grow365_user('kiri', 'Kiri', 'Pacific/Kiritimati');

-- Shape -------------------------------------------------------------------------------------
select has_function('public', 'my_library', array[]::text[], 'public.my_library() exists');
select is((select prosecdef from pg_proc where oid = 'public.my_library()'::regprocedure), false,
  'the public wrapper is SECURITY INVOKER');
select is_definer('private', 'my_library', array['uuid', 'timestamp with time zone'],
  'the private body is SECURITY DEFINER (reads studies)');
select is_empty($$ select * from private.my_library(tests.get_supabase_uid('nia'), '2026-11-18 12:00Z') $$,
  'a new account''s library is empty');

-- Nia's interactions ------------------------------------------------------------------------
select private.add_bookmark(tests.get_supabase_uid('nia'), (select s10 from ids), '2026-11-10 12:00Z');
select private.add_bookmark(tests.get_supabase_uid('nia'), (select s11 from ids), '2026-11-11 12:00Z');
select private.create_journal_entry(tests.get_supabase_uid('nia'), 'Still waters', (select s12 from ids), '2026-11-12 12:00Z');
select private.create_journal_entry(tests.get_supabase_uid('nia'), 'Goodness and mercy', (select s12 from ids), '2026-11-12 13:00Z');
select private.create_journal_entry(tests.get_supabase_uid('nia'), 'A prayer on its own', null, '2026-11-13 12:00Z');
select private.add_bookmark(tests.get_supabase_uid('nia'), (select s18 from ids), '2026-11-18 08:00Z');
select private.create_journal_entry(tests.get_supabase_uid('nia'), 'On the light', (select s18 from ids), '2026-11-18 09:00Z');
update public.studies set is_published = false where study_date = '2026-11-11';
-- Pia writes about the same study: it mustn't count in Nia's library.
select tests.create_grow365_user('pia', 'Pia', 'UTC');
select private.create_journal_entry(tests.get_supabase_uid('pia'), 'Pia''s thoughts', (select s12 from ids), '2026-11-12 14:00Z');

select results_eq(
  $$ select study_date, title, cover_path, bookmarked, journal_count, post_count, accessible
       from private.my_library(tests.get_supabase_uid('nia'), '2026-11-18 12:00Z') $$,
  $$ values ('2026-11-18'::date, 'Walking in the Light'::text, '2026-11-18/cover.jpg'::text, true, 1, 0, true),
            ('2026-11-12', 'The Lord is my shepherd', null, false, 2, 0, true),
            ('2026-11-10', 'Blessed is the man', '2026-11-10/cover.jpg', true, 0, 0, true) $$,
  'every interacted study, newest first, with bookmark and journal counts; all accessible (paywall off)');
select is((select count(*)::int from private.my_library(tests.get_supabase_uid('nia'), '2026-11-18 12:00Z')
            where study_date = '2026-11-11'), 0,
  'an unpublished study is left out, even when bookmarked');
select is((select count(*)::int from private.my_library(tests.get_supabase_uid('nia'), '2026-11-18 12:00Z')
            where study_date in ('2026-11-17', '2026-11-19')), 0,
  'studies without an interaction aren''t listed, even in the window');

-- PLAN 3.3: an old study opens with an interaction and doesn't without one ------------------
select is((select count(*)::int from private.get_study(tests.get_supabase_uid('nia'), (select s10 from ids), '2026-11-18 12:00Z')), 1,
  '3.3 an old bookmarked study opens (get_study)');
select is((select count(*)::int from private.get_study(tests.get_supabase_uid('nia'), (select s12 from ids), '2026-11-18 12:00Z')), 1,
  '3.3 an old study with a linked journal entry opens (get_study)');
select throws_ok($$ select * from private.get_study(tests.get_supabase_uid('owen'), (select s10 from ids), '2026-11-18 12:00Z') $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', '3.3 the same old study doesn''t open for someone without an interaction');
select is_empty($$ select * from private.my_library(tests.get_supabase_uid('owen'), '2026-11-18 12:00Z') $$,
  'another user''s bookmarks and entries don''t appear in owen''s library');
select is_empty($$ select l.study_date from private.my_library(tests.get_supabase_uid('nia'), '2026-11-18 12:00Z') l
                    where l.accessible is distinct from private.can_access_study(tests.get_supabase_uid('nia'), l.study_id, '2026-11-18 12:00Z') $$,
  'accessible matches the access rule (can_access_study) on every row, paywall off');

-- PLAN 3.3: paywall on, no entitlement → locked ---------------------------------------------
update public.app_config set value = 'true' where key = 'paywall_enabled';
select results_eq(
  $$ select study_date, accessible from private.my_library(tests.get_supabase_uid('nia'), '2026-11-18 12:00Z') $$,
  $$ values ('2026-11-18'::date, true), ('2026-11-12', false), ('2026-11-10', false) $$,
  '3.3 paywall on, no entitlement: old studies are locked, today''s stays open');
select throws_ok($$ select * from private.get_study(tests.get_supabase_uid('nia'), (select s10 from ids), '2026-11-18 12:00Z') $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', '3.3 paywall on: the locked study doesn''t open either');
select is_empty($$ select l.study_date from private.my_library(tests.get_supabase_uid('nia'), '2026-11-18 12:00Z') l
                    where l.accessible is distinct from private.can_access_study(tests.get_supabase_uid('nia'), l.study_id, '2026-11-18 12:00Z') $$,
  'accessible matches the access rule on every row, paywall on');
update public.app_config set value = 'false' where key = 'paywall_enabled';

-- The window follows the caller's timezone ----------------------------------------------------
-- Kiri (UTC+14) is on 19 Nov at T, so 18 Nov is "yesterday" and still in the window; 10 Nov isn't.
select private.add_bookmark(tests.get_supabase_uid('kiri'), (select s18 from ids), '2026-11-18 12:00Z');
select private.add_bookmark(tests.get_supabase_uid('kiri'), (select s10 from ids), '2026-11-09 12:00Z');
update public.app_config set value = 'true' where key = 'paywall_enabled';
select results_eq(
  $$ select study_date, accessible from private.my_library(tests.get_supabase_uid('kiri'), '2026-11-18 12:00Z') $$,
  $$ values ('2026-11-18'::date, true), ('2026-11-10', false) $$,
  'UTC+14: the window is the caller''s local yesterday–tomorrow (paywall on)');
update public.app_config set value = 'false' where key = 'paywall_enabled';

-- Removing the only interaction takes it off the list and closes it again --------------------
delete from public.bookmarks where user_id = tests.get_supabase_uid('nia') and study_id = (select s10 from ids);
select is((select count(*)::int from private.my_library(tests.get_supabase_uid('nia'), '2026-11-18 12:00Z')
            where study_date = '2026-11-10'), 0,
  'removing the only bookmark takes the study off the list');
select throws_ok($$ select * from private.get_study(tests.get_supabase_uid('nia'), (select s10 from ids), '2026-11-18 12:00Z') $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', '... and it doesn''t open any more');

select throws_ok($$ select * from private.my_library(null, '2026-11-18 12:00Z') $$,
  'P0001', 'NOT_ALLOWED', 'a null user is refused');

-- Group posts count too (task 4.1): post_count, and only posts that aren't deleted or hidden ---
select tests.create_grow365_user('quinn', 'Quinn', 'UTC');
select tests.create_grow365_user('mod', 'Mod', 'UTC');
update public.profiles set is_moderator = true where id = tests.get_supabase_uid('mod');
create temp table quinn_group as
  select private.create_group(tests.get_supabase_uid('quinn'), 'Shepherd readers', '', null, '2026-11-12 08:00Z') as id;
select private.join_group(tests.get_supabase_uid('pia'), (select id from quinn_group), null, '2026-11-12 08:00Z');
create temp table quinn_posts as
  select private.create_group_post(tests.get_supabase_uid('quinn'), (select id from quinn_group), 'question',
           'Who is the shepherd?', (select s12 from ids), null, '2026-11-12 09:00Z') as question;
select private.create_group_post(tests.get_supabase_uid('quinn'), (select id from quinn_group), 'message',
  'Answering myself', (select s12 from ids), (select question from quinn_posts), '2026-11-12 09:05Z');
select private.create_group_post(tests.get_supabase_uid('pia'), (select id from quinn_group), 'message',
  'Pia on the 18th', (select s18 from ids), null, '2026-11-18 09:00Z');
select private.delete_group_post(tests.get_supabase_uid('quinn'),
  private.create_group_post(tests.get_supabase_uid('quinn'), (select id from quinn_group), 'message',
    'Deleted later', (select s18 from ids), null, '2026-11-18 09:10Z'),
  '2026-11-18 09:20Z');
select private.hide_post(tests.get_supabase_uid('mod'),
  private.create_group_post(tests.get_supabase_uid('quinn'), (select id from quinn_group), 'message',
    'Hidden later', (select s18 from ids), null, '2026-11-18 09:30Z'),
  '2026-11-18 09:40Z');
select results_eq(
  $$ select study_date, bookmarked, journal_count, post_count, accessible
       from private.my_library(tests.get_supabase_uid('quinn'), '2026-11-18 12:00Z') $$,
  $$ values ('2026-11-12'::date, false, 0, 2, true) $$,
  '4.1 group posts linked to a study list it with post_count; deleted and hidden posts and others'' posts don''t count');
select is((select count(*)::int from private.get_study(tests.get_supabase_uid('quinn'), (select s12 from ids), '2026-11-18 12:00Z')), 1,
  '4.1 an old study the user asked about in a group opens');
select results_eq(
  $$ select study_date, journal_count, post_count from private.my_library(tests.get_supabase_uid('pia'), '2026-11-18 12:00Z') $$,
  $$ values ('2026-11-18'::date, 0, 1), ('2026-11-12', 1, 0) $$,
  'pia''s library has her post on the 18th and her journal entry on the 12th');

-- As clients ----------------------------------------------------------------------------------
select tests.authenticate_as('nia');
select is((select count(*)::int from public.my_library()), 2,
  'public.my_library returns the caller''s own library');
select tests.clear_authentication();
select tests.authenticate_as('owen');
select is_empty($$ select * from public.my_library() $$, 'owen''s own library is empty');
select throws_ok($$ select * from private.my_library(tests.get_supabase_uid('nia'), now()) $$,
  'P0001', 'NOT_ALLOWED', 'owen can''t read nia''s library through the private body');
select tests.clear_authentication();
reset role;

set local role anon;
select throws_ok($$ select * from public.my_library() $$, '42501', null, 'anon can''t call my_library');
select throws_ok($$ select * from private.my_library(gen_random_uuid(), now()) $$, '42501', null,
  'anon can''t call the private body');
reset role;

select * from finish();
rollback;
