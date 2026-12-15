-- "Did its today" (the human's request, 2026-12-15; SPEC R16, R13): a running total of "Did it"s
-- per day, each on its sayer's own date (UTC+14 and UTC-10 included), that drops when one is
-- deleted (the journal's Delete, or the account going); practice_totals gives the caller's last
-- seven days ending on their today; signed-in accounts read the totals and watch them live; no one
-- writes them. Rolled back at the end.
begin;
select plan(26);

delete from vault.secrets where name in ('notify_group_post_url', 'notify_group_post_secret');

-- Start from nothing: the seed's "Did it"s take their totals with them.
delete from public.practice_reports;
delete from public.practice_day_totals;

select tests.create_grow365_user('olive', 'Olive', 'UTC');
select tests.create_grow365_user('kiri', 'Kiri', 'Pacific/Kiritimati'); -- UTC+14
select tests.create_grow365_user('hilo', 'Hilo', 'Pacific/Honolulu'); -- UTC-10
select tests.create_grow365_user('mia', 'Mia', 'UTC');

delete from public.studies;
insert into public.studies (study_date, title, express_url) values
  ('2026-11-18', 'Today', 'https://new.express.adobe.com/webpage/t18');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create temp table s (name text primary key, id uuid);
create function pg_temp.sid(p_name text) returns uuid language sql stable as $$ select id from s where name = p_name $$;
create function pg_temp.total(p_day date) returns integer language sql stable as $$
  select total from public.practice_day_totals where day = p_day;
$$;
grant select on s to authenticated;

-- At 13:30 UTC on 18 November: 18 Nov for Olive (UTC) and Hilo (03:30, UTC-10), already 19 Nov
-- for Kiri (03:30 next day, UTC+14).
insert into s select 'olive', practice_id from private.record_practice(pg_temp.u('olive'),
  (select id from public.studies), '', '{}', '2026-11-18 13:30Z');
insert into s select 'kiri', practice_id from private.record_practice(pg_temp.u('kiri'),
  (select id from public.studies), '', '{}', '2026-11-18 13:30Z');
insert into s select 'hilo', practice_id from private.record_practice(pg_temp.u('hilo'),
  (select id from public.studies), 'Phoned my brother.', '{}', '2026-11-18 13:30Z');

-- The day on each "Did it" --------------------------------------------------------------------
select is((select practiced_on from public.practice_reports where id = pg_temp.sid('olive')),
  '2026-11-18'::date, 'a "Did it" is on its sayer''s day (UTC)');
select is((select practiced_on from public.practice_reports where id = pg_temp.sid('kiri')),
  '2026-11-19'::date, '... already tomorrow in UTC+14');
select is((select practiced_on from public.practice_reports where id = pg_temp.sid('hilo')),
  '2026-11-18'::date, '... still today in UTC-10');
insert into public.practice_reports (user_id, study_id, note, created_at, practiced_on)
  values (pg_temp.u('mia'), null, '', '2026-11-18 20:00Z', '2000-01-01');
select is((select practiced_on from public.practice_reports where user_id = pg_temp.u('mia')),
  '2026-11-18'::date, 'a day sent in is ignored: it is always worked out');

-- The totals ------------------------------------------------------------------------------------
select is(pg_temp.total('2026-11-18'), 3, 'each "Did it" adds one to its day (3 on 18 Nov)');
select is(pg_temp.total('2026-11-19'), 1, '... and Kiri''s to 19 Nov');
select is((select count(*)::integer from public.practice_day_totals), 2, 'only days with one have a row');

select private.delete_practice(pg_temp.u('hilo'), pg_temp.sid('hilo'), '2026-11-18 14:00Z');
select is(pg_temp.total('2026-11-18'), 2, 'deleting one (the journal''s Delete) takes it off its day');

select lives_ok($$ insert into s select 'hilo2', practice_id from private.record_practice(pg_temp.u('hilo'),
    (select id from public.studies), '', '{}', '2026-11-18 14:05Z') $$,
  'that frees the day: Hilo says it again');
select is(pg_temp.total('2026-11-18'), 3, '... and the day counts it again');

delete from auth.users where id = pg_temp.u('mia');
select is(pg_temp.total('2026-11-18'), 2, 'a deleted account''s "Did it" leaves the total');
delete from public.practice_reports where id = pg_temp.sid('hilo2');
delete from public.practice_reports where id = pg_temp.sid('hilo2');
select is(pg_temp.total('2026-11-18'), 1, 'deleting the same one twice takes one off once');
update public.practice_day_totals set total = 0 where day = '2026-11-18';
delete from public.practice_reports where id = pg_temp.sid('olive');
select is(pg_temp.total('2026-11-18'), 0, 'a total never goes below 0');
update public.practice_day_totals set total = 1 where day = '2026-11-18';

-- practice_totals: the caller's last seven days --------------------------------------------------
select results_eq(
  $$ select day, total, is_today from private.practice_totals(pg_temp.u('olive'), '2026-11-18 15:00Z') $$,
  $$ values ('2026-11-12'::date, 0, false), ('2026-11-13'::date, 0, false), ('2026-11-14'::date, 0, false),
            ('2026-11-15'::date, 0, false), ('2026-11-16'::date, 0, false), ('2026-11-17'::date, 0, false),
            ('2026-11-18'::date, 1, true) $$,
  'practice_totals: seven days ending on the caller''s today, 0 for days with none');
select results_eq(
  $$ select day, total, is_today from private.practice_totals(pg_temp.u('kiri'), '2026-11-18 15:00Z')
      where is_today or day = '2026-11-18' $$,
  $$ values ('2026-11-18'::date, 1, false), ('2026-11-19'::date, 1, true) $$,
  '... in UTC+14 today is already 19 Nov');
select results_eq(
  $$ select day from private.practice_totals(pg_temp.u('hilo'), '2026-11-19 05:00Z') where is_today $$,
  $$ values ('2026-11-18'::date) $$,
  '... in UTC-10 it is still 18 Nov at 05:00 UTC on 19 Nov');
select is((select count(*)::integer from private.practice_totals(pg_temp.u('olive'), '2026-03-29 12:00Z')),
  7, '... seven days across a DST change too');

select tests.authenticate_as('olive');
select is((select count(*)::integer from public.practice_totals()), 7, 'the public RPC gives a signed-in caller seven days');
select throws_ok(
  $$ select * from private.practice_totals(tests.get_supabase_uid('kiri'), '2026-11-18 15:00Z') $$,
  'P0001', 'NOT_ALLOWED', 'no one asks for someone else''s days');

-- Who may read and write them --------------------------------------------------------------------
select is((select count(*)::integer from public.practice_day_totals), 2,
  'a signed-in account reads every day''s total (numbers only)');
select throws_ok($$ insert into public.practice_day_totals (day, total) values ('2026-11-20', 99) $$,
  '42501', null, 'no one adds a total');
select throws_ok($$ update public.practice_day_totals set total = 99 $$,
  '42501', null, '... changes one');
select throws_ok($$ delete from public.practice_day_totals $$,
  '42501', null, '... or deletes one');
select tests.clear_authentication();
set local role anon;
select throws_ok($$ select count(*) from public.practice_day_totals $$,
  '42501', null, 'signed out, the totals can''t be read');
select throws_ok($$ select * from public.practice_totals() $$,
  '42501', null, '... nor the RPC called');
reset role;

select ok((select relrowsecurity from pg_class where oid = 'public.practice_day_totals'::regclass)
  and exists (select 1 from pg_publication_tables
               where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'practice_day_totals')
  and not has_function_privilege('authenticated', 'private.count_practice_day()', 'execute')
  and not has_function_privilege('authenticated', 'private.set_practiced_on()', 'execute'),
  'RLS is on, the totals are published to Realtime, and the triggers'' functions are server only');

select * from finish();
rollback;
