-- The streak page (6.1ai, SPEC R4, §6): my_streak_days lists the studies in the current streak,
-- newest first, and always as many rows as get_my_streak's `current`. Runs through the private
-- body as the server with the fixed instant T = 2026-11-18 13:30 UTC (as streak.test.sql); the
-- public wrapper, NOT_ALLOWED, a closed account and anon run as clients.
begin;
select plan(24);

select has_function('public', 'my_streak_days', array[]::text[], 'public.my_streak_days() exists');
select is(
  (select prosecdef from pg_proc where oid = 'public.my_streak_days()'::regprocedure), false,
  'the public wrapper is SECURITY INVOKER');
select is(
  (select prosecdef from pg_proc where oid = 'private.my_streak_days(uuid, timestamptz)'::regprocedure), true,
  'the private body is SECURITY DEFINER');

-- This file owns its studies: a published study for every date from 1 Oct to 25 Nov 2026.
delete from public.studies;
insert into public.studies (study_date, title, express_url, is_published, scripture_ref, cover_path)
  select d::date, 'Study ' || d::date, 'https://new.express.adobe.com/webpage/s' || to_char(d, 'MMDD'), true,
         'John ' || extract(day from d)::int, case when extract(day from d)::int = 17 then 'covers/17.jpg' end
    from generate_series('2026-10-01'::date, '2026-11-25'::date, interval '1 day') as d;

select tests.create_grow365_user('sam', 'Sam', 'UTC');
select tests.create_grow365_user('kiri', 'Kiri', 'Pacific/Kiritimati');
select tests.create_grow365_user('hana', 'Hana', 'Pacific/Honolulu');

-- Replace a user's views with completed views on the given November dates.
create function pg_temp.completed_on(p_user text, p_days integer[])
returns void language sql as $$
  delete from public.study_views where user_id = tests.get_supabase_uid(p_user);
  insert into public.study_views (user_id, study_id, read_on, first_viewed_at, last_viewed_at, total_seconds, completed, completed_at)
    select tests.get_supabase_uid(p_user), s.id, s.study_date, '2026-11-18 08:00Z', '2026-11-18 08:00Z', 30, true, '2026-11-18 08:00Z'
      from public.studies s
     where s.study_date in (select ('2026-11-01'::date + (day - 1)) from unnest(p_days) as day);
$$;

-- The days of the streak at T, newest first.
create function pg_temp.days_at_t(p_user text)
returns table (study_date date)
language sql as $$
  select d.study_date from private.my_streak_days(tests.get_supabase_uid(p_user), '2026-11-18 13:30Z') d;
$$;

-- As many rows as the streak, at T.
create function pg_temp.agrees(p_user text)
returns boolean language sql as $$
  select (select count(*) from private.my_streak_days(tests.get_supabase_uid(p_user), '2026-11-18 13:30Z'))
       = (select s.current from private.get_my_streak(tests.get_supabase_uid(p_user), '2026-11-18 13:30Z') s);
$$;

-- SPEC §10.3 rows, UTC user at T (today = 18 Nov) -------------------------------------------------
select pg_temp.completed_on('sam', array[]::integer[]);
select is((select count(*) from pg_temp.days_at_t('sam')), 0::bigint, '§10.3 none → no days');

select pg_temp.completed_on('sam', array[16, 17, 18]);
select results_eq($$ select * from pg_temp.days_at_t('sam') $$,
  $$ values ('2026-11-18'::date), ('2026-11-17'), ('2026-11-16') $$,
  '16, 17, 18 → today first, then back to the start of the run');
select ok(pg_temp.agrees('sam'), '… as many days as the streak');

select pg_temp.completed_on('sam', array[16, 17]);
select results_eq($$ select * from pg_temp.days_at_t('sam') $$,
  $$ values ('2026-11-17'::date), ('2026-11-16') $$,
  '16, 17, today not read yet → the run ends at yesterday');
select ok(pg_temp.agrees('sam'), '… as many days as the streak');

select pg_temp.completed_on('sam', array[14, 15, 17, 18]);
select results_eq($$ select * from pg_temp.days_at_t('sam') $$,
  $$ values ('2026-11-18'::date), ('2026-11-17') $$,
  '14, 15, 17, 18 → 16 missed: only 17 and 18');
select ok(pg_temp.agrees('sam'), '… as many days as the streak');

select pg_temp.completed_on('sam', array[18, 19]);
select results_eq($$ select * from pg_temp.days_at_t('sam') $$,
  $$ values ('2026-11-18'::date) $$,
  '18, 19 (tomorrow read early) → only today');

-- A day with no study is skipped and doesn't break the run (R4).
update public.studies set is_published = false where study_date = '2026-11-17';
select pg_temp.completed_on('sam', array[16, 18]);
select results_eq($$ select * from pg_temp.days_at_t('sam') $$,
  $$ values ('2026-11-18'::date), ('2026-11-16') $$,
  '16, 18; no study for 17 → both days, 17 left out');
select ok(pg_temp.agrees('sam'), '… as many days as the streak');
update public.studies set is_published = true where study_date = '2026-11-17';

-- Timezones: the caller's own today.
select pg_temp.completed_on('kiri', array[18, 19]);
select results_eq($$ select * from pg_temp.days_at_t('kiri') $$,
  $$ values ('2026-11-19'::date), ('2026-11-18') $$,
  'Pacific/Kiritimati (local 19 Nov), 18 and 19 → both');
select pg_temp.completed_on('hana', array[16, 17]);
select results_eq($$ select * from pg_temp.days_at_t('hana') $$,
  $$ values ('2026-11-17'::date), ('2026-11-16') $$,
  'Pacific/Honolulu (local 18 Nov, 03:30), 16 and 17 → today not read yet, both');

-- What each row carries, and which ones open (R1: yesterday, today; R2: saved) ------------------
select pg_temp.completed_on('sam', array[15, 16, 17, 18]);
select results_eq(
  $$ select d.study_date, d.title, d.scripture_ref, d.cover_path, d.can_open
       from private.my_streak_days(tests.get_supabase_uid('sam'), '2026-11-18 13:30Z') d $$,
  $$ values ('2026-11-18'::date, 'Study 2026-11-18'::text, 'John 18'::text, null::text, true),
            ('2026-11-17', 'Study 2026-11-17', 'John 17', 'covers/17.jpg', true),
            ('2026-11-16', 'Study 2026-11-16', 'John 16', null, false),
            ('2026-11-15', 'Study 2026-11-15', 'John 15', null, false) $$,
  'each day has its study; today and yesterday open, older days don''t');
insert into public.bookmarks (user_id, study_id)
  values (tests.get_supabase_uid('sam'), (select id from public.studies where study_date = '2026-11-15'));
select is(
  (select d.can_open from private.my_streak_days(tests.get_supabase_uid('sam'), '2026-11-18 13:30Z') d
    where d.study_date = '2026-11-15'),
  true, 'an older day the person saved opens (R2)');
select is(
  (select d.study_id from private.my_streak_days(tests.get_supabase_uid('sam'), '2026-11-18 13:30Z') d
    where d.study_date = '2026-11-16'),
  (select id from public.studies where study_date = '2026-11-16'), 'the row''s study is that day''s study');

-- Through the public RPC, NOT_ALLOWED, a closed account and anon ---------------------------------
select tests.create_grow365_user('uma', 'Uma', 'UTC');
select tests.authenticate_as('uma');
select is((select count(*) from public.my_streak_days()), 0::bigint,
  'public.my_streak_days() reads the caller''s own streak (none yet)');
select throws_ok(
  $$ select * from private.my_streak_days(tests.get_supabase_uid('sam'), now()) $$,
  'NOT_ALLOWED', 'a user cannot read someone else''s streak days through the private body');
select tests.clear_authentication();

select tests.create_grow365_user('cleo', 'Cleo', 'UTC');
select tests.authenticate_as('cleo');
select private.close_account(tests.get_supabase_uid('cleo'), '2026-11-18 10:00Z');
select throws_ok($$ select * from public.my_streak_days() $$,
  'P0001', 'ACCOUNT_CLOSED', 'a closed account is refused');
select tests.clear_authentication();

set local role anon;
select throws_ok($$ select * from public.my_streak_days() $$, '42501', null, 'anon cannot read streak days');
select throws_ok($$ select * from private.my_streak_days(gen_random_uuid(), now()) $$, '42501', null,
  'anon cannot call the private body');
reset role;

select throws_ok($$ select * from private.my_streak_days(null, now()) $$, 'NOT_ALLOWED',
  'a null user is refused');

select * from finish();
rollback;
