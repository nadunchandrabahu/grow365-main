-- profiles (SPEC §4, R1, R8) and its row in the RLS matrix (SPEC §5):
-- select own; insert by trigger only; update own (name, avatar, theme, timezone); delete never
-- from the app (account deletion, task 1.5).
begin;
select plan(55);

-- Shape --------------------------------------------------------------------------------------
select has_table('public', 'profiles', 'profiles exists');
select columns_are('public', 'profiles', array[
  'id', 'display_name', 'avatar_path', 'timezone', 'timezone_changed_at', 'theme',
  'is_moderator', 'terms_accepted_at', 'created_at', 'updated_at',
  -- 6.1aa: a closed account and when it will be deleted.
  'closed_at', 'delete_after', 'deletion_reminded_at',
  -- 6.1ao: when the name last changed, and the changes made in the first 28 days.
  'name_changed_at', 'name_changes_early'
], 'profiles has the SPEC §4 columns');
select tests.rls_enabled('public', 'profiles');
select policies_are('public', 'profiles', array[
  'profiles: users read their own row',
  'profiles: users update their own row'
], 'profiles has only the read-own and update-own policies');
select has_function('public', 'set_my_timezone', array['text'], 'set_my_timezone(text) exists');
select isnt_definer('public', 'set_my_timezone', array['text'], 'set_my_timezone runs as the caller');

-- Sign-up trigger ----------------------------------------------------------------------------
select tests.create_grow365_user('alice', '  Alice   Smith  ', 'Australia/Sydney');
select tests.create_grow365_user('bob', 'Bob', 'America/Chicago');

select results_eq(
  $$ select display_name, timezone, theme, is_moderator, avatar_path, timezone_changed_at
       from public.profiles where id = tests.get_supabase_uid('alice') $$,
  $$ values ('Alice Smith'::text, 'Australia/Sydney'::text, 'system'::text, false, null::text,
             null::timestamptz) $$,
  'sign-up creates the profile: trimmed name, timezone from metadata, defaults'
);
select is((select terms_accepted_at from public.profiles where id = tests.get_supabase_uid('alice')),
  now(), 'terms_accepted_at is stamped with the server clock at sign-up');
select is((select created_at from public.profiles where id = tests.get_supabase_uid('alice')),
  now(), 'created_at is set at sign-up');

select lives_ok(
  $$ select tests.create_supabase_user('carol', 'carol@pgtap.local', null,
       '{"display_name": "Carol", "terms_accepted": true, "timezone": "Mars/Olympus_Mons"}') $$,
  'sign-up with an invalid timezone still succeeds');
select is((select timezone from public.profiles where id = tests.get_supabase_uid('carol')), 'UTC',
  'an invalid sign-up timezone falls back to UTC (R1)');

select lives_ok(
  $$ select tests.create_supabase_user('dave', 'dave@pgtap.local', null,
       '{"display_name": "Dave", "terms_accepted": true}') $$,
  'sign-up without a timezone succeeds');
select is((select timezone from public.profiles where id = tests.get_supabase_uid('dave')), 'UTC',
  'a missing sign-up timezone defaults to UTC');

select throws_ok(
  $$ select tests.create_supabase_user('no_terms', 'no_terms@pgtap.local', null,
       '{"display_name": "No Terms"}') $$,
  'P0001', 'TERMS_NOT_ACCEPTED', 'sign-up without Terms acceptance is refused');
select throws_ok(
  $$ select tests.create_supabase_user('terms_false', 'terms_false@pgtap.local', null,
       '{"display_name": "Nope", "terms_accepted": false}') $$,
  'P0001', 'TERMS_NOT_ACCEPTED', 'sign-up with terms_accepted false is refused');
select throws_ok(
  $$ select tests.create_supabase_user('terms_string', 'terms_string@pgtap.local', null,
       '{"display_name": "Nope", "terms_accepted": "yes"}') $$,
  'P0001', 'TERMS_NOT_ACCEPTED', 'terms_accepted must be the JSON boolean true');
select throws_ok(
  $$ select tests.create_supabase_user('no_name', 'no_name@pgtap.local', null,
       '{"terms_accepted": true}') $$,
  'P0001', 'INVALID_DISPLAY_NAME', 'sign-up without a display name is refused');
select throws_ok(
  $$ select tests.create_supabase_user('blank_name', 'blank_name@pgtap.local', null,
       '{"display_name": "    ", "terms_accepted": true}') $$,
  'P0001', 'INVALID_DISPLAY_NAME', 'sign-up with a blank display name is refused');
select throws_ok(
  format($$ select tests.create_supabase_user('long_name', 'long_name@pgtap.local', null,
       '{"display_name": "%s", "terms_accepted": true}') $$, repeat('x', 41)),
  'P0001', 'INVALID_DISPLAY_NAME', 'sign-up with a 41-character display name is refused');
select is(
  (select count(*)::int from auth.users where email like '%name@pgtap.local' or email like 'terms%'
     or email like 'no_terms%'),
  0, 'refused sign-ups leave no auth user behind');

-- RLS: reading --------------------------------------------------------------------------------
select tests.authenticate_as('alice');
select is((select count(*)::int from public.profiles), 1, 'alice sees exactly one profile');
select results_eq('select id from public.profiles', array[tests.get_supabase_uid('alice')],
  'and it is her own');
select is((select count(*)::int from public.profiles where id = tests.get_supabase_uid('bob')), 0,
  'alice cannot read bob''s profile');

-- RLS: writing her own row -------------------------------------------------------------------
select lives_ok($$ update public.profiles set display_name = ' Alice  S ', theme = 'cream'
                   where id = (select auth.uid()) $$,
  'alice can change her own name and theme');
select results_eq($$ select display_name, theme from public.profiles $$,
  $$ values ('Alice S'::text, 'cream'::text) $$,
  'her name is normalised and the theme stored');
select throws_ok($$ update public.profiles set display_name = '' where id = (select auth.uid()) $$,
  'P0001', 'INVALID_DISPLAY_NAME', 'an empty display name is refused on update');
select throws_ok(
  $$ update public.profiles set display_name = E'Bad\u0007Name' where id = (select auth.uid()) $$,
  'P0001', 'INVALID_DISPLAY_NAME', 'control characters are refused');
select throws_ok($$ update public.profiles set theme = 'neon' where id = (select auth.uid()) $$,
  '23514', null, 'an unknown theme is refused');
-- Olive and Retro (2026-12-04).
select lives_ok($$ update public.profiles set theme = 'olive' where id = (select auth.uid()) $$,
  'alice can choose the Olive theme');
select lives_ok($$ update public.profiles set theme = 'retro' where id = (select auth.uid()) $$,
  'alice can choose the Retro theme');
-- Sage, Starlight and Vineyard (6.1am).
select lives_ok($$ update public.profiles set theme = 'sage' where id = (select auth.uid()) $$,
  'alice can choose the Sage theme');
select lives_ok($$ update public.profiles set theme = 'starlight' where id = (select auth.uid()) $$,
  'alice can choose the Starlight theme');
select lives_ok($$ update public.profiles set theme = 'vineyard' where id = (select auth.uid()) $$,
  'alice can choose the Vineyard theme');
select lives_ok(
  format($$ update public.profiles set avatar_path = '%s/avatar.jpg' where id = (select auth.uid()) $$,
    tests.get_supabase_uid('alice')),
  'alice can point her avatar at her own folder');
select throws_ok(
  format($$ update public.profiles set avatar_path = '%s/avatar.jpg' where id = (select auth.uid()) $$,
    tests.get_supabase_uid('bob')),
  '23514', null, 'alice cannot point her avatar at bob''s folder');

-- Columns the app may never write -------------------------------------------------------------
select throws_ok($$ update public.profiles set is_moderator = true where id = (select auth.uid()) $$,
  '42501', null, 'alice cannot make herself a moderator');
select throws_ok(
  $$ update public.profiles set terms_accepted_at = now() - interval '1 year' where id = (select auth.uid()) $$,
  '42501', null, 'alice cannot change when she accepted the Terms');
select throws_ok(
  $$ update public.profiles set timezone_changed_at = null where id = (select auth.uid()) $$,
  '42501', null, 'alice cannot reset her timezone change time');
select throws_ok($$ insert into public.profiles (id, display_name, terms_accepted_at)
                    values (gen_random_uuid(), 'Fake', now()) $$,
  '42501', null, 'alice cannot insert profiles');
select throws_ok($$ delete from public.profiles $$, '42501', null, 'alice cannot delete profiles');

-- RLS: another user's row ---------------------------------------------------------------------
update public.profiles set display_name = 'Hacked' where id = tests.get_supabase_uid('bob');
select tests.authenticate_as_service_role();
select is((select display_name from public.profiles where id = tests.get_supabase_uid('bob')), 'Bob',
  'alice''s update of bob''s row changes nothing');

-- Anon ----------------------------------------------------------------------------------------
select tests.clear_authentication();
select throws_ok($$ select count(*) from public.profiles $$, '42501', null, 'anon cannot read profiles');
select throws_ok($$ select public.set_my_timezone('UTC') $$, '42501', null,
  'anon cannot call set_my_timezone');

-- Timezone (R1): valid names, at most one change per 24 hours ----------------------------------
select tests.authenticate_as('bob');
select throws_ok($$ select public.set_my_timezone('Not/A_Zone') $$, 'P0001', 'INVALID_TIMEZONE',
  'an invalid timezone is refused');
select lives_ok($$ select public.set_my_timezone('America/Chicago') $$,
  'setting the same timezone again is accepted');
select is((select timezone_changed_at from public.profiles), null,
  'and does not use up the 24-hour allowance');
select lives_ok($$ select public.set_my_timezone('Pacific/Honolulu') $$,
  'the first change is accepted');
select results_eq($$ select timezone, timezone_changed_at from public.profiles $$,
  $$ values ('Pacific/Honolulu'::text, now()) $$, 'the timezone and change time are stored');
select throws_ok($$ select public.set_my_timezone('Europe/London') $$, 'P0001', 'TIMEZONE_CHANGE_LIMIT',
  'a second change within 24 hours is refused');
select throws_ok($$ update public.profiles set timezone = 'Europe/London' where id = (select auth.uid()) $$,
  'P0001', 'TIMEZONE_CHANGE_LIMIT', 'the limit also applies to a direct update');

reset role;
update public.profiles set timezone_changed_at = now() - interval '23 hours 59 minutes'
 where id = tests.get_supabase_uid('bob');
select tests.authenticate_as('bob');
select throws_ok($$ select public.set_my_timezone('Europe/London') $$, 'P0001', 'TIMEZONE_CHANGE_LIMIT',
  'still refused 23 h 59 min after the last change');

reset role;
update public.profiles set timezone_changed_at = now() - interval '24 hours'
 where id = tests.get_supabase_uid('bob');
select tests.authenticate_as('bob');
select lives_ok($$ select public.set_my_timezone('Europe/London') $$,
  'accepted again 24 hours after the last change');
select is((select timezone from public.profiles), 'Europe/London', 'the new timezone is stored');

-- Service role and account deletion -----------------------------------------------------------
select tests.authenticate_as_service_role();
select lives_ok($$ update public.profiles set is_moderator = true where id = tests.get_supabase_uid('bob') $$,
  'the service role can make a user a moderator');
reset role;
-- Scalar subquery: look the id up once, not once per auth.users row (the function is volatile).
delete from auth.users where id = (select tests.get_supabase_uid('dave'));
select is((select count(*)::int from public.profiles p
            where not exists (select 1 from auth.users u where u.id = p.id)), 0,
  'deleting an auth user deletes their profile');

select * from finish();
rollback;
