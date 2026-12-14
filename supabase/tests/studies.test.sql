-- studies and the study window (SPEC §4, R1, §10.1; task 2.1).
-- Reads are RPC-only (decided 2026-11-29): RLS is on with no select policy, and the app reads
-- through home_studies() (later get_study, my_library). Time logic is tested through the private
-- functions with a fixed instant T = 2026-11-18 14:00 UTC, which gives the local dates in §10.1:
-- UTC 18th, Sydney (UTC+11) 19th, Kiritimati (UTC+14) 19th, Honolulu (UTC−10) 18th,
-- Chicago (UTC−6) 18th.
begin;
select plan(35);

-- Shape and lock-down -------------------------------------------------------------------------
select has_table('public', 'studies', 'studies exists');
select columns_are('public', 'studies', array[
  'id', 'study_date', 'title', 'express_url', 'cover_path', 'scripture_ref', 'summary',
  'special_label', 'month_day', 'is_published', 'source_row', 'created_at', 'updated_at'
], 'studies has the SPEC §4 columns');
select tests.rls_enabled('public', 'studies');
select policies_are('public', 'studies', array[]::text[],
  'studies has no policies: clients never read or write it directly');
select has_index('public', 'studies', 'studies_daily_date', array['study_date'],
  'one daily study per date (6.1g: specials have their own unique, specials.test.sql)');
select throws_ok(
  $$ insert into public.studies (study_date, title, express_url)
     values ('2030-01-01', 'Bad link', 'http://example.com/study') $$,
  '23514', null, 'express_url must be https'
);

-- This file owns its studies: clear the local seed (rolled back at the end).
delete from public.studies;

-- Fixture: published studies 15–22 Nov 2026 and one user per §10.1 timezone.
insert into public.studies (study_date, title, express_url)
select d::date, 'Study ' || to_char(d, 'DD Mon'), 'https://new.express.adobe.com/webpage/study-' || to_char(d, 'DD')
  from generate_series('2026-11-15'::date, '2026-11-22'::date, interval '1 day') as d;

select tests.create_grow365_user('utc_user', 'U', 'UTC');
select tests.create_grow365_user('sydney_user', 'S', 'Australia/Sydney');
select tests.create_grow365_user('kiritimati_user', 'K', 'Pacific/Kiritimati');
select tests.create_grow365_user('honolulu_user', 'H', 'Pacific/Honolulu');
select tests.create_grow365_user('chicago_user', 'C', 'America/Chicago');

create function pg_temp.visible_dates(p_user text) returns setof date language sql as $$
  select s.study_date from public.studies s
   where private.can_access_study(tests.get_supabase_uid(p_user), s.id,
                                  '2026-11-18 14:00:00+00'::timestamptz)
   order by 1
$$;

-- §10.1 local dates, including the DST checks -------------------------------------------------
select is(private.local_date(tests.get_supabase_uid('utc_user'), '2026-11-18 14:00+00'),
  '2026-11-18'::date, '10.1 UTC: local date 18 Nov');
select is(private.local_date(tests.get_supabase_uid('sydney_user'), '2026-11-18 14:00+00'),
  '2026-11-19'::date, '10.1 Australia/Sydney (UTC+11): local date 19 Nov');
select is(private.local_date(tests.get_supabase_uid('kiritimati_user'), '2026-11-18 14:00+00'),
  '2026-11-19'::date, '10.1 Pacific/Kiritimati (UTC+14): local date 19 Nov');
select is(private.local_date(tests.get_supabase_uid('honolulu_user'), '2026-11-18 14:00+00'),
  '2026-11-18'::date, '10.1 Pacific/Honolulu (UTC−10): local date 18 Nov');
select is(private.local_date(tests.get_supabase_uid('chicago_user'), '2026-11-18 14:00+00'),
  '2026-11-18'::date, '10.1 America/Chicago (UTC−6): local date 18 Nov');
select is(private.local_date(tests.get_supabase_uid('chicago_user'), '2026-11-02 05:30+00'),
  '2026-11-01'::date, '10.1 DST: Chicago at 2026-11-02 05:30 UTC is 1 Nov (fixed −5 would say 2 Nov)');
select is(private.local_date(tests.get_supabase_uid('sydney_user'), '2026-10-03 13:30+00'),
  '2026-10-03'::date, '10.1 DST: Sydney at 2026-10-03 13:30 UTC is 3 Oct (fixed +11 would say 4 Oct)');
select is(private.local_date(gen_random_uuid(), '2026-11-18 23:30+00'), '2026-11-18'::date,
  'a user without a profile falls back to UTC');

-- §10.1 visible study dates -------------------------------------------------------------------
select results_eq($$ select * from pg_temp.visible_dates('utc_user') $$,
  $$ values ('2026-11-17'::date), ('2026-11-18'), ('2026-11-19') $$, '10.1 UTC sees 17, 18, 19 Nov');
select results_eq($$ select * from pg_temp.visible_dates('sydney_user') $$,
  $$ values ('2026-11-18'::date), ('2026-11-19'), ('2026-11-20') $$,
  '10.1 Australia/Sydney sees 18, 19, 20 Nov (and not 21 Nov)');
select results_eq($$ select * from pg_temp.visible_dates('kiritimati_user') $$,
  $$ values ('2026-11-18'::date), ('2026-11-19'), ('2026-11-20') $$, '10.1 Pacific/Kiritimati sees 18, 19, 20 Nov');
select results_eq($$ select * from pg_temp.visible_dates('honolulu_user') $$,
  $$ values ('2026-11-17'::date), ('2026-11-18'), ('2026-11-19') $$, '10.1 Pacific/Honolulu sees 17, 18, 19 Nov');
select results_eq($$ select * from pg_temp.visible_dates('chicago_user') $$,
  $$ values ('2026-11-17'::date), ('2026-11-18'), ('2026-11-19') $$, '10.1 America/Chicago sees 17, 18, 19 Nov');

update public.studies set is_published = false where study_date = '2026-11-18';
select results_eq($$ select * from pg_temp.visible_dates('utc_user') $$,
  $$ values ('2026-11-17'::date), ('2026-11-19') $$, '10.1 an unpublished study inside the window is hidden');

-- home_studies (private body, fixed clock) ---------------------------------------------------
select results_eq(
  $$ select study_date, relative_day, title
       from private.home_studies(tests.get_supabase_uid('utc_user'), '2026-11-18 14:00+00') $$,
  $$ values ('2026-11-17'::date, -1, 'Study 17 Nov'::text), ('2026-11-19', 1, 'Study 19 Nov') $$,
  'home_studies leaves out an unpublished day (no row for today here)'
);
update public.studies set is_published = true where study_date = '2026-11-18';
select results_eq(
  $$ select study_date, relative_day
       from private.home_studies(tests.get_supabase_uid('sydney_user'), '2026-11-18 14:00+00') $$,
  $$ values ('2026-11-18'::date, -1), ('2026-11-19', 0), ('2026-11-20', 1) $$,
  'home_studies follows the caller''s local date (Sydney: 18, 19, 20 as −1, 0, +1)'
);
select is(
  (select express_url from private.home_studies(tests.get_supabase_uid('utc_user'), '2026-11-18 14:00+00')
    where relative_day = 0),
  'https://new.express.adobe.com/webpage/study-18',
  'home_studies returns the study link for studies in the window'
);
-- Home cards show the optional summary (home redesign, 2026-12-01); a study without one gives null.
update public.studies set summary = 'Light for the path.' where study_date = '2026-11-19';
select is(
  (select summary from private.home_studies(tests.get_supabase_uid('utc_user'), '2026-11-18 14:00+00')
    where relative_day = 1),
  'Light for the path.',
  'home_studies returns the study summary'
);
select is(
  (select summary from private.home_studies(tests.get_supabase_uid('utc_user'), '2026-11-18 14:00+00')
    where relative_day = 0),
  null,
  'home_studies returns a null summary when the study has none'
);
select columns_are('public', 'studies', array[
  'id', 'study_date', 'title', 'express_url', 'cover_path', 'scripture_ref', 'summary',
  'special_label', 'month_day', 'is_published', 'source_row', 'created_at', 'updated_at'
], 'shape unchanged after the fixture');

-- Nobody reads or writes studies directly ---------------------------------------------------
select tests.authenticate_as('utc_user');
select throws_ok($$ select count(*) from public.studies $$, '42501', null,
  'a signed-in user cannot read studies directly (RPC-only reads)');
select throws_ok($$ insert into public.studies (study_date, title, express_url)
  values ('2031-01-01', 'X', 'https://example.com') $$, '42501', null, 'a signed-in user cannot insert studies');
select throws_ok($$ update public.studies set title = 'X' $$, '42501', null,
  'a signed-in user cannot update studies');
select throws_ok($$ delete from public.studies $$, '42501', null, 'a signed-in user cannot delete studies');

-- The allowlisted private body refuses to run for anyone but the caller.
select throws_ok(
  $$ select * from private.home_studies(tests.get_supabase_uid('sydney_user'), now()) $$,
  'NOT_ALLOWED', 'a signed-in user cannot ask for another user''s home studies'
);
select lives_ok($$ select * from public.home_studies() $$,
  'a signed-in user can call public.home_studies()');
select throws_ok($$ select private.can_access_study(gen_random_uuid(), gen_random_uuid(), now()) $$,
  '42501', null, 'a signed-in user cannot call private.can_access_study directly');
select tests.clear_authentication();

set local role anon;
select throws_ok($$ select count(*) from public.studies $$, '42501', null, '10.1 anon sees nothing');
select throws_ok($$ select * from public.home_studies() $$, '42501', null, 'anon cannot call home_studies');
reset role;

select * from finish();
rollback;
