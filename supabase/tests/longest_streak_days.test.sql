-- The longest-streak page (6.1aj, SPEC R4, §6): my_longest_streak_days lists the studies in the
-- longest streak ever, newest first, always as many rows as get_my_streak's `longest`; on a tie
-- the later run. Runs through the private body as the server with the fixed instant
-- T = 2026-11-18 13:30 UTC (as streak.test.sql); the public wrapper, NOT_ALLOWED, a closed account
-- and anon run as clients.
begin;
select plan(21);

select has_function('public', 'my_longest_streak_days', array[]::text[],
  'public.my_longest_streak_days() exists');
select is(
  (select prosecdef from pg_proc where oid = 'public.my_longest_streak_days()'::regprocedure), false,
  'the public wrapper is SECURITY INVOKER');
select is(
  (select prosecdef from pg_proc
    where oid = 'private.my_longest_streak_days(uuid, timestamptz)'::regprocedure), true,
  'the private body is SECURITY DEFINER');

-- This file owns its studies: a published study for every date from 1 Oct to 25 Nov 2026.
delete from public.studies;
insert into public.studies (study_date, title, express_url, is_published, scripture_ref, cover_path)
  select d::date, 'Study ' || d::date, 'https://new.express.adobe.com/webpage/s' || to_char(d, 'MMDD'), true,
         'John ' || extract(day from d)::int, case when extract(day from d)::int = 17 then 'covers/17.jpg' end
    from generate_series('2026-10-01'::date, '2026-11-25'::date, interval '1 day') as d;

select tests.create_grow365_user('sam', 'Sam', 'UTC');
select tests.create_grow365_user('kiri', 'Kiri', 'Pacific/Kiritimati');

-- Replace a user's views with completed views on the given November dates.
create function pg_temp.completed_on(p_user text, p_days integer[])
returns void language sql as $$
  delete from public.study_views where user_id = tests.get_supabase_uid(p_user);
  insert into public.study_views (user_id, study_id, read_on, first_viewed_at, last_viewed_at, total_seconds, completed, completed_at)
    select tests.get_supabase_uid(p_user), s.id, s.study_date, '2026-11-18 08:00Z', '2026-11-18 08:00Z', 30, true, '2026-11-18 08:00Z'
      from public.studies s
     where s.study_date in (select ('2026-11-01'::date + (day - 1)) from unnest(p_days) as day);
$$;

-- The days of the longest streak at T, newest first.
create function pg_temp.days_at_t(p_user text)
returns table (study_date date)
language sql as $$
  select d.study_date from private.my_longest_streak_days(tests.get_supabase_uid(p_user), '2026-11-18 13:30Z') d;
$$;

-- As many rows as the longest streak, at T.
create function pg_temp.agrees(p_user text)
returns boolean language sql as $$
  select (select count(*) from private.my_longest_streak_days(tests.get_supabase_uid(p_user), '2026-11-18 13:30Z'))
       = (select s.longest from private.get_my_streak(tests.get_supabase_uid(p_user), '2026-11-18 13:30Z') s);
$$;

-- UTC user at T (today = 18 Nov) -------------------------------------------------------------------
select pg_temp.completed_on('sam', array[]::integer[]);
select is((select count(*) from pg_temp.days_at_t('sam')), 0::bigint, 'nothing read → no days');

select pg_temp.completed_on('sam', array[3, 4, 5, 6, 10, 11, 17, 18]);
select results_eq($$ select * from pg_temp.days_at_t('sam') $$,
  $$ values ('2026-11-06'::date), ('2026-11-05'), ('2026-11-04'), ('2026-11-03') $$,
  'an earlier run of 4 beats the current 2: its days, newest first');
select ok(pg_temp.agrees('sam'), '… as many days as the longest streak');

select pg_temp.completed_on('sam', array[3, 4, 10, 11, 12, 16, 17]);
select results_eq($$ select * from pg_temp.days_at_t('sam') $$,
  $$ values ('2026-11-12'::date), ('2026-11-11'), ('2026-11-10') $$,
  'a run in the middle is the longest (today not read yet)');
select ok(pg_temp.agrees('sam'), '… as many days as the longest streak');

select pg_temp.completed_on('sam', array[3, 4, 5, 16, 17, 18]);
select results_eq($$ select * from pg_temp.days_at_t('sam') $$,
  $$ values ('2026-11-18'::date), ('2026-11-17'), ('2026-11-16') $$,
  'two runs of 3 → the later one, here the current streak with today');
select ok(pg_temp.agrees('sam'), '… as many days as the longest streak');

select pg_temp.completed_on('sam', array[1, 2, 3, 4, 5, 6, 7, 8, 9]);
select results_eq($$ select * from pg_temp.days_at_t('sam') $$,
  $$ values ('2026-11-09'::date), ('2026-11-08'), ('2026-11-07'), ('2026-11-06'), ('2026-11-05'),
            ('2026-11-04'), ('2026-11-03'), ('2026-11-02'), ('2026-11-01') $$,
  'a broken streak is still the longest after it ends');

-- A day with no study is skipped and doesn't break the run (R4).
update public.studies set is_published = false where study_date = '2026-11-05';
select pg_temp.completed_on('sam', array[3, 4, 6, 7, 17]);
select results_eq($$ select * from pg_temp.days_at_t('sam') $$,
  $$ values ('2026-11-07'::date), ('2026-11-06'), ('2026-11-04'), ('2026-11-03') $$,
  '3, 4, 6, 7; no study for 5 → one run of 4, 5 left out');
select ok(pg_temp.agrees('sam'), '… as many days as the longest streak');
update public.studies set is_published = true where study_date = '2026-11-05';

-- Timezones: the caller's own today (Kiritimati is already on 19 Nov at T).
select pg_temp.completed_on('kiri', array[1, 2, 17, 18, 19]);
select results_eq($$ select * from pg_temp.days_at_t('kiri') $$,
  $$ values ('2026-11-19'::date), ('2026-11-18'), ('2026-11-17') $$,
  'Pacific/Kiritimati (local 19 Nov): 17, 18, 19 is the longest');

-- What each row carries, and which ones open (R1: yesterday, today; R2: saved) ------------------
select pg_temp.completed_on('sam', array[2, 3, 4, 5, 6, 17]);
select results_eq(
  $$ select d.study_date, d.title, d.scripture_ref, d.can_open
       from private.my_longest_streak_days(tests.get_supabase_uid('sam'), '2026-11-18 13:30Z') d
      order by d.study_date desc limit 2 $$,
  $$ values ('2026-11-06'::date, 'Study 2026-11-06'::text, 'John 6'::text, false),
            ('2026-11-05', 'Study 2026-11-05', 'John 5', false) $$,
  'each day has its study; old days don''t open');
insert into public.bookmarks (user_id, study_id)
  values (tests.get_supabase_uid('sam'), (select id from public.studies where study_date = '2026-11-04'));
select is(
  (select d.can_open from private.my_longest_streak_days(tests.get_supabase_uid('sam'), '2026-11-18 13:30Z') d
    where d.study_date = '2026-11-04'),
  true, 'an older day the person saved opens (R2)');

-- Through the public RPC, NOT_ALLOWED, a closed account and anon ---------------------------------
select tests.create_grow365_user('uma', 'Uma', 'UTC');
select tests.authenticate_as('uma');
select is((select count(*) from public.my_longest_streak_days()), 0::bigint,
  'public.my_longest_streak_days() reads the caller''s own streak (none yet)');
select throws_ok(
  $$ select * from private.my_longest_streak_days(tests.get_supabase_uid('sam'), now()) $$,
  'NOT_ALLOWED', 'a user cannot read someone else''s longest streak through the private body');
select tests.clear_authentication();

select tests.create_grow365_user('cleo', 'Cleo', 'UTC');
select tests.authenticate_as('cleo');
select private.close_account(tests.get_supabase_uid('cleo'), '2026-11-18 10:00Z');
select throws_ok($$ select * from public.my_longest_streak_days() $$,
  'P0001', 'ACCOUNT_CLOSED', 'a closed account is refused');
select tests.clear_authentication();

set local role anon;
select throws_ok($$ select * from public.my_longest_streak_days() $$, '42501', null,
  'anon cannot read the longest streak');
reset role;

select throws_ok($$ select * from private.my_longest_streak_days(null, now()) $$, 'NOT_ALLOWED',
  'a null user is refused');

select * from finish();
rollback;
