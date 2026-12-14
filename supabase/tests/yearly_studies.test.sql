-- Studies repeat every year (6.1m, SPEC R1a): the study for a day is the one published for that
-- date, else the most recent earlier year's for the same day and month. Specials repeat the same
-- way with their window. A read counts for the day it was the study for, so a study read again a
-- year later is a new read (streak, group today); last year's doesn't make this year's done.
begin;
select plan(69);

select tests.create_grow365_user('ann', 'Ann', 'UTC');
select tests.create_grow365_user('kiri', 'Kiri', 'Pacific/Kiritimati');   -- UTC+14
select tests.create_grow365_user('hono', 'Hono', 'Pacific/Honolulu');     -- UTC−10
select tests.create_grow365_user('syd', 'Syd', 'Australia/Sydney');       -- UTC+11 in December

delete from public.studies;
insert into public.studies (study_date, title, express_url, special_label, is_published) values
  ('2026-12-14', 'Dec 14', 'https://new.express.adobe.com/webpage/d1214', null, true),
  ('2026-12-15', 'Dec 15', 'https://new.express.adobe.com/webpage/d1215', null, true),
  ('2026-12-16', 'Dec 16 (2026)', 'https://new.express.adobe.com/webpage/d1216a', null, true),
  ('2027-12-16', 'Dec 16 (2027)', 'https://new.express.adobe.com/webpage/d1216b', null, true),
  ('2026-12-17', 'Dec 17 draft', 'https://new.express.adobe.com/webpage/d1217', null, false),
  ('2026-12-31', 'Dec 31', 'https://new.express.adobe.com/webpage/d1231', null, true),
  ('2027-01-01', 'Jan 1', 'https://new.express.adobe.com/webpage/d0101', null, true),
  ('2027-02-28', 'Feb 28', 'https://new.express.adobe.com/webpage/d0228', null, true),
  ('2027-03-01', 'Mar 1', 'https://new.express.adobe.com/webpage/d0301', null, true),
  ('2028-02-29', 'Leap day', 'https://new.express.adobe.com/webpage/d0229', null, true),
  ('2026-12-25', 'Christmas (2026)', 'https://new.express.adobe.com/webpage/s1225a', 'Christmas', true),
  ('2028-12-25', 'Christmas (2028)', 'https://new.express.adobe.com/webpage/s1225b', 'christmas', true);

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create temp table st as select id, title from public.studies;
create function pg_temp.sid(p_title text) returns uuid language sql stable as $$
  select id from st where title = p_title;
$$;
create function pg_temp.title(p_id uuid) returns text language sql stable as $$
  select title from st where id = p_id;
$$;

-- 1. The day and month of each study --------------------------------------------------------------
select has_column('public', 'studies', 'month_day', 'studies has month_day');
select results_eq(
  $$ select month_day from public.studies where title in ('Dec 15', 'Leap day', 'Jan 1') order by title $$,
  $$ values (1215::smallint), (101::smallint), (229::smallint) $$,
  'month_day is month × 100 + day, worked out from study_date');
select has_index('public', 'studies', 'studies_daily_month_day', 'daily studies are indexed by day and month');

-- 2. study_on: the daily study for a day ----------------------------------------------------------
select is(pg_temp.title(private.study_on('2026-12-15')), 'Dec 15', 'the study published for that exact date');
select is(pg_temp.title(private.study_on('2027-12-15')), 'Dec 15', 'a year later, the same study again');
select is(pg_temp.title(private.study_on('2031-12-15')), 'Dec 15', 'and in every later year');
select is(private.study_on('2025-12-15'), null, 'never before the date it was published for');
select is(pg_temp.title(private.study_on('2026-12-16')), 'Dec 16 (2026)', 'a year keeps its own study');
select is(pg_temp.title(private.study_on('2027-12-16')), 'Dec 16 (2027)', 'a study sent for a later year replaces it from then');
select is(pg_temp.title(private.study_on('2029-12-16')), 'Dec 16 (2027)', '… in the years after too');
select is(private.study_on('2027-12-17'), null, 'an unpublished study never repeats');
select is(private.study_on('2027-12-25'), null, 'a special is never a day''s daily study');
select is(pg_temp.title(private.study_on('2028-01-01')), 'Jan 1', 'across the new year');
select is(pg_temp.title(private.study_on('2028-02-29')), 'Leap day', '29 February has its own study');
select is(pg_temp.title(private.study_on('2032-02-29')), 'Leap day', '… again four years later');
select is(pg_temp.title(private.study_on('2028-02-28')), 'Feb 28', '28 February in a leap year is still 28 February''s');
select is(pg_temp.title(private.study_on('2029-03-01')), 'Mar 1', '1 March after a non-leap February');
select is(private.study_on(null), null, 'no day, no study');

-- 3. study_date_for: the date a study is for, as of a day ------------------------------------------
select results_eq(
  $$ select private.study_date_for(pg_temp.sid(t), d::date)
       from (values ('Dec 15', '2027-12-14'), ('Dec 15', '2027-12-20'), ('Dec 15', '2027-06-01'),
                    ('Dec 16 (2026)', '2028-01-10'), ('Dec 31', '2028-01-01'), ('Leap day', '2029-03-01'),
                    ('Christmas (2026)', '2027-12-20'), ('Christmas (2026)', '2028-12-20'),
                    ('Christmas (2028)', '2028-12-20'), ('Dec 17 draft', '2027-12-17')) v(t, d) $$,
  $$ values ('2027-12-15'::date), ('2027-12-15'::date), ('2026-12-15'::date),
            ('2026-12-16'::date), ('2027-12-31'::date), ('2028-02-29'::date),
            ('2027-12-25'::date), ('2027-12-25'::date),
            ('2028-12-25'::date), (null::date) $$,
  'study_date_for: up to tomorrow for a daily, up to the window ahead for a special; a replaced one keeps its last year; unpublished → null');

-- 4. study_open: R1 and R14 by the repeating dates ------------------------------------------------
select results_eq(
  $$ select private.study_open(pg_temp.sid(t), d::date)
       from (values ('Dec 15', '2027-12-13'), ('Dec 15', '2027-12-14'), ('Dec 15', '2027-12-15'),
                    ('Dec 15', '2027-12-16'), ('Dec 15', '2027-12-17'),
                    ('Dec 16 (2026)', '2026-12-16'), ('Dec 16 (2026)', '2027-12-16'),
                    ('Christmas (2026)', '2027-12-10'), ('Christmas (2026)', '2027-12-11'),
                    ('Christmas (2026)', '2028-01-08'), ('Christmas (2026)', '2028-01-09'),
                    ('Christmas (2026)', '2028-12-25'), ('Christmas (2028)', '2028-12-25'),
                    ('Christmas (2028)', '2027-12-25'), ('Dec 17 draft', '2026-12-17')) v(t, d) $$,
  $$ values (false), (true), (true), (true), (false),
            (true), (false),
            (false), (true), (true), (false),
            (false), (true), (false), (false) $$,
  'study_open: a daily from yesterday to tomorrow each year; a special 14 days each side each year; replaced or unpublished → closed');

-- 5. Home's three days ----------------------------------------------------------------------------
select results_eq(
  $$ select title, study_date, relative_day from private.home_studies(pg_temp.u('ann'), '2027-12-15 12:00Z') order by relative_day $$,
  $$ values ('Dec 14'::text, '2027-12-14'::date, -1), ('Dec 15'::text, '2027-12-15'::date, 0),
            ('Dec 16 (2027)'::text, '2027-12-16'::date, 1) $$,
  'Home a year on: last year''s studies with this year''s dates, and the new one where there is one');
select results_eq(
  $$ select title, study_date, relative_day from private.home_studies(pg_temp.u('ann'), '2028-01-01 12:00Z') order by relative_day $$,
  $$ values ('Dec 31'::text, '2027-12-31'::date, -1), ('Jan 1'::text, '2028-01-01'::date, 0) $$,
  'Home across the new year (no study for 2 January)');
select results_eq(
  $$ select title, study_date, relative_day from private.home_studies(pg_temp.u('ann'), '2028-02-29 12:00Z') order by relative_day $$,
  $$ values ('Feb 28'::text, '2028-02-28'::date, -1), ('Leap day'::text, '2028-02-29'::date, 0),
            ('Mar 1'::text, '2028-03-01'::date, 1) $$,
  'Home on 29 February of a leap year');
select results_eq(
  $$ select title, study_date, relative_day from private.home_studies(pg_temp.u('ann'), '2029-03-01 12:00Z') order by relative_day $$,
  $$ values ('Feb 28'::text, '2029-02-28'::date, -1), ('Mar 1'::text, '2029-03-01'::date, 0) $$,
  'Home after a February with no 29th');
select results_eq(
  $$ select title, study_date from private.home_studies(pg_temp.u('kiri'), '2027-12-14 11:00Z') where relative_day = 0 $$,
  $$ values ('Dec 15'::text, '2027-12-15'::date) $$,
  'UTC+14: already 15 December locally while UTC is the 14th');
select results_eq(
  $$ select title, study_date from private.home_studies(pg_temp.u('hono'), '2027-12-16 09:00Z') where relative_day = 0 $$,
  $$ values ('Dec 15'::text, '2027-12-15'::date) $$,
  'UTC−10: still 15 December locally while UTC is the 16th');

-- 6. Access, the reader ---------------------------------------------------------------------------
select ok(private.can_access_study(pg_temp.u('ann'), pg_temp.sid('Dec 15'), '2027-12-15 12:00Z'),
  'R1 a year on: today''s study opens');
select ok(not private.can_access_study(pg_temp.u('ann'), pg_temp.sid('Dec 15'), '2027-06-01 12:00Z'),
  'R1 a year on: closed outside its days');
select ok(not private.can_access_study(pg_temp.u('ann'), pg_temp.sid('Dec 16 (2026)'), '2027-12-16 12:00Z'),
  'R1: a replaced study doesn''t open on the day its replacement has');
select ok(private.can_access_study(pg_temp.u('syd'), pg_temp.sid('Dec 15'), '2027-12-16 12:59Z'),
  'Sydney (UTC+11 in summer): 16 December 23:59 locally, yesterday''s study is open');
select ok(not private.can_access_study(pg_temp.u('syd'), pg_temp.sid('Dec 15'), '2027-12-16 13:00Z'),
  'Sydney: closed at 17 December 00:00 local');
select ok(private.can_access_study(pg_temp.u('ann'), pg_temp.sid('Christmas (2026)'), '2027-12-11 12:00Z'),
  'R14 a year on: the special opens 14 days before its day');
select ok(not private.can_access_study(pg_temp.u('ann'), pg_temp.sid('Christmas (2026)'), '2027-12-10 12:00Z'),
  'R14 a year on: closed 15 days before');
select results_eq(
  $$ select title, study_date from private.get_study(pg_temp.u('ann'), pg_temp.sid('Dec 15'), '2027-12-15 12:00Z') $$,
  $$ values ('Dec 15'::text, '2027-12-15'::date) $$,
  'the reader gets this year''s date');
select results_eq(
  $$ select study_date from private.get_study(pg_temp.u('ann'), pg_temp.sid('Christmas (2026)'), '2027-12-20 12:00Z') $$,
  $$ values ('2027-12-25'::date) $$,
  '… for a special too');

-- 7. Specials on Home -----------------------------------------------------------------------------
select results_eq(
  $$ select title, study_date, opens_on, closes_on, is_open from private.home_specials(pg_temp.u('ann'), '2027-12-20 12:00Z') $$,
  $$ values ('Christmas (2026)'::text, '2027-12-25'::date, '2027-12-11'::date, '2028-01-08'::date, true),
            ('Christmas (2028)'::text, '2028-12-25'::date, '2028-12-11'::date, '2029-01-08'::date, false) $$,
  'home_specials: last year''s special, open around this year''s day; then the next one coming');
select results_eq(
  $$ select title, study_date, is_open from private.home_specials(pg_temp.u('ann'), '2027-06-01 12:00Z') $$,
  $$ values ('Christmas (2026)'::text, '2027-12-25'::date, false) $$,
  'home_specials: the next one coming, on this year''s date');
select results_eq(
  $$ select title, study_date, is_open from private.home_specials(pg_temp.u('ann'), '2028-06-01 12:00Z') $$,
  $$ values ('Christmas (2028)'::text, '2028-12-25'::date, false) $$,
  'home_specials: a special sent for a later year takes over that year');
select results_eq(
  $$ select title, study_date, is_open from private.home_specials(pg_temp.u('ann'), '2028-01-05 12:00Z') $$,
  $$ values ('Christmas (2026)'::text, '2027-12-25'::date, true),
            ('Christmas (2028)'::text, '2028-12-25'::date, false) $$,
  'home_specials: still open into the new year');

-- 8. Reads count once a year ----------------------------------------------------------------------
select has_column('public', 'study_views', 'read_on', 'study_views has read_on');
select col_is_pk('public', 'study_views', array['user_id', 'study_id', 'read_on'],
  'one row per person, study and the day it was the study for');

select results_eq(
  $$ select completed from private.record_study_view(pg_temp.u('ann'), pg_temp.sid('Dec 15'), 30, '2026-12-15 12:00Z') $$,
  $$ values (true) $$, 'Ann reads 15 December''s study in 2026');
select results_eq(
  $$ select current, today_completed from private.streak(pg_temp.u('ann'), '2026-12-15 12:00Z') $$,
  $$ values (1, true) $$, 'R4 2026: today done, streak 1');
select results_eq(
  $$ select current, today_completed from private.streak(pg_temp.u('ann'), '2027-12-15 08:00Z') $$,
  $$ values (0, false) $$, 'R4 a year later: last year''s read doesn''t make today done');
select results_eq(
  $$ select completed from private.record_study_view(pg_temp.u('ann'), pg_temp.sid('Dec 15'), 30, '2027-12-15 12:00Z') $$,
  $$ values (true) $$, 'reading it again in 2027 is a new read, finished on its own');
select results_eq(
  $$ select read_on, total_seconds from public.study_views
      where user_id = pg_temp.u('ann') and study_id = pg_temp.sid('Dec 15') order by read_on $$,
  $$ values ('2026-12-15'::date, 30), ('2027-12-15'::date, 30) $$,
  'one row for each year, each with its own seconds');
select results_eq(
  $$ select current, today_completed from private.streak(pg_temp.u('ann'), '2027-12-15 12:00Z') $$,
  $$ values (1, true) $$, 'R4 2027: today done, streak 1');
select results_eq(
  $$ select completed from private.record_study_view(pg_temp.u('ann'), pg_temp.sid('Dec 14'), 30, '2027-12-15 13:00Z') $$,
  $$ values (true) $$, 'yesterday''s study, read a day late');
select results_eq(
  $$ select read_on from public.study_views where user_id = pg_temp.u('ann') and study_id = pg_temp.sid('Dec 14') $$,
  $$ values ('2027-12-14'::date) $$, '… counts for yesterday');
select results_eq(
  $$ select current, longest from private.streak(pg_temp.u('ann'), '2027-12-15 13:00Z') $$,
  $$ values (2, 2) $$, 'R4: so the streak is 2');
select results_eq(
  $$ select completed from private.record_study_view(pg_temp.u('kiri'), pg_temp.sid('Dec 15'), 30, '2027-12-14 11:00Z') $$,
  $$ values (true) $$, 'UTC+14: Kiri reads it while UTC is still the 14th');
select results_eq(
  $$ select read_on from public.study_views where user_id = pg_temp.u('kiri') $$,
  $$ values ('2027-12-15'::date) $$, '… and it counts for her 15 December');
select results_eq(
  $$ select completed from private.record_study_view(pg_temp.u('hono'), pg_temp.sid('Dec 15'), 30, '2026-12-15 22:00Z') $$,
  $$ values (true) $$, 'Hono read it in 2026 only');
select results_eq(
  $$ select completed from private.record_study_view(pg_temp.u('ann'), pg_temp.sid('Christmas (2026)'), 30, '2027-12-20 12:00Z') $$,
  $$ values (true) $$, 'a special read a year on');
select results_eq(
  $$ select read_on from public.study_views where user_id = pg_temp.u('ann') and study_id = pg_temp.sid('Christmas (2026)') $$,
  $$ values ('2027-12-25'::date) $$, '… counts for this year''s Christmas');
select results_eq(
  $$ select current from private.streak(pg_temp.u('ann'), '2027-12-15 13:00Z') $$,
  $$ values (2) $$, 'R4: and specials still don''t count for the streak');

-- 9. A group's today (R5) -------------------------------------------------------------------------
create temp table g (id uuid);
insert into g values (private.create_group(pg_temp.u('ann'), 'Advent Readers', '', null, '2027-12-01 08:00Z'));
insert into public.group_members (group_id, user_id, role) values
  ((select id from g), pg_temp.u('hono'), 'member'),
  ((select id from g), pg_temp.u('kiri'), 'member');
select results_eq(
  $$ select study_id, title, completed_count, completed_user_ids
       from private.group_today(pg_temp.u('ann'), (select id from g), '2027-12-15 12:00Z') $$,
  $$ values (pg_temp.sid('Dec 15'), 'Dec 15'::text, 1, array[pg_temp.u('ann')]) $$,
  'R5 a year on: today''s study is last year''s; Ann read it this year; Hono only last year; Kiri''s day is already the 16th');
select results_eq(
  $$ select pg_temp.u('kiri') = any (completed_user_ids)
       from private.group_today(pg_temp.u('kiri'), (select id from g), '2027-12-14 12:00Z') $$,
  $$ values (true) $$,
  'R5: at 12:00 UTC on the 14th it''s Kiri''s 15th, and her read counts');

-- 10. My Studies, journal and "I did it" show this year's date ------------------------------------
insert into public.bookmarks (user_id, study_id) values (pg_temp.u('ann'), pg_temp.sid('Dec 15'));
select results_eq(
  $$ select study_date, accessible from private.my_library(pg_temp.u('ann'), '2027-12-15 12:00Z')
      where study_id = pg_temp.sid('Dec 15') $$,
  $$ values ('2027-12-15'::date, true) $$,
  'My Studies: a saved study shows this year''s date');
select results_eq(
  $$ select study_date, accessible from private.my_library(pg_temp.u('ann'), '2028-06-01 12:00Z')
      where study_id = pg_temp.sid('Dec 15') $$,
  $$ values ('2027-12-15'::date, true) $$,
  'My Studies: the last date it was for, and it stays open (R2)');
select lives_ok(
  $$ select private.create_journal_entry(pg_temp.u('ann'), 'Teach us to number our days',
                                         pg_temp.sid('Dec 15'), '2027-12-15 12:00Z') $$,
  'a journal entry about it in 2027');
select results_eq(
  $$ select study_date from private.list_journal_entries(pg_temp.u('ann'), null, null, null, 30)
      where study_id = pg_temp.sid('Dec 15') $$,
  $$ values ('2027-12-15'::date) $$,
  'the journal shows the date the study was for when the entry was written');
select lives_ok(
  $$ select private.record_practice(pg_temp.u('ann'), pg_temp.sid('Dec 15'), 'Called my brother',
                                    array[(select id from g)], '2027-12-15 14:00Z') $$,
  'an "I did it" about it in 2027');
select results_eq(
  $$ select study_date from private.practice_post_studies(pg_temp.u('hono'),
       array(select p.id from public.group_posts p where p.group_id = (select id from g) and p.kind = 'practice')) $$,
  $$ values ('2027-12-15'::date) $$,
  '"I did it" shows the date the study was for when it was shared');

-- 11. Helpers stay on the server --------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'private.study_on(date)', 'execute'),
  'study_on isn''t callable by users');
select ok(not has_function_privilege('authenticated', 'private.study_date_for(uuid, date)', 'execute'),
  'study_date_for isn''t callable by users');
select ok(not has_function_privilege('authenticated', 'private.study_open(uuid, date)', 'execute'),
  'study_open isn''t callable by users');
select ok(not has_function_privilege('anon', 'private.study_days(uuid, date, date)', 'execute'),
  'study_days isn''t callable by anon');
select hasnt_function('private', 'study_in_window', array['date', 'text', 'date'],
  'study_in_window is gone (study_open replaces it)');

select * from finish();
rollback;
