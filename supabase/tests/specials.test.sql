-- Special studies (6.1g, SPEC R14, §10.1a): a special is open from special_window_days (14)
-- before its date to the same after, in the reader's local day; R2 applies outside that. Specials
-- stay out of Home's three days, the streak (R4) and a group's today (R5).
begin;
select plan(55);

-- The seed's specials (for the e2e flow) move with today; this file pins its own dates.
delete from public.studies where special_label is not null;

select tests.create_grow365_user('ann', 'Ann', 'UTC');
select tests.create_grow365_user('kiri', 'Kiri', 'Pacific/Kiritimati');   -- UTC+14
select tests.create_grow365_user('hono', 'Hono', 'Pacific/Honolulu');     -- UTC−10
select tests.create_grow365_user('syd', 'Syd', 'Australia/Sydney');       -- DST in December
select tests.create_grow365_user('bo', 'Bo', 'UTC');

delete from public.studies;
insert into public.studies (study_date, title, express_url, special_label, is_published) values
  ('2026-12-25', 'Daily for Christmas Day', 'https://new.express.adobe.com/webpage/d1225', null, true),
  ('2026-12-24', 'Daily for Christmas Eve', 'https://new.express.adobe.com/webpage/d1224', null, true),
  ('2026-12-25', 'The Word became flesh', 'https://new.express.adobe.com/webpage/s1225', 'Christmas', true),
  ('2027-01-01', 'A new year', 'https://new.express.adobe.com/webpage/s0101', 'New Year', true),
  ('2027-03-28', 'He is risen', 'https://new.express.adobe.com/webpage/s0328', 'Easter', true),
  ('2026-12-30', 'Not ready yet', 'https://new.express.adobe.com/webpage/s1230', 'Other', false);

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create temp table st as select id, title from public.studies;
grant select on st to authenticated, anon;
create function pg_temp.sid(p_title text) returns uuid language sql stable as $$
  select id from st where title = p_title;
$$;
grant execute on function pg_temp.u(text) to authenticated;
grant execute on function pg_temp.sid(text) to authenticated;

-- 1. The column and its uniques ------------------------------------------------------------------
select ok(exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = 'studies'
                     and column_name = 'special_label'),
  'studies has special_label');
select throws_ok($$ insert into public.studies (study_date, title, express_url)
                    values ('2026-12-25', 'Second daily', 'https://new.express.adobe.com/webpage/x') $$,
  '23505', null, 'still one daily study per date');
select throws_ok($$ insert into public.studies (study_date, title, express_url, special_label)
                    values ('2026-12-25', 'Again', 'https://new.express.adobe.com/webpage/x', 'christmas') $$,
  '23505', null, 'one special per date and label, ignoring case');
select lives_ok($$ insert into public.studies (study_date, title, express_url, special_label)
                   values ('2026-12-25', 'Carols', 'https://new.express.adobe.com/webpage/x', 'Carols') $$,
  'a different label can share the date');
select throws_ok($$ insert into public.studies (study_date, title, express_url, special_label)
                    values ('2026-12-26', 'Blank', 'https://new.express.adobe.com/webpage/x', '') $$,
  '23514', null, 'an empty label is refused');
select throws_ok($$ insert into public.studies (study_date, title, express_url, special_label)
                    values ('2026-12-26', 'Spaces', 'https://new.express.adobe.com/webpage/x', ' Advent') $$,
  '23514', null, 'a label with spaces round it is refused');
select throws_ok($$ insert into public.studies (study_date, title, express_url, special_label)
                    values ('2026-12-26', 'Long', 'https://new.express.adobe.com/webpage/x', repeat('x', 31)) $$,
  '23514', null, 'a label over 30 characters is refused');
delete from public.studies where title = 'Carols';

-- 2. The window setting ---------------------------------------------------------------------------
select is(private.special_window_days(), 14, 'special_window_days defaults to 14 (app_config)');
update public.app_config set value = '100' where key = 'special_window_days';
select is(private.special_window_days(), 60, 'a window over 60 days is held at 60');
update public.app_config set value = '-3' where key = 'special_window_days';
select is(private.special_window_days(), 0, 'a negative window is held at 0');
update public.app_config set value = '"two weeks"' where key = 'special_window_days';
select is(private.special_window_days(), 14, 'a value that isn''t a number falls back to 14');
update public.app_config set value = '14' where key = 'special_window_days';

-- 3. study_open (6.1m replaced study_in_window; yearly repeats are in yearly_studies.test.sql) ----
select results_eq(
  $$ select private.study_open(pg_temp.sid(t), d::date)
       from (values ('Daily for Christmas Day', '2026-12-24'), ('Daily for Christmas Day', '2026-12-27'),
                    ('The Word became flesh', '2026-12-11'), ('The Word became flesh', '2026-12-10'),
                    ('The Word became flesh', '2027-01-08'), ('The Word became flesh', '2027-01-09'),
                    ('No such study', '2026-12-25')) v(t, d) $$,
  $$ values (true), (false), (true), (false), (true), (false), (false) $$,
  'study_open: daily ±1 day; special 14 days each side, inclusive; no study → closed');

-- 4. can_access_study (R14) -----------------------------------------------------------------------
select ok(private.can_access_study(pg_temp.u('ann'), pg_temp.sid('The Word became flesh'), '2026-12-11 12:00Z'),
  '10.1a UTC: open 14 days before the date');
select ok(not private.can_access_study(pg_temp.u('ann'), pg_temp.sid('The Word became flesh'), '2026-12-10 12:00Z'),
  '10.1a UTC: closed 15 days before');
select ok(private.can_access_study(pg_temp.u('ann'), pg_temp.sid('The Word became flesh'), '2027-01-08 12:00Z'),
  '10.1a UTC: open 14 days after');
select ok(not private.can_access_study(pg_temp.u('ann'), pg_temp.sid('The Word became flesh'), '2027-01-09 12:00Z'),
  '10.1a UTC: closed 15 days after');
select ok(private.can_access_study(pg_temp.u('kiri'), pg_temp.sid('The Word became flesh'), '2026-12-10 10:00Z'),
  '10.1a UTC+14: already 11 December locally, so open while UTC is still the 10th');
select ok(not private.can_access_study(pg_temp.u('ann'), pg_temp.sid('The Word became flesh'), '2026-12-10 10:00Z'),
  '10.1a … and at that moment still closed in UTC');
select ok(private.can_access_study(pg_temp.u('hono'), pg_temp.sid('The Word became flesh'), '2027-01-09 09:00Z'),
  '10.1a UTC−10: still 8 January locally, so open while UTC is the 9th');
select ok(not private.can_access_study(pg_temp.u('hono'), pg_temp.sid('The Word became flesh'), '2027-01-09 10:00Z'),
  '10.1a UTC−10: closed from local midnight');
select ok(private.can_access_study(pg_temp.u('syd'), pg_temp.sid('The Word became flesh'), '2027-01-08 12:59Z'),
  '10.1a Sydney (UTC+11 in summer): 8 January 23:59 locally is open');
select ok(not private.can_access_study(pg_temp.u('syd'), pg_temp.sid('The Word became flesh'), '2027-01-08 13:00Z'),
  '10.1a Sydney: closed at 9 January 00:00 local (summer time counted)');
select ok(not private.can_access_study(pg_temp.u('ann'), pg_temp.sid('Not ready yet'), '2026-12-30 12:00Z'),
  '10.1a an unpublished special is closed even on its date');
select ok(not private.can_access_study(pg_temp.u('ann'), pg_temp.sid('Daily for Christmas Day'), '2026-12-11 12:00Z'),
  'a daily study keeps R1: 25 December''s daily is closed on the 11th');
insert into public.bookmarks (user_id, study_id) values (pg_temp.u('ann'), pg_temp.sid('The Word became flesh'));
select ok(private.can_access_study(pg_temp.u('ann'), pg_temp.sid('The Word became flesh'), '2027-02-01 12:00Z'),
  '10.1a after the window, a bookmark keeps it (R2, paywall off)');
select ok(not private.can_access_study(pg_temp.u('bo'), pg_temp.sid('The Word became flesh'), '2027-02-01 12:00Z'),
  '10.1a … but not for someone without one');

-- 5. Daily rules leave specials out ----------------------------------------------------------------
select results_eq(
  $$ select title, relative_day from private.home_studies(pg_temp.u('ann'), '2026-12-25 12:00Z') order by relative_day $$,
  $$ values ('Daily for Christmas Eve'::text, -1), ('Daily for Christmas Day'::text, 0) $$,
  'home_studies shows the daily studies only, not the special on the same date');

insert into public.study_views (user_id, study_id, read_on, total_seconds, completed, completed_at)
  values (pg_temp.u('bo'), pg_temp.sid('The Word became flesh'), '2026-12-25', 60, true, '2026-12-25 09:00Z');
select results_eq(
  $$ select current, today_completed from private.streak(pg_temp.u('bo'), '2026-12-25 12:00Z') $$,
  $$ values (0, false) $$,
  'R4: finishing only the Christmas special doesn''t count for the streak');
insert into public.study_views (user_id, study_id, read_on, total_seconds, completed, completed_at)
  values (pg_temp.u('bo'), pg_temp.sid('Daily for Christmas Day'), '2026-12-25', 60, true, '2026-12-25 10:00Z');
select results_eq(
  $$ select current, today_completed from private.streak(pg_temp.u('bo'), '2026-12-25 12:00Z') $$,
  $$ values (1, true) $$,
  'R4: the daily study on the same date does');

create temp table g (id uuid);
insert into g values (private.create_group(pg_temp.u('ann'), 'Advent Group', '', null, '2026-12-01 08:00Z'));
insert into public.group_members (group_id, user_id, role) values ((select id from g), pg_temp.u('kiri'), 'member');
insert into public.study_views (user_id, study_id, read_on, total_seconds, completed, completed_at)
  values (pg_temp.u('ann'), pg_temp.sid('The Word became flesh'), '2026-12-25', 60, true, '2026-12-25 09:00Z');
select results_eq(
  $$ select study_id, title, completed_count from private.group_today(pg_temp.u('ann'), (select id from g), '2026-12-25 12:00Z') $$,
  $$ values (pg_temp.sid('Daily for Christmas Day'), 'Daily for Christmas Day'::text, 0) $$,
  'R5: a group''s today is the daily study, and a finished special doesn''t count as read today');

-- 6. home_specials ---------------------------------------------------------------------------------
select results_eq(
  $$ select special_label, title, opens_on, closes_on, is_open
       from private.home_specials(pg_temp.u('ann'), '2026-12-20 12:00Z') $$,
  $$ values ('Christmas'::text, 'The Word became flesh'::text, '2026-12-11'::date, '2027-01-08'::date, true),
            ('New Year'::text, 'A new year'::text, '2026-12-18'::date, '2027-01-15'::date, true),
            ('Easter'::text, 'He is risen'::text, '2027-03-14'::date, '2027-04-11'::date, false) $$,
  'home_specials: both open specials, nearest date first, then the next one to open');
select results_eq(
  $$ select special_label from private.home_specials(pg_temp.u('ann'), '2026-12-31 12:00Z') where is_open $$,
  $$ values ('New Year'::text), ('Christmas'::text) $$,
  'home_specials: on 31 December New Year is nearer, so it comes first');
select results_eq(
  $$ select special_label, is_open from private.home_specials(pg_temp.u('ann'), '2026-11-01 12:00Z') $$,
  $$ values ('Christmas'::text, false) $$,
  'home_specials: none open yet, so just the next one (Christmas), closed');
select results_eq(
  $$ select special_label, study_date, is_open from private.home_specials(pg_temp.u('ann'), '2027-05-01 12:00Z') $$,
  $$ values ('Christmas'::text, '2027-12-25'::date, false) $$,
  'home_specials: after the last one, Christmas comes round again (6.1m: specials repeat yearly)');
select ok(not exists (select 1 from private.home_specials(pg_temp.u('ann'), '2026-12-30 12:00Z') where title = 'Not ready yet'),
  'home_specials leaves out unpublished specials');
select results_eq(
  $$ select special_label from private.home_specials(pg_temp.u('kiri'), '2026-12-10 10:00Z') where is_open $$,
  $$ values ('Christmas'::text) $$,
  'home_specials uses the caller''s local day (UTC+14: Christmas already open)');
select is((select count(*)::integer from private.home_specials(pg_temp.u('ann'), '2026-12-10 10:00Z') where is_open), 0,
  '… while in UTC nothing is open yet');
select ok(not exists (select 1 from private.home_specials(pg_temp.u('ann'), '2026-12-20 12:00Z')
                       where id in (pg_temp.sid('Daily for Christmas Day'), pg_temp.sid('Daily for Christmas Eve'))),
  'home_specials never lists a daily study');
select tests.authenticate_as('ann');
select throws_ok($$ select * from private.home_specials(pg_temp.u('bo'), '2026-12-20 12:00Z') $$,
  'NOT_ALLOWED', 'home_specials: signed in as Ann, asking as Bo is refused');
select tests.clear_authentication();
reset role;

-- 7. The label where a study is named ---------------------------------------------------------------
select results_eq(
  $$ select title, special_label from private.get_study(pg_temp.u('ann'), pg_temp.sid('The Word became flesh'), '2026-12-20 12:00Z') $$,
  $$ values ('The Word became flesh'::text, 'Christmas'::text) $$,
  'get_study returns the special''s label');
select results_eq(
  $$ select special_label from private.get_study(pg_temp.u('ann'), pg_temp.sid('Daily for Christmas Day'), '2026-12-25 12:00Z') $$,
  $$ values (null::text) $$,
  'get_study: a daily study has no label');
select throws_ok($$ select * from private.get_study(pg_temp.u('bo'), pg_temp.sid('He is risen'), '2026-12-20 12:00Z') $$,
  'STUDY_NOT_ACCESSIBLE', 'get_study refuses a special that hasn''t opened');
select ok((select count(*) from private.get_study(pg_temp.u('bo'), pg_temp.sid('He is risen'), '2027-03-14 12:00Z')) = 1,
  'get_study opens Easter 14 days before its date');

select results_eq(
  $$ select title, special_label, accessible from private.my_library(pg_temp.u('ann'), '2026-12-20 12:00Z') $$,
  $$ values ('The Word became flesh'::text, 'Christmas'::text, true) $$,
  'my_library lists the bookmarked special with its label, open in its window');
select results_eq(
  $$ select accessible from private.my_library(pg_temp.u('ann'), '2027-02-01 12:00Z') $$,
  $$ values (true) $$,
  'my_library: after its window the bookmark keeps it accessible (paywall off)');
update public.app_config set value = 'true' where key = 'paywall_enabled';
select results_eq(
  $$ select accessible from private.my_library(pg_temp.u('ann'), '2027-02-01 12:00Z') $$,
  $$ values (false) $$,
  'my_library: with the paywall on and no entitlement, out of window is locked');
select results_eq(
  $$ select accessible from private.my_library(pg_temp.u('ann'), '2026-12-20 12:00Z') $$,
  $$ values (true) $$,
  'my_library: … but open inside its window even with the paywall on');
update public.app_config set value = 'false' where key = 'paywall_enabled';

insert into public.group_posts (group_id, author_id, kind, study_id, body)
  values ((select id from g), pg_temp.u('ann'), 'practice', pg_temp.sid('The Word became flesh'), 'I sang carols with my neighbours');
select results_eq(
  $$ select title, special_label from private.practice_post_studies(pg_temp.u('kiri'),
       array(select id from public.group_posts where body = 'I sang carols with my neighbours')) $$,
  $$ values ('The Word became flesh'::text, 'Christmas'::text) $$,
  'practice_post_studies returns the special''s label for a member');
select is((select count(*)::integer from private.practice_post_studies(pg_temp.u('bo'),
       array(select id from public.group_posts where body = 'I sang carols with my neighbours'))), 0,
  'practice_post_studies: nothing for a non-member');

-- 8. Wrappers and grants ----------------------------------------------------------------------------
select tests.authenticate_as('ann');
select lives_ok($$ select * from public.home_specials() $$, 'a signed-in user can call home_specials()');
select lives_ok($$ select * from public.my_library() $$, 'a signed-in user can call my_library()');
select lives_ok($$ select * from public.practice_post_studies('{}') $$, 'a signed-in user can call practice_post_studies()');
select throws_ok($$ select * from public.get_study(pg_temp.sid('He is risen')) $$,
  'STUDY_NOT_ACCESSIBLE', 'the get_study() wrapper still checks access');
select tests.clear_authentication();
reset role;
set local role anon;
select throws_ok($$ select * from public.home_specials() $$, '42501', null, 'anon can''t call home_specials()');
reset role;
select ok(not has_function_privilege('authenticated', 'private.special_window_days()', 'execute')
          and not has_function_privilege('authenticated', 'private.study_open(uuid, date)', 'execute'),
  'the window helpers stay server-only');

select * from finish();
rollback;
