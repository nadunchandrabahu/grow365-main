-- list_journal_entries (SPEC §6; task 3.2): the caller's own entries, newest first, with the
-- linked study's title and date (users can't read studies themselves). Keyset paging on
-- (created_at, id); one entry by id for the editor.
begin;
select plan(17);

delete from public.studies;
insert into public.studies (study_date, title, express_url, is_published) values
  ('2026-11-17', 'Yesterday''s study', 'https://new.express.adobe.com/webpage/l1117', true),
  ('2026-11-18', 'Walking in the Light', 'https://new.express.adobe.com/webpage/l1118', true);

select tests.create_grow365_user('lena', 'Lena', 'UTC');
select tests.create_grow365_user('mo', 'Mo', 'UTC');

-- Lena: three entries at known instants (the middle one linked), Mo: one.
insert into public.journal_entries (id, user_id, study_id, body, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000000e1', tests.get_supabase_uid('lena'), null, 'First thoughts', '2026-11-16 08:00Z', '2026-11-16 08:00Z'),
  ('00000000-0000-4000-8000-0000000000e2', tests.get_supabase_uid('lena'),
     (select id from public.studies where study_date = '2026-11-18'), 'On the light', '2026-11-18 09:00Z', '2026-11-18 10:00Z'),
  ('00000000-0000-4000-8000-0000000000e3', tests.get_supabase_uid('lena'), null, 'Evening prayer', '2026-11-18 20:00Z', '2026-11-18 20:00Z'),
  ('00000000-0000-4000-8000-0000000000f1', tests.get_supabase_uid('mo'), null, 'Mo''s entry', '2026-11-18 12:00Z', '2026-11-18 12:00Z');

select has_function('public', 'list_journal_entries', array['uuid', 'timestamp with time zone', 'uuid', 'integer'],
  'public.list_journal_entries(entry, before_created_at, before_id, limit) exists');
select is((select prosecdef from pg_proc where oid = 'public.list_journal_entries(uuid, timestamptz, uuid, integer)'::regprocedure),
  false, 'the public wrapper is SECURITY INVOKER');

-- As the server, for lena ---------------------------------------------------------------
select results_eq(
  $$ select id, body, study_title, study_date from private.list_journal_entries(tests.get_supabase_uid('lena'), null, null, null, null) $$,
  $$ values ('00000000-0000-4000-8000-0000000000e3'::uuid, 'Evening prayer'::text, null::text, null::date),
            ('00000000-0000-4000-8000-0000000000e2'::uuid, 'On the light', 'Walking in the Light', '2026-11-18'::date),
            ('00000000-0000-4000-8000-0000000000e1'::uuid, 'First thoughts', null, null) $$,
  'lena''s entries, newest first, with the linked study''s title and date');
select results_eq(
  $$ select created_at, updated_at, study_id from private.list_journal_entries(tests.get_supabase_uid('lena'), '00000000-0000-4000-8000-0000000000e2', null, null, null) $$,
  $$ values ('2026-11-18 09:00Z'::timestamptz, '2026-11-18 10:00Z'::timestamptz, (select id from public.studies where study_date = '2026-11-18')) $$,
  'one entry by id, with its times and link');
select results_eq(
  $$ select id from private.list_journal_entries(tests.get_supabase_uid('lena'), null, null, null, 2) $$,
  $$ values ('00000000-0000-4000-8000-0000000000e3'::uuid), ('00000000-0000-4000-8000-0000000000e2'::uuid) $$,
  'a page of 2');
select results_eq(
  $$ select id from private.list_journal_entries(tests.get_supabase_uid('lena'), null, '2026-11-18 09:00Z', '00000000-0000-4000-8000-0000000000e2', 2) $$,
  $$ values ('00000000-0000-4000-8000-0000000000e1'::uuid) $$,
  'the next page starts after the last row seen');
-- Two entries at the same instant still page cleanly (the id breaks the tie).
insert into public.journal_entries (id, user_id, body, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000000e0', tests.get_supabase_uid('lena'), 'Same instant', '2026-11-16 08:00Z', '2026-11-16 08:00Z');
select results_eq(
  $$ select id from private.list_journal_entries(tests.get_supabase_uid('lena'), null, '2026-11-16 08:00Z', '00000000-0000-4000-8000-0000000000e1', 10) $$,
  $$ values ('00000000-0000-4000-8000-0000000000e0'::uuid) $$,
  'an entry with the same created_at as the cursor isn''t skipped');
select is((select count(*)::int from private.list_journal_entries(tests.get_supabase_uid('lena'), null, null, null, 0)), 1,
  'a limit below 1 still returns one row');
select is((select count(*)::int from private.list_journal_entries(tests.get_supabase_uid('lena'), null, null, null, 1000)), 4,
  'a large limit is accepted (capped at 100)');
select is_empty(
  $$ select * from private.list_journal_entries(tests.get_supabase_uid('lena'), '00000000-0000-4000-8000-0000000000f1', null, null, null) $$,
  'another user''s entry id returns nothing');
select results_eq(
  $$ select id from private.list_journal_entries(tests.get_supabase_uid('mo'), null, null, null, null) $$,
  $$ values ('00000000-0000-4000-8000-0000000000f1'::uuid) $$,
  'mo sees only his own entry');
select throws_ok($$ select * from private.list_journal_entries(null, null, null, null, null) $$,
  'P0001', 'NOT_ALLOWED', 'a null user is refused');

-- As clients ----------------------------------------------------------------------------
select tests.authenticate_as('mo');
select results_eq($$ select id from public.list_journal_entries() $$,
  $$ values ('00000000-0000-4000-8000-0000000000f1'::uuid) $$,
  'public.list_journal_entries returns the caller''s own entries');
select is_empty($$ select * from public.list_journal_entries('00000000-0000-4000-8000-0000000000e2') $$,
  'asking for someone else''s entry returns nothing');
select throws_ok($$ select * from private.list_journal_entries(tests.get_supabase_uid('lena'), null, null, null, null) $$,
  'P0001', 'NOT_ALLOWED', 'mo can''t list lena''s entries through the private body');
select tests.clear_authentication();

set local role anon;
select throws_ok($$ select * from public.list_journal_entries() $$, '42501', null, 'anon can''t list journal entries');
select throws_ok($$ select * from private.list_journal_entries(gen_random_uuid(), null, null, null, null) $$,
  '42501', null, 'anon can''t call the private body');
reset role;

select * from finish();
rollback;
