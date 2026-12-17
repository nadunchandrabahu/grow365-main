-- How often a name can change (6.1ao; the human, 2026-12-17: "any user can only change the name on
-- their profile once every 40 days, but twice if it's their first month (28 days) on the app").
--   - In an account's first 28 days: two changes, whenever.
--   - After that: one change, 40 days or more after the last one.
--   - The name chosen at sign-up (or at accept_terms after a social sign-in) isn't a change; nor
--     is saving the same name, or a change made by the server (no signed-in caller).
--   - name_change_status tells the app what's left and when the next change opens.
-- Rolled back at the end.
begin;
select plan(31);

select tests.create_grow365_user('ann', 'Ann', 'UTC');
select tests.create_grow365_user('ben', 'Ben', 'UTC');

create function pg_temp.status(p_name text, p_now timestamptz)
returns table (allowed boolean, changes_left int, next_change_at timestamptz)
language sql stable as $$
  select s.allowed, s.changes_left, s.next_change_at
    from private.name_change_status(tests.get_supabase_uid(p_name), p_now) s;
$$;
-- Sets an account's age and its last change, as if time had passed.
create function pg_temp.age(p_name text, p_created interval, p_last interval, p_early int)
returns void language sql as $$
  update public.profiles
     set created_at = now() - p_created,
         name_changed_at = now() - p_last,
         name_changes_early = p_early
   where id = tests.get_supabase_uid(p_name);
$$;

-- The first 28 days -------------------------------------------------------------------------------
select tests.authenticate_as('ann');
select results_eq($$ select allowed, changes_left, next_change_at from public.name_change_status() $$,
  $$ values (true, 2, null::timestamptz) $$,
  'a new account has two changes to make');
select lives_ok($$ update public.profiles set display_name = 'Annie' where id = (select auth.uid()) $$,
  'first change in the first 28 days → allowed');
select results_eq($$ select allowed, changes_left from public.name_change_status() $$,
  $$ values (true, 1) $$, '…one left');
select lives_ok($$ update public.profiles set display_name = '  Annie  ' where id = (select auth.uid()) $$,
  'saving the same name (only spaces differ) → allowed');
select results_eq($$ select changes_left from public.name_change_status() $$,
  $$ values (1) $$, '…and it isn''t counted');
select lives_ok($$ update public.profiles set theme = 'dark' where id = (select auth.uid()) $$,
  'changing something else on the profile isn''t limited');
select lives_ok($$ update public.profiles set display_name = 'Ann Lee' where id = (select auth.uid()) $$,
  'second change in the first 28 days → allowed');
select throws_ok($$ update public.profiles set display_name = 'Ann L.' where id = (select auth.uid()) $$,
  'P0001', 'NAME_CHANGE_LIMIT', 'third change in the first 28 days → refused');
select results_eq($$ select allowed, changes_left from public.name_change_status() $$,
  $$ values (false, 0) $$, '…none left');
select ok(
  (select next_change_at from public.name_change_status())
    = (select name_changed_at + interval '40 days' from public.profiles where id = (select auth.uid())),
  '…the next opens 40 days after the last change');
select tests.clear_authentication();
reset role;
select is((select display_name from public.profiles where id = tests.get_supabase_uid('ann')), 'Ann Lee',
  'the refused change left the name as it was');

-- Clients can't write the counters.
select tests.authenticate_as('ann');
select throws_ok($$ update public.profiles set name_changed_at = null where id = (select auth.uid()) $$,
  '42501', null, 'a client can''t reset when they last changed it');
select throws_ok($$ update public.profiles set name_changes_early = 0 where id = (select auth.uid()) $$,
  '42501', null, '…or the count');
select tests.clear_authentication();
reset role;

-- After the first 28 days -------------------------------------------------------------------------
-- Ann, 60 days in, last changed 39 days ago.
select pg_temp.age('ann', interval '60 days', interval '39 days', 2);
select tests.authenticate_as('ann');
select throws_ok($$ update public.profiles set display_name = 'A. Lee' where id = (select auth.uid()) $$,
  'P0001', 'NAME_CHANGE_LIMIT', '39 days after the last change → refused');
select results_eq($$ select allowed, changes_left from public.name_change_status() $$,
  $$ values (false, 0) $$, '…and the app is told so');
select tests.clear_authentication();
reset role;

select pg_temp.age('ann', interval '60 days', interval '40 days', 2);
select tests.authenticate_as('ann');
select results_eq($$ select allowed, changes_left, next_change_at from public.name_change_status() $$,
  $$ values (true, 1, null::timestamptz) $$, '40 days after the last change, one change is open');
select lives_ok($$ update public.profiles set display_name = 'A. Lee' where id = (select auth.uid()) $$,
  '…and it is allowed');
select throws_ok($$ update public.profiles set display_name = 'Ann' where id = (select auth.uid()) $$,
  'P0001', 'NAME_CHANGE_LIMIT', '…but not a second straight after');
select tests.clear_authentication();
reset role;

-- An account past its first month that never changed its name.
select pg_temp.age('ben', interval '30 days', interval '30 days', 0);
update public.profiles set name_changed_at = null where id = tests.get_supabase_uid('ben');
select tests.authenticate_as('ben');
select results_eq($$ select allowed, changes_left from public.name_change_status() $$,
  $$ values (true, 1) $$, 'past the first 28 days with no change yet: one change');
select lives_ok($$ update public.profiles set display_name = 'Benjamin' where id = (select auth.uid()) $$,
  '…allowed');
select throws_ok($$ update public.profiles set display_name = 'Benji' where id = (select auth.uid()) $$,
  'P0001', 'NAME_CHANGE_LIMIT', '…then not again for 40 days');
select tests.clear_authentication();
reset role;

-- The rule on a pinned clock (private.name_change_status takes p_now) ---------------------------
update public.profiles
   set created_at = '2027-01-01T00:00Z', name_changed_at = '2027-01-27T00:00Z', name_changes_early = 1
 where id = tests.get_supabase_uid('ben');
select results_eq($$ select allowed, changes_left from pg_temp.status('ben', '2027-01-28T23:59Z') $$,
  $$ values (true, 1) $$, 'day 28, one early change made: the second is still open');
select is((select s.first_month from private.name_change_status(tests.get_supabase_uid('ben'), '2027-01-28T23:59Z') s), true,
  '…in the first month');
select is((select s.first_month from private.name_change_status(tests.get_supabase_uid('ben'), '2027-01-29T00:00Z') s), false,
  'from day 29 it isn''t');
select results_eq($$ select allowed, changes_left, next_change_at from pg_temp.status('ben', '2027-01-29T00:00Z') $$,
  $$ values (false, 0, '2027-03-08T00:00Z'::timestamptz) $$,
  'day 29: the first month is over, so 40 days from the last change (8 March)');
select results_eq($$ select allowed, changes_left from pg_temp.status('ben', '2027-03-08T00:00Z') $$,
  $$ values (true, 1) $$, '…which opens on 8 March');

-- Not counted -------------------------------------------------------------------------------------
select lives_ok($$ update public.profiles set display_name = 'Ben (server)' where id = tests.get_supabase_uid('ben') $$,
  'the server can change a name at any time');
select is((select name_changes_early from public.profiles where id = tests.get_supabase_uid('ben')), 1::smallint,
  '…and it isn''t counted');

-- A social sign-in names the account at accept_terms: not a change.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values ('00000000-0000-4000-8000-0000000c0de3', 'cal@example.com', now(),
        '{"full_name": "Cal"}', '{"provider": "google"}', now(), now());
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000c0de3","role":"authenticated"}', true);
select lives_ok($$ select public.accept_terms('Calvin', 'UTC') $$,
  'a social sign-in chooses its name when accepting the Terms');
select results_eq($$ select changes_left from public.name_change_status() $$,
  $$ values (2) $$, '…which isn''t a change: two are still open');
reset role;

set local role anon;
select throws_ok($$ select * from public.name_change_status() $$,
  '42501', null, 'anon can''t ask');
reset role;

select * from finish();
rollback;
