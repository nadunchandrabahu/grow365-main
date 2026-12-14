-- Streak (SPEC R4, §6, §10.3; task 2.6): get_my_streak and record_study_view's current_streak.
-- Every row of SPEC §10.3 runs through the private body as the server with the fixed instant
-- T = 2026-11-18 13:30 UTC. The public wrapper, NOT_ALLOWED and anon run as clients.
begin;
select plan(37);

select has_function('public', 'get_my_streak', array[]::text[], 'public.get_my_streak() exists');
select is(
  (select prosecdef from pg_proc where oid = 'public.get_my_streak()'::regprocedure), false,
  'the public wrapper is SECURITY INVOKER'
);

-- This file owns its studies: clear the local seed (rolled back at the end). A published study
-- for every date from 1 Oct to 25 Nov 2026 ("studies exist for every date unless stated").
delete from public.studies;
insert into public.studies (study_date, title, express_url, is_published)
  select d::date, 'Study ' || d::date, 'https://new.express.adobe.com/webpage/s' || to_char(d, 'MMDD'), true
    from generate_series('2026-10-01'::date, '2026-11-25'::date, interval '1 day') as d;

select tests.create_grow365_user('sam', 'Sam', 'UTC');
select tests.create_grow365_user('tess', 'Tess', 'UTC');
select tests.create_grow365_user('kiri', 'Kiri', 'Pacific/Kiritimati');
select tests.create_grow365_user('hana', 'Hana', 'Pacific/Honolulu');
select tests.create_grow365_user('chi', 'Chi', 'America/Chicago');

-- Replace a user's views with completed views on the given November dates.
create function pg_temp.completed_on(p_user text, p_days integer[])
returns void language sql as $$
  delete from public.study_views where user_id = tests.get_supabase_uid(p_user);
  insert into public.study_views (user_id, study_id, read_on, first_viewed_at, last_viewed_at, total_seconds, completed, completed_at)
    select tests.get_supabase_uid(p_user), s.id, s.study_date, '2026-11-18 08:00Z', '2026-11-18 08:00Z', 30, true, '2026-11-18 08:00Z'
      from public.studies s
     where s.study_date in (select ('2026-11-01'::date + (day - 1)) from unnest(p_days) as day);
$$;

-- current, longest, today_completed for a user at T.
create function pg_temp.streak_at_t(p_user text)
returns table (current integer, longest integer, today_completed boolean)
language sql as $$
  select * from private.get_my_streak(tests.get_supabase_uid(p_user), '2026-11-18 13:30Z');
$$;

-- SPEC §10.3, UTC user at T (today = 18 Nov) ---------------------------------------------------
select pg_temp.completed_on('sam', array[]::integer[]);
select results_eq($$ select * from pg_temp.streak_at_t('sam') $$, $$ values (0, 0, false) $$,
  '§10.3 none → today_completed false, current 0');

select pg_temp.completed_on('sam', array[18]);
select results_eq($$ select * from pg_temp.streak_at_t('sam') $$, $$ values (1, 1, true) $$,
  '§10.3 18 → today_completed true, current 1');

select pg_temp.completed_on('sam', array[17, 18]);
select results_eq($$ select * from pg_temp.streak_at_t('sam') $$, $$ values (2, 2, true) $$,
  '§10.3 17, 18 → true, 2');

select pg_temp.completed_on('sam', array[17]);
select results_eq($$ select * from pg_temp.streak_at_t('sam') $$, $$ values (1, 1, false) $$,
  '§10.3 17 → false, 1 (today not read yet keeps yesterday''s streak)');

select pg_temp.completed_on('sam', array[16, 17]);
select results_eq($$ select * from pg_temp.streak_at_t('sam') $$, $$ values (2, 2, false) $$,
  '§10.3 16, 17 → false, 2');

select pg_temp.completed_on('sam', array[15, 17, 18]);
select results_eq($$ select * from pg_temp.streak_at_t('sam') $$, $$ values (2, 2, true) $$,
  '§10.3 15, 17, 18 → true, 2 (16 missed breaks it)');

select pg_temp.completed_on('sam', array[18, 19]);
select results_eq($$ select * from pg_temp.streak_at_t('sam') $$, $$ values (1, 1, true) $$,
  '§10.3 18, 19 (tomorrow read early) → true, 1');

select results_eq(
  $$ select * from private.get_my_streak(tests.get_supabase_uid('sam'), '2026-11-19 13:30Z') $$,
  $$ values (2, 2, true) $$,
  'R4 tomorrow read early counts once tomorrow arrives (19 Nov → 2)');

update public.studies set is_published = false where study_date = '2026-11-17';
select pg_temp.completed_on('sam', array[16, 18]);
select results_eq($$ select * from pg_temp.streak_at_t('sam') $$, $$ values (2, 2, true) $$,
  '§10.3 16, 18; no study published for 17 → true, 2');
select pg_temp.completed_on('sam', array[16, 17, 18]);
select results_eq($$ select * from pg_temp.streak_at_t('sam') $$, $$ values (2, 2, true) $$,
  'R4 a view of a study that is no longer published neither counts nor breaks the streak');
update public.studies set is_published = true where study_date = '2026-11-17';

delete from public.studies where study_date = '2026-11-17';
select pg_temp.completed_on('sam', array[16, 18]);
select results_eq($$ select * from pg_temp.streak_at_t('sam') $$, $$ values (2, 2, true) $$,
  'R4 a date with no study at all is skipped too');
insert into public.studies (study_date, title, express_url, is_published)
  values ('2026-11-17', 'Study 2026-11-17', 'https://new.express.adobe.com/webpage/s1117', true);

select pg_temp.completed_on('sam', array[16, 17, 18]);
update public.study_views set completed_at = '2026-11-17 07:00Z', first_viewed_at = '2026-11-17 07:00Z'
 where user_id = tests.get_supabase_uid('sam')
   and study_id = (select id from public.studies where study_date = '2026-11-16');
select results_eq($$ select * from pg_temp.streak_at_t('sam') $$, $$ values (3, 3, true) $$,
  '§10.3 16 (read on the 17th), 17, 18 → true, 3');

select pg_temp.completed_on('sam', array[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 17, 18]);
select results_eq($$ select * from pg_temp.streak_at_t('sam') $$, $$ values (2, 10, true) $$,
  '§10.3 1–10 Nov, then 17, 18 → true, 2 (longest 10)');

select pg_temp.completed_on('kiri', array[18, 19]);
select results_eq($$ select * from pg_temp.streak_at_t('kiri') $$, $$ values (2, 2, true) $$,
  '§10.3 Pacific/Kiritimati user (local 19 Nov), views 18 and 19 → true, 2');

-- More edges ----------------------------------------------------------------------------------
select pg_temp.completed_on('hana', array[17]);
select results_eq($$ select * from pg_temp.streak_at_t('hana') $$, $$ values (1, 1, false) $$,
  'Pacific/Honolulu user (local 18 Nov, 03:30), view 17 → false, 1');
select pg_temp.completed_on('hana', array[18, 19]);
select results_eq($$ select * from pg_temp.streak_at_t('hana') $$, $$ values (1, 1, true) $$,
  'Pacific/Honolulu user, views 18 and 19 → 19 is still tomorrow there → true, 1');

-- DST (SPEC §10.1): Chicago at 2026-11-02 05:30 UTC is still 1 Nov (a fixed −5 would give 2 Nov).
delete from public.study_views where user_id = tests.get_supabase_uid('chi');
insert into public.study_views (user_id, study_id, read_on, total_seconds, completed, completed_at)
  select tests.get_supabase_uid('chi'), s.id, s.study_date, 30, true, '2026-11-01 12:00Z'
    from public.studies s where s.study_date in ('2026-10-31', '2026-11-01');
select results_eq(
  $$ select * from private.get_my_streak(tests.get_supabase_uid('chi'), '2026-11-02 05:30Z') $$,
  $$ values (2, 2, true) $$, 'America/Chicago across the DST change: local 1 Nov, views 31 Oct and 1 Nov → true, 2');

select pg_temp.completed_on('sam', array[17]);
insert into public.study_views (user_id, study_id, read_on, total_seconds, completed)
  select tests.get_supabase_uid('sam'), s.id, s.study_date, 10, false from public.studies s where s.study_date = '2026-11-18';
select results_eq($$ select * from pg_temp.streak_at_t('sam') $$, $$ values (1, 1, false) $$,
  'R3 a view that is not completed (10 s) does not count');

select pg_temp.completed_on('tess', array[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
select results_eq($$ select * from pg_temp.streak_at_t('sam') $$, $$ values (1, 1, false) $$,
  'another user''s views never count');
select results_eq($$ select * from pg_temp.streak_at_t('tess') $$, $$ values (18, 18, true) $$,
  'a long run is counted in full (18)');

-- record_study_view returns the streak after the report (SPEC §6) -----------------------------
select pg_temp.completed_on('sam', array[16, 17]);
select results_eq(
  $$ select completed, current_streak from private.record_study_view(
       tests.get_supabase_uid('sam'), (select id from public.studies where study_date = '2026-11-18'), 5, '2026-11-18 13:30Z') $$,
  $$ values (false, 2) $$, 'a report that doesn''t complete today''s view returns the streak so far (2)');
select results_eq(
  $$ select completed, current_streak from private.record_study_view(
       tests.get_supabase_uid('sam'), (select id from public.studies where study_date = '2026-11-18'), 15, '2026-11-18 13:31Z') $$,
  $$ values (true, 3) $$, 'the report that completes today''s view returns the grown streak (3)');
select results_eq(
  $$ select completed, current_streak from private.record_study_view(
       tests.get_supabase_uid('sam'), (select id from public.studies where study_date = '2026-11-19'), 30, '2026-11-18 13:32Z') $$,
  $$ values (true, 3) $$, 'completing tomorrow''s study early leaves today''s streak at 3');
select results_eq(
  $$ select * from private.get_my_streak(tests.get_supabase_uid('sam'), '2026-11-18 13:33Z') $$,
  $$ values (3, 3, true) $$, 'get_my_streak agrees with record_study_view');

-- Through the public RPC (real clock), NOT_ALLOWED and anon ------------------------------------
-- Real today, so the seedless table needs studies around the real date too.
insert into public.studies (study_date, title, express_url, is_published)
  select d::date, 'Real ' || d::date, 'https://new.express.adobe.com/webpage/r' || to_char(d, 'YYYYMMDD'), true
    from generate_series((now() at time zone 'UTC')::date - 2, (now() at time zone 'UTC')::date + 1, interval '1 day') as d
   where not exists (select 1 from public.studies s where s.study_date = d::date);
create temp table real_ids as
  select id as today from public.studies where study_date = (now() at time zone 'UTC')::date;
grant select on real_ids to authenticated;
select tests.create_grow365_user('uma', 'Uma', 'UTC');
select tests.authenticate_as('uma');
select results_eq($$ select current, longest, today_completed from public.get_my_streak() $$,
  $$ values (0, 0, false) $$, 'public.get_my_streak() reads the caller''s own streak at the real time');
select results_eq(
  $$ select completed, current_streak from public.record_study_view(
       (select today from real_ids), 25) $$,
  $$ values (true, 1) $$, 'public.record_study_view returns completed and current_streak');
select results_eq($$ select current, longest, today_completed from public.get_my_streak() $$,
  $$ values (1, 1, true) $$, 'the streak grows after a completed view');
select throws_ok(
  $$ select * from private.get_my_streak(tests.get_supabase_uid('sam'), now()) $$,
  'NOT_ALLOWED', 'a user cannot read someone else''s streak through the private body');
select is((select count(*) from public.get_my_streak()), 1::bigint, 'get_my_streak returns exactly one row');
select tests.clear_authentication();

set local role anon;
select throws_ok($$ select * from public.get_my_streak() $$, '42501', null, 'anon cannot read a streak');
select throws_ok($$ select * from private.get_my_streak(gen_random_uuid(), now()) $$, '42501', null,
  'anon cannot call the private body');
reset role;

-- A null user is refused even for the server.
select throws_ok($$ select * from private.get_my_streak(null, now()) $$, 'NOT_ALLOWED',
  'a null user is refused');

-- No published study yet at all: zeros, not an error.
delete from public.studies;
select results_eq($$ select * from pg_temp.streak_at_t('tess') $$, $$ values (0, 0, false) $$,
  'no studies at all → 0, 0, false');

-- Shape of the result.
select results_eq(
  $$ select pg_catalog.format_type(t, null) from unnest(
       (select proallargtypes from pg_proc where oid = 'public.get_my_streak()'::regprocedure)) as t $$,
  $$ values ('integer'::text), ('integer'), ('boolean') $$,
  'get_my_streak returns (current integer, longest integer, today_completed boolean)');
select results_eq(
  $$ select pg_catalog.format_type(t, null) from unnest(
       (select proallargtypes from pg_proc where oid = 'public.record_study_view(uuid, integer)'::regprocedure)) as t $$,
  $$ values ('uuid'::text), ('integer'), ('boolean'), ('integer') $$,
  'record_study_view returns (completed boolean, current_streak integer)');

select * from finish();
rollback;
