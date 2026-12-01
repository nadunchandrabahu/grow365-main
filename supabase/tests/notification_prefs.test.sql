-- Notification settings (SPEC R9, §4 notification_prefs, §5 RLS; task 5.3).
-- The app upserts its own row straight into the table: own row only for select, insert and
-- update; no deletes (account deletion cascades, see account_deletion.test.sql); updated_at is
-- the server's. Nia and Omar are signed-in users; anon is signed out.
begin;
select plan(33);

-- Schema ----------------------------------------------------------------------------------
select has_table('public', 'notification_prefs', 'public.notification_prefs exists');
select col_is_pk('public', 'notification_prefs', 'user_id', 'one settings row per user');
select ok((select relrowsecurity from pg_class where oid = 'public.notification_prefs'::regclass),
  'RLS is on for notification_prefs');
select fk_ok('public', 'notification_prefs', 'user_id', 'auth', 'users', 'id',
  'settings belong to an auth user');
select is(
  (select string_agg(p.cmd || ' ' || array_to_string(p.roles, ','), '; ' order by p.cmd)
     from pg_policies p where p.schemaname = 'public' and p.tablename = 'notification_prefs'),
  'INSERT authenticated; SELECT authenticated; UPDATE authenticated',
  'one policy each for select, insert and update, for signed-in users only (no delete)');
-- Each policy must stand on its own: Postgres limits UPDATE to rows the SELECT policy shows, so a
-- too-wide UPDATE policy would hide behind a correct SELECT policy in the behaviour tests below.
select is(
  (select count(*)::int from pg_policies p
    where p.schemaname = 'public' and p.tablename = 'notification_prefs'
      and coalesce(p.qual, p.with_check) like '%user_id = ( SELECT auth.uid()%'
      and (p.with_check is null or p.with_check like '%user_id = ( SELECT auth.uid()%')),
  3, 'every policy is limited to the caller''s own row in each of its clauses');

-- This file owns the table: clear rows other runs left (the e2e Notifications flow saves one).
-- Rolled back at the end.
delete from public.notification_prefs;

select tests.create_grow365_user('nia', 'Nia', 'UTC');
select tests.create_grow365_user('omar', 'Omar', 'Australia/Sydney');

-- Defaults (R9: reminder off at 07:00 until the user turns it on; group toggles on) --------
insert into public.notification_prefs (user_id) values (tests.get_supabase_uid('omar'));
select results_eq(
  $$ select daily_reminder_enabled, daily_reminder_time, group_messages, group_questions
       from public.notification_prefs where user_id = tests.get_supabase_uid('omar') $$,
  $$ values (false, '07:00'::time, true, true) $$,
  'a new row has the R9 defaults: reminder off at 07:00, group messages and questions on');
select throws_ok(
  $$ insert into public.notification_prefs (user_id, daily_reminder_time)
       values (tests.get_supabase_uid('nia'), '07:00:30') $$,
  '23514', null, 'the reminder time is whole minutes');

-- Nia's own row ----------------------------------------------------------------------------
select tests.authenticate_as('nia');
select is((select count(*)::int from public.notification_prefs), 0,
  'nia sees no settings before she saves any (omar''s row is hidden)');
select lives_ok(
  $$ insert into public.notification_prefs (user_id, daily_reminder_enabled, daily_reminder_time)
       values ((select auth.uid()), true, '06:30') $$,
  'nia creates her own row');
select results_eq(
  $$ select user_id, daily_reminder_enabled, daily_reminder_time from public.notification_prefs $$,
  $$ values (tests.get_supabase_uid('nia'), true, '06:30'::time) $$,
  'nia reads exactly her own row');
select lives_ok(
  $$ insert into public.notification_prefs (user_id, daily_reminder_time, group_questions)
       values ((select auth.uid()), '21:15', false)
       on conflict (user_id) do update
         set daily_reminder_time = excluded.daily_reminder_time,
             group_questions = excluded.group_questions $$,
  'nia upserts her row (what the app sends)');
select results_eq(
  $$ select daily_reminder_enabled, daily_reminder_time, group_messages, group_questions
       from public.notification_prefs $$,
  $$ values (true, '21:15'::time, true, false) $$,
  'the upsert changed only the columns it sent');
-- The statement PostgREST sends for supabase-js upsert(…, { onConflict: 'user_id' }): it also sets
-- user_id from the payload (seen on the emulator, 2026-12-01).
select lives_ok(
  $$ insert into public.notification_prefs (group_messages, user_id)
       values (true, (select auth.uid()))
       on conflict (user_id) do update
         set group_messages = excluded.group_messages, user_id = excluded.user_id $$,
  'the app''s real upsert (PostgREST also sets user_id) works on her own row');
select throws_ok(
  $$ insert into public.notification_prefs (group_messages, user_id)
       values (true, tests.get_supabase_uid('omar'))
       on conflict (user_id) do update
         set group_messages = excluded.group_messages, user_id = excluded.user_id $$,
  '42501', null, 'the same upsert aimed at omar''s row is refused');
select lives_ok(
  $$ update public.notification_prefs set group_messages = false where user_id = (select auth.uid()) $$,
  'nia turns group messages off');
select is((select group_messages from public.notification_prefs), false, 'her change is saved');

-- Not hers --------------------------------------------------------------------------------
select throws_ok(
  $$ insert into public.notification_prefs (user_id) values (tests.get_supabase_uid('omar')) $$,
  '42501', null, 'nia can''t create a row for omar');
update public.notification_prefs set daily_reminder_enabled = true where user_id = tests.get_supabase_uid('omar');
select throws_ok(
  $$ update public.notification_prefs set updated_at = '2000-01-01Z' where user_id = (select auth.uid()) $$,
  '42501', null, 'updated_at is the server''s, not the app''s');
select throws_ok(
  $$ update public.notification_prefs set user_id = tests.get_supabase_uid('omar') where user_id = (select auth.uid()) $$,
  '42501', null, 'nia can''t move her row to someone else');
select throws_ok(
  $$ delete from public.notification_prefs where user_id = (select auth.uid()) $$,
  '42501', null, 'nobody deletes settings from the app');
select throws_ok(
  $$ insert into public.notification_prefs (user_id, updated_at) values ((select auth.uid()), '2000-01-01Z')
       on conflict (user_id) do nothing $$,
  '42501', null, 'updated_at can''t be sent on insert either');

-- Omar's view -----------------------------------------------------------------------------
select tests.authenticate_as('omar');
select results_eq(
  $$ select user_id, daily_reminder_enabled from public.notification_prefs $$,
  $$ values (tests.get_supabase_uid('omar'), false) $$,
  'omar sees only his row, and nia''s update attempt didn''t change it');
update public.notification_prefs set group_questions = false where user_id = tests.get_supabase_uid('nia');
select is((select count(*)::int from public.notification_prefs where user_id = tests.get_supabase_uid('nia')), 0,
  'nia''s row is hidden from omar');

-- Signed out ------------------------------------------------------------------------------
select tests.clear_authentication();
set local role anon;
select throws_ok($$ select count(*) from public.notification_prefs $$, '42501', null,
  'anon can''t read settings');
select throws_ok($$ insert into public.notification_prefs (user_id) values (gen_random_uuid()) $$, '42501', null,
  'anon can''t create settings');
select throws_ok($$ update public.notification_prefs set group_messages = false $$, '42501', null,
  'anon can''t change settings');
reset role;

-- The server's view after all of that -----------------------------------------------------
select results_eq(
  $$ select user_id, daily_reminder_enabled, daily_reminder_time, group_messages, group_questions
       from public.notification_prefs order by daily_reminder_time $$,
  $$ values (tests.get_supabase_uid('omar'), false, '07:00'::time, true, true),
            (tests.get_supabase_uid('nia'), true, '21:15'::time, false, false) $$,
  'only each owner''s own changes landed');

-- updated_at follows every change ---------------------------------------------------------
update public.notification_prefs set updated_at = '2000-01-01Z' where user_id = tests.get_supabase_uid('omar');
select isnt((select updated_at from public.notification_prefs where user_id = tests.get_supabase_uid('omar')),
  '2000-01-01Z'::timestamptz, 'the trigger stamps updated_at on every update, even the server''s');
select is((select updated_at from public.notification_prefs where user_id = tests.get_supabase_uid('omar')),
  now(), 'and stamps it with the current transaction time');

-- Grants: the app writes only the settings columns ----------------------------------------
select ok(has_column_privilege('authenticated', 'public.notification_prefs', 'group_questions', 'UPDATE'),
  'signed-in users may update the settings columns');
select ok(not has_column_privilege('authenticated', 'public.notification_prefs', 'updated_at', 'INSERT'),
  'signed-in users may not set updated_at');
select ok(not has_table_privilege('anon', 'public.notification_prefs', 'SELECT'), 'anon has no access');

select * from finish();
rollback;
