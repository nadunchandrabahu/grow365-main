-- The access rule (SPEC R1, R2, §10.2; task 2.1).
-- private.access_decision holds the whole rule; can_access_study feeds it real facts. Every
-- combination is tested here. The §10.2 rows with real bookmarks and journal entries were added
-- in 3.1; group posts come with 4.1 and entitlements with 7.3.
begin;
select plan(38);

-- access_decision(in_window, has_interaction, paywall_enabled, has_entitlement) ----------------
select results_eq(
  $$ select w, i, p, e, private.access_decision(w, i, p, e)
       from (values (false), (true)) a(w), (values (false), (true)) b(i),
            (values (false), (true)) c(p), (values (false), (true)) d(e)
      order by w, i, p, e $$,
  $$ values
     -- out of window: needs an interaction, and (paywall off or an entitlement)
     (false, false, false, false, false), (false, false, false, true, false),
     (false, false, true,  false, false), (false, false, true,  true, false),
     (false, true,  false, false, true),  (false, true,  false, true, true),
     (false, true,  true,  false, false), (false, true,  true,  true, true),
     -- in window: always accessible, paywall or not
     (true,  false, false, false, true),  (true,  false, false, true, true),
     (true,  false, true,  false, true),  (true,  false, true,  true, true),
     (true,  true,  false, false, true),  (true,  true,  false, true, true),
     (true,  true,  true,  false, true),  (true,  true,  true,  true, true) $$,
  'access_decision: all 16 combinations follow R1 and R2'
);

-- Named §10.2 rows through the decision ------------------------------------------------------
select ok(not private.access_decision(false, false, false, false), '10.2 no interaction → not accessible');
select ok(private.access_decision(false, true, false, false), '10.2 interaction, paywall off → accessible');
select ok(not private.access_decision(false, true, true, false), '10.2 interaction, paywall on, no entitlement → not accessible');
select ok(private.access_decision(false, true, true, true), '10.2 interaction, paywall on, active entitlement → accessible');
select ok(private.access_decision(true, false, true, false), '10.2 paywall on, study in window, no entitlement → accessible');

-- This file owns its studies: clear the local seed (rolled back at the end).
delete from public.studies;

-- The inputs that don't exist yet -----------------------------------------------------------
select tests.create_grow365_user('dana', 'Dana', 'UTC');
insert into public.studies (study_date, title, express_url) values
  ('2026-11-10', 'Old study', 'https://new.express.adobe.com/webpage/old'),
  ('2026-11-18', 'Today', 'https://new.express.adobe.com/webpage/today');

select ok(not private.has_interaction(tests.get_supabase_uid('dana'),
  (select id from public.studies where study_date = '2026-11-10')),
  'has_interaction is false with no bookmark or linked journal entry');
select ok(not private.has_active_entitlement(tests.get_supabase_uid('dana'), now()),
  'has_active_entitlement is false until Phase 7');
select ok(not private.paywall_enabled(), 'the paywall is off (app_config)');

-- can_access_study with the real inputs, paywall off and on ----------------------------------
select ok(private.can_access_study(tests.get_supabase_uid('dana'),
  (select id from public.studies where study_date = '2026-11-18'), '2026-11-18 12:00+00'),
  'today''s study is accessible');
select ok(not private.can_access_study(tests.get_supabase_uid('dana'),
  (select id from public.studies where study_date = '2026-11-10'), '2026-11-18 12:00+00'),
  '10.2 an old study with no interaction is not accessible');
select ok(not private.can_access_study(tests.get_supabase_uid('dana'), gen_random_uuid(), '2026-11-18 12:00+00'),
  'a study that doesn''t exist is not accessible');

update public.app_config set value = 'true' where key = 'paywall_enabled';
select ok(private.paywall_enabled(), 'the paywall can be switched on (future rule works today)');
select ok(private.can_access_study(tests.get_supabase_uid('dana'),
  (select id from public.studies where study_date = '2026-11-18'), '2026-11-18 12:00+00'),
  '10.2 paywall on: a study in the window is still accessible without an entitlement');
select ok(not private.can_access_study(tests.get_supabase_uid('dana'),
  (select id from public.studies where study_date = '2026-11-10'), '2026-11-18 12:00+00'),
  '10.2 paywall on: an old study is not accessible');
update public.app_config set value = 'false' where key = 'paywall_enabled';

-- §10.2 rows with real bookmarks and journal entries (task 3.1) ------------------------------
-- An interaction can only be made while the study is accessible, so the old study S (10 Nov) is
-- bookmarked "on 10 Nov", when it was today, and checked at T (18 Nov).
select tests.create_grow365_user('eli', 'Eli', 'UTC');
select throws_ok($$ select private.add_bookmark(tests.get_supabase_uid('dana'),
    (select id from public.studies where study_date = '2026-11-10'), '2026-11-18 12:00+00') $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', '10.2 U tries to bookmark S without access → rejected');
select private.add_bookmark(tests.get_supabase_uid('dana'),
  (select id from public.studies where study_date = '2026-11-10'), '2026-11-10 12:00+00');
select ok(private.can_access_study(tests.get_supabase_uid('dana'),
  (select id from public.studies where study_date = '2026-11-10'), '2026-11-18 12:00+00'),
  '10.2 U bookmarked S, paywall off → accessible');
select ok(not private.can_access_study(tests.get_supabase_uid('eli'),
  (select id from public.studies where study_date = '2026-11-10'), '2026-11-18 12:00+00'),
  '10.2 another user bookmarked S → U: not accessible');
update public.app_config set value = 'true' where key = 'paywall_enabled';
select ok(not private.can_access_study(tests.get_supabase_uid('dana'),
  (select id from public.studies where study_date = '2026-11-10'), '2026-11-18 12:00+00'),
  '10.2 U bookmarked S, paywall on, no entitlement → not accessible');
update public.app_config set value = 'false' where key = 'paywall_enabled';
select private.create_journal_entry(tests.get_supabase_uid('eli'), 'On Psalm 1',
  (select id from public.studies where study_date = '2026-11-10'), '2026-11-10 12:00+00');
select ok(private.can_access_study(tests.get_supabase_uid('eli'),
  (select id from public.studies where study_date = '2026-11-10'), '2026-11-18 12:00+00'),
  '10.2 U has a journal entry linked to S, paywall off → accessible');
delete from public.bookmarks where user_id = tests.get_supabase_uid('dana');
select ok(not private.can_access_study(tests.get_supabase_uid('dana'),
  (select id from public.studies where study_date = '2026-11-10'), '2026-11-18 12:00+00'),
  '10.2 U deletes the only bookmark on S → not accessible again');
update public.journal_entries set study_id = null where user_id = tests.get_supabase_uid('eli');
select ok(not private.can_access_study(tests.get_supabase_uid('eli'),
  (select id from public.studies where study_date = '2026-11-10'), '2026-11-18 12:00+00'),
  'unlinking the only journal entry → not accessible again');
select ok(private.can_access_study(tests.get_supabase_uid('dana'),
  (select id from public.studies where study_date = '2026-11-18'), '2026-11-18 12:00+00'),
  'today''s study stays accessible without any interaction');

-- §10.2 rows with real group posts (task 4.1). Gwen asks about S in her group on 10 Nov.
select tests.create_grow365_user('gwen', 'Gwen', 'UTC');
create temp table gwen_posts as
  select private.create_group(tests.get_supabase_uid('gwen'), 'Psalm readers', '', null, '2026-11-10 12:00+00') as group_id;
select private.join_group(tests.get_supabase_uid('eli'), (select group_id from gwen_posts), null, '2026-11-10 12:00+00');
alter table gwen_posts add column unlinked uuid, add column question uuid, add column eli_message uuid;
update gwen_posts set
  unlinked = private.create_group_post(tests.get_supabase_uid('gwen'), group_id, 'message', 'Morning!', null, null, '2026-11-10 12:00+00');
select ok(not private.can_access_study(tests.get_supabase_uid('gwen'),
  (select id from public.studies where study_date = '2026-11-10'), '2026-11-18 12:00+00'),
  'a group post with no study link is not an interaction with S');
update gwen_posts set
  question = private.create_group_post(tests.get_supabase_uid('gwen'), group_id, 'question', 'What is "the law"?',
    (select id from public.studies where study_date = '2026-11-10'), null, '2026-11-10 12:05+00');
select ok(private.can_access_study(tests.get_supabase_uid('gwen'),
  (select id from public.studies where study_date = '2026-11-10'), '2026-11-18 12:00+00'),
  '10.2 U authored a group question linked to S, paywall off → accessible');
select ok(not private.can_access_study(tests.get_supabase_uid('eli'),
  (select id from public.studies where study_date = '2026-11-10'), '2026-11-18 12:00+00'),
  'another member''s question about S gives eli no access');
update public.app_config set value = 'true' where key = 'paywall_enabled';
select ok(not private.can_access_study(tests.get_supabase_uid('gwen'),
  (select id from public.studies where study_date = '2026-11-10'), '2026-11-18 12:00+00'),
  'U authored a group question linked to S, paywall on, no entitlement → not accessible');
update public.app_config set value = 'false' where key = 'paywall_enabled';
update gwen_posts set
  eli_message = private.create_group_post(tests.get_supabase_uid('eli'), group_id, 'message', 'Psalm 1 again',
    (select id from public.studies where study_date = '2026-11-10'), (select question from gwen_posts), '2026-11-10 13:00+00');
update public.profiles set is_moderator = true where id = tests.get_supabase_uid('dana');
select private.hide_post(tests.get_supabase_uid('dana'), (select eli_message from gwen_posts), '2026-11-11 12:00+00');
select ok(not private.can_access_study(tests.get_supabase_uid('eli'),
  (select id from public.studies where study_date = '2026-11-10'), '2026-11-18 12:00+00'),
  'a reply linked to S that a moderator hid is no longer an interaction');
select private.delete_group_post(tests.get_supabase_uid('gwen'), (select question from gwen_posts), '2026-11-12 12:00+00');
select ok(not private.can_access_study(tests.get_supabase_uid('gwen'),
  (select id from public.studies where study_date = '2026-11-10'), '2026-11-18 12:00+00'),
  'U deletes the only post linked to S → not accessible again');

-- Function properties ----------------------------------------------------------------------
select is_definer('private', 'can_access_study', array['uuid', 'uuid', 'timestamp with time zone'],
  'can_access_study is SECURITY DEFINER (reads tables the caller can''t)');
select is_definer('private', 'local_date', array['uuid', 'timestamp with time zone'],
  'local_date is SECURITY DEFINER');
select isnt_definer('private', 'access_decision', array['boolean', 'boolean', 'boolean', 'boolean'],
  'access_decision is a pure function');
select volatility_is('private', 'access_decision', array['boolean', 'boolean', 'boolean', 'boolean'],
  'immutable', 'access_decision is immutable');

-- Nobody but the server calls these --------------------------------------------------------
select tests.authenticate_as('dana');
select throws_ok($$ select private.access_decision(true, true, true, true) $$, '42501', null,
  'a signed-in user cannot call access_decision');
select throws_ok($$ select private.local_date(gen_random_uuid(), now()) $$, '42501', null,
  'a signed-in user cannot call local_date');
select throws_ok($$ select private.has_interaction(gen_random_uuid(), gen_random_uuid()) $$, '42501', null,
  'a signed-in user cannot call has_interaction');
select throws_ok($$ select private.paywall_enabled() $$, '42501', null,
  'a signed-in user cannot call paywall_enabled');
select throws_ok($$ select private.has_active_entitlement(gen_random_uuid(), now()) $$, '42501', null,
  'a signed-in user cannot call has_active_entitlement');
select tests.clear_authentication();

select * from finish();
rollback;
