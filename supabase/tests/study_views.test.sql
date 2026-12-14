-- study_views and record_study_view (SPEC §4, §5, R3; task 2.1).
-- Uses the real clock through the public RPC: the fixture creates studies for yesterday, today
-- and tomorrow in UTC (the test users' timezone), plus one outside the window.
begin;
select plan(30);

select has_table('public', 'study_views', 'study_views exists');
select columns_are('public', 'study_views', array[
  'user_id', 'study_id', 'read_on', 'first_viewed_at', 'last_viewed_at', 'total_seconds', 'completed', 'completed_at'
], 'study_views has the SPEC §4 columns');
select tests.rls_enabled('public', 'study_views');
select policies_are('public', 'study_views', array['study_views: users read their own'],
  'study_views has only the read-own policy (writes go through record_study_view)');

-- This file owns its studies: clear the local seed (rolled back at the end).
delete from public.studies;

select tests.create_grow365_user('erin', 'Erin', 'UTC');
select tests.create_grow365_user('frank', 'Frank', 'UTC');
insert into public.studies (study_date, title, express_url, is_published) values
  ((now() at time zone 'UTC')::date, 'Today', 'https://new.express.adobe.com/webpage/t', true),
  ((now() at time zone 'UTC')::date - 1, 'Yesterday', 'https://new.express.adobe.com/webpage/y', true),
  ((now() at time zone 'UTC')::date + 1, 'Tomorrow', 'https://new.express.adobe.com/webpage/m', false),
  ((now() at time zone 'UTC')::date - 9, 'Old', 'https://new.express.adobe.com/webpage/o', true);
create temp table ids as select
  (select id from public.studies where title = 'Today') as today,
  (select id from public.studies where title = 'Yesterday') as yesterday,
  (select id from public.studies where title = 'Tomorrow') as unpublished,
  (select id from public.studies where title = 'Old') as old;
grant select on ids to authenticated, anon;

-- R3 through the public RPC, as erin ---------------------------------------------------------
select tests.authenticate_as('erin');

select throws_ok($$ select * from public.record_study_view((select old from ids), 30) $$,
  'STUDY_NOT_ACCESSIBLE', 'a study outside the window is rejected');
select throws_ok($$ select * from public.record_study_view((select unpublished from ids), 30) $$,
  'STUDY_NOT_ACCESSIBLE', 'an unpublished study is rejected');
select throws_ok($$ select * from public.record_study_view(gen_random_uuid(), 30) $$,
  'STUDY_NOT_ACCESSIBLE', 'a study that doesn''t exist is rejected');
select throws_ok($$ select * from public.record_study_view((select today from ids), 0) $$,
  'INVALID_INPUT', 'zero seconds is rejected');
select throws_ok($$ select * from public.record_study_view((select today from ids), -5) $$,
  'INVALID_INPUT', 'negative seconds are rejected');
select throws_ok($$ select * from public.record_study_view((select today from ids), null) $$,
  'INVALID_INPUT', 'null seconds are rejected');
select is((select count(*) from public.study_views), 0::bigint, 'rejected reports record nothing');

select results_eq($$ select completed from public.record_study_view((select today from ids), 10) $$,
  $$ values (false) $$, 'R3 10 s: not completed yet (threshold 20 s)');
select results_eq($$ select total_seconds, completed, completed_at is null from public.study_views
                     where study_id = (select today from ids) $$,
  $$ values (10, false, true) $$, 'the first report creates the view with 10 s');
select results_eq($$ select completed from public.record_study_view((select today from ids), 15) $$,
  $$ values (true) $$, 'R3 25 s in total: completed');
select results_eq($$ select total_seconds, completed, completed_at is not null from public.study_views
                     where study_id = (select today from ids) $$,
  $$ values (25, true, true) $$, 'completion is stamped');
select lives_ok($$ select * from public.record_study_view((select today from ids), 500) $$,
  'a 500 s report is accepted');
select results_eq($$ select total_seconds from public.study_views where study_id = (select today from ids) $$,
  $$ values (85) $$, 'R3 a report over 60 s counts as 60 s');
select lives_ok($$ select * from public.record_study_view((select yesterday from ids), 20) $$,
  'yesterday''s study can be viewed too');

-- Total cap and permanent completion (set up as the server, then report as erin) -------------
select tests.clear_authentication();
reset role;  -- clear_authentication leaves the anon role; the setup below runs as the server
update public.study_views set total_seconds = 7190 where study_id = (select today from ids);
update public.app_config set value = '9000' where key = 'min_view_seconds';
select tests.authenticate_as('erin');
select results_eq($$ select completed from public.record_study_view((select today from ids), 60) $$,
  $$ values (true) $$, 'R3 completion is permanent, even if the threshold rises later');
select results_eq($$ select total_seconds from public.study_views where study_id = (select today from ids) $$,
  $$ values (7200) $$, 'R3 the total is capped at 7,200 s');
select tests.clear_authentication();
reset role;
update public.app_config set value = '20' where key = 'min_view_seconds';

-- RLS: own rows only; no direct writes ------------------------------------------------------
select tests.authenticate_as('erin');
select is((select count(*) from public.study_views), 2::bigint, 'erin reads her own two views');
select throws_ok($$ insert into public.study_views (user_id, study_id, total_seconds)
                     values (auth.uid(), (select old from ids), 7200) $$,
  '42501', null, 'a user cannot insert views directly');
select throws_ok($$ update public.study_views set completed = true $$, '42501', null,
  'a user cannot update views directly');
select throws_ok($$ delete from public.study_views $$, '42501', null, 'a user cannot delete views directly');
select throws_ok(
  $$ select * from private.record_study_view(tests.get_supabase_uid('frank'), (select today from ids), 30, now()) $$,
  'NOT_ALLOWED', 'a user cannot record a view for someone else through the private body'
);
select tests.clear_authentication();

select tests.authenticate_as('frank');
select is((select count(*) from public.study_views), 0::bigint, 'another user sees none of erin''s views');
select results_eq($$ select completed from public.record_study_view((select today from ids), 5) $$,
  $$ values (false) $$, 'frank''s views are his own');
select is((select count(*) from public.study_views), 1::bigint, 'frank now reads exactly his one view');
select tests.clear_authentication();

set local role anon;
select throws_ok($$ select * from public.record_study_view((select today from ids), 30) $$,
  '42501', null, 'anon cannot record views');
select throws_ok($$ select count(*) from public.study_views $$, '42501', null, 'anon cannot read views');
reset role;

select * from finish();
rollback;
