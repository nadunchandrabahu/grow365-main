-- Bookmarks and journal entries (SPEC R2, R7, §4, §5, §6; task 3.1).
-- Reads and deletes go straight to the tables under owner-only RLS. Adding a bookmark and creating
-- or re-linking a journal entry go through allowlisted private bodies, because "the study is
-- accessible to the caller now" (R2) is a server decision. The bodies run as the server with the
-- fixed instant T = 2026-11-18 13:30 UTC; RLS, the public wrappers and anon run as clients.
begin;
select plan(75);

-- Schema ----------------------------------------------------------------------------------
select has_table('public', 'bookmarks', 'public.bookmarks exists');
select has_table('public', 'journal_entries', 'public.journal_entries exists');
select col_is_pk('public', 'bookmarks', array['user_id', 'study_id'], 'a bookmark is one per user and study');
select col_is_pk('public', 'journal_entries', 'id', 'journal entries have their own id');
select col_is_null('public', 'journal_entries', 'study_id', 'a journal entry''s study link is optional');
select ok((select relrowsecurity from pg_class where oid = 'public.bookmarks'::regclass), 'RLS is on for bookmarks');
select ok((select relrowsecurity from pg_class where oid = 'public.journal_entries'::regclass), 'RLS is on for journal_entries');
select has_index('public', 'journal_entries', 'journal_entries_user_created_idx', array['user_id', 'created_at'],
  'journal entries are indexed for "mine, newest first"');

-- This file owns its studies: clear the local seed (rolled back at the end).
delete from public.studies;
insert into public.studies (study_date, title, express_url, is_published) values
  ('2026-11-10', 'Old', 'https://new.express.adobe.com/webpage/s1110', true),
  ('2026-11-12', 'Also old', 'https://new.express.adobe.com/webpage/s1112', true),
  ('2026-11-16', 'Two days ago', 'https://new.express.adobe.com/webpage/s1116', true),
  ('2026-11-17', 'Yesterday', 'https://new.express.adobe.com/webpage/s1117', true),
  ('2026-11-18', 'Today', 'https://new.express.adobe.com/webpage/s1118', true),
  ('2026-11-19', 'Tomorrow', 'https://new.express.adobe.com/webpage/s1119', true),
  ('2026-11-20', 'Not published', 'https://new.express.adobe.com/webpage/s1120', false);

create function pg_temp.sid(p_date date) returns uuid language sql as $$
  select id from public.studies where study_date = p_date;
$$;
-- Signed-in users can't read studies, so client-side checks get ids from here.
create temp table study_ids as select study_date, id from public.studies;
grant select on study_ids to authenticated;

select tests.create_grow365_user('jo', 'Jo', 'UTC');
select tests.create_grow365_user('kai', 'Kai', 'UTC');
select tests.create_grow365_user('kiri', 'Kiri', 'Pacific/Kiritimati');
select tests.create_grow365_user('hana', 'Hana', 'Pacific/Honolulu');

-- Bookmarks: added only for a study the user can access now (R2) --------------------------
select lives_ok($$ select private.add_bookmark(tests.get_supabase_uid('jo'), pg_temp.sid('2026-11-18'), '2026-11-18 13:30Z') $$,
  'jo bookmarks today''s study');
select lives_ok($$ select private.add_bookmark(tests.get_supabase_uid('jo'), pg_temp.sid('2026-11-18'), '2026-11-18 13:30Z') $$,
  'bookmarking it again is fine');
select is((select count(*)::int from public.bookmarks where user_id = tests.get_supabase_uid('jo')), 1,
  'still one bookmark (idempotent)');
select is((select created_at from public.bookmarks where user_id = tests.get_supabase_uid('jo')), '2026-11-18 13:30Z'::timestamptz,
  'created_at is the server''s instant');
select throws_ok($$ select private.add_bookmark(tests.get_supabase_uid('jo'), pg_temp.sid('2026-11-10'), '2026-11-18 13:30Z') $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', 'an old study with no interaction can''t be bookmarked');
select throws_ok($$ select private.add_bookmark(tests.get_supabase_uid('kiri'), pg_temp.sid('2026-11-20'), '2026-11-18 13:30Z') $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', 'an unpublished study in the window can''t be bookmarked');
select throws_ok($$ select private.add_bookmark(tests.get_supabase_uid('jo'), gen_random_uuid(), '2026-11-18 13:30Z') $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', 'a missing study can''t be bookmarked');
select throws_ok($$ select private.add_bookmark(tests.get_supabase_uid('jo'), null, '2026-11-18 13:30Z') $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', 'a null study can''t be bookmarked');
-- UTC+14: local 19 Nov, so 19 is today and 17 is two days ago.
select lives_ok($$ select private.add_bookmark(tests.get_supabase_uid('kiri'), pg_temp.sid('2026-11-19'), '2026-11-18 13:30Z') $$,
  'UTC+14: kiri can bookmark 19 Nov (her today)');
select throws_ok($$ select private.add_bookmark(tests.get_supabase_uid('kiri'), pg_temp.sid('2026-11-17'), '2026-11-18 13:30Z') $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', 'UTC+14: 17 Nov is outside kiri''s window');
-- UTC-10 at 08:00Z: local 17 Nov 22:00, so the window is 16–18.
select lives_ok($$ select private.add_bookmark(tests.get_supabase_uid('hana'), pg_temp.sid('2026-11-16'), '2026-11-18 08:00Z') $$,
  'UTC-10: hana can bookmark 16 Nov (her yesterday)');
select throws_ok($$ select private.add_bookmark(tests.get_supabase_uid('hana'), pg_temp.sid('2026-11-19'), '2026-11-18 08:00Z') $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', 'UTC-10: 19 Nov is outside hana''s window');
select throws_ok($$ select private.add_bookmark(null, pg_temp.sid('2026-11-18'), '2026-11-18 13:30Z') $$,
  'P0001', 'NOT_ALLOWED', 'a null user is refused');

-- Journal entries: create -----------------------------------------------------------------
create temp table entries (name text primary key, id uuid);
grant select on entries to authenticated;

insert into entries values ('jo-unlinked',
  private.create_journal_entry(tests.get_supabase_uid('jo'), 'Thinking about grace.', null, '2026-11-18 09:00Z'));
insert into entries values ('jo-today',
  private.create_journal_entry(tests.get_supabase_uid('jo'), 'Psalm 1 notes', pg_temp.sid('2026-11-18'), '2026-11-18 10:00Z'));
insert into entries values ('kai-yesterday',
  private.create_journal_entry(tests.get_supabase_uid('kai'), 'Kai''s notes', pg_temp.sid('2026-11-17'), '2026-11-18 11:00Z'));
select isnt((select id from entries where name = 'jo-unlinked'), null, 'an unlinked entry is created and its id returned');
select is((select study_id from public.journal_entries where id = (select id from entries where name = 'jo-today')),
  pg_temp.sid('2026-11-18'), 'an entry linked to an accessible study keeps the link');
select is((select created_at from public.journal_entries where id = (select id from entries where name = 'jo-today')),
  '2026-11-18 10:00Z'::timestamptz, 'created_at is the server''s instant');
select is((select updated_at from public.journal_entries where id = (select id from entries where name = 'jo-today')),
  '2026-11-18 10:00Z'::timestamptz, 'updated_at starts equal to created_at');
select throws_ok($$ select private.create_journal_entry(tests.get_supabase_uid('jo'), 'x', pg_temp.sid('2026-11-10'), '2026-11-18 13:30Z') $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', 'an entry can''t be linked to a study the user can''t access');
select throws_ok($$ select private.create_journal_entry(tests.get_supabase_uid('jo'), 'x', gen_random_uuid(), '2026-11-18 13:30Z') $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', 'an entry can''t be linked to a missing study');
select throws_ok($$ select private.create_journal_entry(tests.get_supabase_uid('jo'), '', null, '2026-11-18 13:30Z') $$,
  'P0001', 'INVALID_INPUT', 'an empty entry is refused');
select throws_ok($$ select private.create_journal_entry(tests.get_supabase_uid('jo'), E'  \n\t ', null, '2026-11-18 13:30Z') $$,
  'P0001', 'INVALID_INPUT', 'a whitespace-only entry is refused');
select throws_ok($$ select private.create_journal_entry(tests.get_supabase_uid('jo'), null, null, '2026-11-18 13:30Z') $$,
  'P0001', 'INVALID_INPUT', 'a null entry is refused');
select lives_ok($$ select private.create_journal_entry(tests.get_supabase_uid('jo'), repeat('a', 10000), null, '2026-11-18 13:30Z') $$,
  'exactly 10,000 characters is allowed (R7)');
select throws_ok($$ select private.create_journal_entry(tests.get_supabase_uid('jo'), repeat('a', 10001), null, '2026-11-18 13:30Z') $$,
  'P0001', 'INVALID_INPUT', '10,001 characters is refused (R7)');
select throws_ok($$ insert into public.journal_entries (user_id, body) values (tests.get_supabase_uid('jo'), repeat('é', 10001)) $$,
  '23514', null, 'the table itself refuses more than 10,000 characters');
select throws_ok($$ insert into public.journal_entries (user_id, body) values (tests.get_supabase_uid('jo'), ' ') $$,
  '23514', null, 'the table itself refuses an empty entry');
select throws_ok($$ select private.create_journal_entry(null, 'x', null, '2026-11-18 13:30Z') $$,
  'P0001', 'NOT_ALLOWED', 'a null user is refused');

-- has_interaction now sees bookmarks and linked entries (R2) ------------------------------
select ok(private.has_interaction(tests.get_supabase_uid('jo'), pg_temp.sid('2026-11-18')),
  'a bookmark (and a linked entry) is an interaction');
select ok(private.has_interaction(tests.get_supabase_uid('kai'), pg_temp.sid('2026-11-17')),
  'a linked journal entry is an interaction');
select ok(not private.has_interaction(tests.get_supabase_uid('kai'), pg_temp.sid('2026-11-18')),
  'another user''s bookmark is not kai''s interaction');
select ok(not private.has_interaction(tests.get_supabase_uid('jo'), pg_temp.sid('2026-11-10')),
  'no bookmark or entry → no interaction');

-- Journal entries: update -----------------------------------------------------------------
-- A week later, with the paywall on and no entitlement: jo's 18 Nov study is now old, and only
-- reachable through the entry. R7: entries stay editable at any time.
update public.app_config set value = 'true' where key = 'paywall_enabled';
select lives_ok($$ select private.update_journal_entry(tests.get_supabase_uid('jo'), (select id from entries where name = 'jo-today'),
  'Psalm 1 notes, revisited', pg_temp.sid('2026-11-18'), '2026-11-25 09:00Z') $$,
  'the text of an entry linked to an old study can be edited, keeping the link (paywall on)');
select results_eq(
  $$ select body, study_id, created_at, updated_at from public.journal_entries where id = (select id from entries where name = 'jo-today') $$,
  $$ values ('Psalm 1 notes, revisited'::text, pg_temp.sid('2026-11-18'), '2026-11-18 10:00Z'::timestamptz, '2026-11-25 09:00Z'::timestamptz) $$,
  'the edit saved the text, kept the link and created_at, and moved updated_at');
select throws_ok($$ select private.update_journal_entry(tests.get_supabase_uid('jo'), (select id from entries where name = 'jo-today'),
  'x', pg_temp.sid('2026-11-12'), '2026-11-25 09:00Z') $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', 're-linking to a study the user can''t access is refused');
update public.app_config set value = 'false' where key = 'paywall_enabled';
select lives_ok($$ select private.update_journal_entry(tests.get_supabase_uid('jo'), (select id from entries where name = 'jo-unlinked'),
  'Grace, and Psalm 1', pg_temp.sid('2026-11-17'), '2026-11-18 13:30Z') $$,
  'an unlinked entry can be linked to an accessible study');
select lives_ok($$ select private.update_journal_entry(tests.get_supabase_uid('jo'), (select id from entries where name = 'jo-unlinked'),
  'Grace', null, '2026-11-18 13:40Z') $$,
  'a link can always be removed');
select is((select study_id from public.journal_entries where id = (select id from entries where name = 'jo-unlinked')), null,
  'the link is gone');
select throws_ok($$ select private.update_journal_entry(tests.get_supabase_uid('jo'), (select id from entries where name = 'jo-unlinked'),
  '   ', null, '2026-11-18 13:30Z') $$,
  'P0001', 'INVALID_INPUT', 'an edit can''t empty the entry');
select throws_ok($$ select private.update_journal_entry(tests.get_supabase_uid('jo'), (select id from entries where name = 'jo-unlinked'),
  repeat('a', 10001), null, '2026-11-18 13:30Z') $$,
  'P0001', 'INVALID_INPUT', 'an edit can''t go over 10,000 characters');
select throws_ok($$ select private.update_journal_entry(tests.get_supabase_uid('kai'), (select id from entries where name = 'jo-unlinked'),
  'hijack', null, '2026-11-18 13:30Z') $$,
  'P0001', 'NOT_FOUND', 'another user''s entry is NOT_FOUND (not even its existence leaks)');
select throws_ok($$ select private.update_journal_entry(tests.get_supabase_uid('jo'), gen_random_uuid(), 'x', null, '2026-11-18 13:30Z') $$,
  'P0001', 'NOT_FOUND', 'a missing entry is NOT_FOUND');
select is((select body from public.journal_entries where id = (select id from entries where name = 'jo-unlinked')), 'Grace',
  'the refused edits changed nothing');

-- RLS: owner-only reads; deletes of your own rows only; no direct writes ------------------
select tests.authenticate_as('kai');
select is((select count(*)::int from public.bookmarks), 0, 'kai sees no bookmarks (he has none; jo''s are hidden)');
select is((select count(*)::int from public.journal_entries), 1, 'kai sees only his own journal entry');
select is((select count(*)::int from public.journal_entries where user_id = tests.get_supabase_uid('jo')), 0,
  'kai sees none of jo''s entries');
select is_empty($$ delete from public.journal_entries where id = (select id from entries where name = 'jo-today') returning id $$,
  'kai can''t delete jo''s entry (0 rows)');
select is_empty($$ delete from public.bookmarks where user_id = tests.get_supabase_uid('jo') returning study_id $$,
  'kai can''t delete jo''s bookmark (0 rows)');
select throws_ok($$ insert into public.bookmarks (user_id, study_id) values (tests.get_supabase_uid('kai'), (select id from entries limit 1)) $$,
  '42501', null, 'no direct bookmark inserts (they go through add_bookmark)');
select throws_ok($$ insert into public.journal_entries (user_id, body) values (tests.get_supabase_uid('kai'), 'x') $$,
  '42501', null, 'no direct journal inserts (they go through create_journal_entry)');
select throws_ok($$ update public.journal_entries set body = 'x' $$,
  '42501', null, 'no direct journal updates (they go through update_journal_entry)');
select throws_ok($$ select private.add_bookmark(tests.get_supabase_uid('jo'), gen_random_uuid(), now()) $$,
  'P0001', 'NOT_ALLOWED', 'kai can''t add a bookmark for jo');
select throws_ok($$ select private.create_journal_entry(tests.get_supabase_uid('jo'), 'x', null, now()) $$,
  'P0001', 'NOT_ALLOWED', 'kai can''t write in jo''s journal');
select throws_ok($$ select private.update_journal_entry(tests.get_supabase_uid('jo'), gen_random_uuid(), 'x', null, now()) $$,
  'P0001', 'NOT_ALLOWED', 'kai can''t edit as jo');

select tests.authenticate_as('jo');
select is((select count(*)::int from public.journal_entries), 3, 'jo sees her three entries');
select is((select count(*)::int from public.bookmarks), 1, 'jo sees her bookmark');
select isnt_empty($$ delete from public.bookmarks where study_id = (select id from study_ids where study_date = '2026-11-18') returning study_id $$,
  'jo can remove her own bookmark');
select isnt_empty($$ delete from public.journal_entries where body = repeat('a', 10000) returning id $$,
  'jo can delete her own entry');
select tests.clear_authentication();
reset role; -- back to the server (clear_authentication leaves anon)
select is((select count(*)::int from public.journal_entries where user_id = tests.get_supabase_uid('jo')), 2,
  'jo''s other entries are untouched; kai''s delete attempt removed nothing');

set local role anon;
select throws_ok($$ select count(*) from public.bookmarks $$, '42501', null, 'anon can''t read bookmarks');
select throws_ok($$ select count(*) from public.journal_entries $$, '42501', null, 'anon can''t read journal entries');
select throws_ok($$ select public.add_bookmark(gen_random_uuid()) $$, '42501', null, 'anon can''t call add_bookmark');
select throws_ok($$ select public.create_journal_entry('x', null) $$, '42501', null, 'anon can''t call create_journal_entry');
reset role;

-- Public wrappers, with the real clock: a study dated today and one about eight years ago (far from
-- the fixed November 2026 dates above: at today − 30 it once landed on 17 November, 2026-12-17) ---
-- Users can't read studies, so the ids reach them through a temp table.
insert into public.studies (study_date, title, express_url, is_published) values
  (current_date, 'Real today', 'https://new.express.adobe.com/webpage/realtoday', true),
  (current_date - 3000, 'Real old', 'https://new.express.adobe.com/webpage/realold', true)
  on conflict (study_date) where special_label is null do nothing;
create temp table real_ids as
  select (select id from public.studies where study_date = current_date and special_label is null) as today,
         (select id from public.studies where study_date = current_date - 3000) as old;
grant select on real_ids to authenticated;

select tests.authenticate_as('kai');
select lives_ok($$ select public.add_bookmark((select today from real_ids)) $$, 'public.add_bookmark works for today''s study');
select throws_ok($$ select public.add_bookmark((select old from real_ids)) $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', 'public.add_bookmark refuses an old study');
select lives_ok($$ select public.create_journal_entry('Today''s thoughts', (select today from real_ids)) $$,
  'public.create_journal_entry works');
select lives_ok($$ select public.update_journal_entry(
    (select id from public.journal_entries where body = 'Today''s thoughts'), 'Edited', null) $$,
  'public.update_journal_entry works');
select tests.clear_authentication();
reset role; -- back to the server (clear_authentication leaves anon)

-- Deleting a study: bookmarks go, journal text stays with the link cleared ----------------
delete from public.studies where id = pg_temp.sid('2026-11-17');
select results_eq(
  $$ select body, study_id from public.journal_entries where id = (select id from entries where name = 'kai-yesterday') $$,
  $$ values ('Kai''s notes'::text, null::uuid) $$,
  'a deleted study leaves the journal entry and its text, only unlinked');

select * from finish();
rollback;
