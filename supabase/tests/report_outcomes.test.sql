-- Your reports, Blocked people and moderators' reasons (SPEC R6, §5, §6, §10.4a; task 6.1ab):
-- my_reports (each state and outcome, only the caller's), mark_reports_seen, my_blocked_people,
-- the push call when reports are decided (one per decision, ids only), and the report_updates
-- switch. Bodies run as the server at fixed times; Vault changes roll back with everything else.
begin;
select plan(39);

delete from public.reports;
delete from vault.secrets where name in ('notify_group_post_url', 'notify_group_post_secret');

select tests.create_grow365_user('ria', 'Ria', 'UTC');
select tests.create_grow365_user('sam', 'Sam', 'UTC');
select tests.create_grow365_user('tia', 'Tia', 'UTC');
select tests.create_grow365_user('ugo', 'Ugo', 'UTC');
select tests.create_grow365_user('mod', 'Mod', 'UTC');
update public.profiles set is_moderator = true where id = tests.get_supabase_uid('mod');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create temp table x (name text primary key, id uuid);
grant select on x to authenticated, anon;
create function pg_temp.x(p_name text) returns uuid language sql stable as $$ select id from x where name = p_name $$;
create function pg_temp.queued() returns bigint language sql stable as $$
  select count(*) from net.http_request_queue;
$$;

insert into x values ('g', private.create_group(pg_temp.u('tia'), 'Psalms Group', '', null, '2026-11-18 08:00Z'));
select private.join_group(pg_temp.u('ria'), pg_temp.x('g'), null, '2026-11-18 08:01Z');
select private.join_group(pg_temp.u('sam'), pg_temp.x('g'), null, '2026-11-18 08:02Z');
select private.join_group(pg_temp.u('ugo'), pg_temp.x('g'), null, '2026-11-18 08:03Z');
insert into x values ('p-hide', private.create_group_post(pg_temp.u('sam'), pg_temp.x('g'), 'message', 'Rude words.', null, null, '2026-11-18 09:00Z'));
insert into x values ('p-keep', private.create_group_post(pg_temp.u('sam'), pg_temp.x('g'), 'message', 'A sharp opinion.', null, null, '2026-11-18 09:01Z'));
insert into x values ('p-del', private.create_group_post(pg_temp.u('sam'), pg_temp.x('g'), 'message', 'Gone soon.', null, null, '2026-11-18 09:02Z'));
insert into x values ('p-adm', private.create_group_post(pg_temp.u('sam'), pg_temp.x('g'), 'message', 'The owner deletes this.', null, null, '2026-11-18 09:03Z'));
insert into x values ('p-open', private.create_group_post(pg_temp.u('sam'), pg_temp.x('g'), 'message', 'Still up.', null, null, '2026-11-18 09:04Z'));

-- Ria reports five posts and Sam; Ugo reports two of the same posts.
insert into x values ('r-hide', private.report_content(pg_temp.u('ria'), 'post', pg_temp.x('p-hide'), 'Rude', '2026-11-18 10:00Z'));
insert into x values ('r-keep', private.report_content(pg_temp.u('ria'), 'post', pg_temp.x('p-keep'), 'Mean', '2026-11-18 10:01Z'));
insert into x values ('r-del', private.report_content(pg_temp.u('ria'), 'post', pg_temp.x('p-del'), 'Spam', '2026-11-18 10:02Z'));
insert into x values ('r-adm', private.report_content(pg_temp.u('ria'), 'post', pg_temp.x('p-adm'), 'Off topic', '2026-11-18 10:03Z'));
insert into x values ('r-open', private.report_content(pg_temp.u('ria'), 'post', pg_temp.x('p-open'), 'Odd', '2026-11-18 10:04Z'));
insert into x values ('r-user', private.report_content(pg_temp.u('ria'), 'user', pg_temp.u('sam'), 'Pesters me', '2026-11-18 10:05Z'));
insert into x values ('u-hide', private.report_content(pg_temp.u('ugo'), 'post', pg_temp.x('p-hide'), 'Also rude', '2026-11-18 10:06Z'));
insert into x values ('u-keep', private.report_content(pg_temp.u('ugo'), 'post', pg_temp.x('p-keep'), 'Also mean', '2026-11-18 10:07Z'));

-- The push switch ---------------------------------------------------------------------------------
select col_default_is('public', 'notification_prefs', 'report_updates', 'true',
  'report updates are on by default');
select tests.authenticate_as('ria');
select lives_ok($$ insert into public.notification_prefs (user_id, report_updates) values ((select auth.uid()), false) $$,
  'a user turns report updates off on her own row');
select lives_ok($$ update public.notification_prefs set report_updates = true where user_id = (select auth.uid()) $$,
  'and back on');
select tests.clear_authentication();
reset role;

-- Deciding tells the reporters: one call per decision, ids only ---------------------------------------
create temp table q (n bigint);
insert into q select pg_temp.queued();
select private.resolve_report(pg_temp.u('mod'), pg_temp.x('r-open'), 'actioned', null, '2026-11-18 10:30Z');
select is(pg_temp.queued(), (select n from q), 'without the Vault values a decision sends nothing (and still works)');
update public.reports set status = 'open', outcome = null, resolved_by = null, resolved_at = null
 where id = pg_temp.x('r-open');

select vault.create_secret('http://push.test/functions/v1/notify-group-post', 'notify_group_post_url');
select vault.create_secret('test-push-secret', 'notify_group_post_secret');
delete from q; insert into q select pg_temp.queued();
select is(private.resolve_report(pg_temp.u('mod'), pg_temp.x('u-hide'), 'hide_post', 'Thank you for telling us.', '2026-11-18 11:00Z'), 2,
  '10.4a removing a post settles both people''s reports about it');
select is(pg_temp.queued(), (select n from q) + 1, '10.4a one decision queues one call');
select is(
  (select convert_from(body, 'utf8')::jsonb from net.http_request_queue order by id desc limit 1),
  pg_catalog.jsonb_build_object('report_ids', (select jsonb_agg(id order by id) from public.reports
                                               where id in (pg_temp.x('r-hide'), pg_temp.x('u-hide')))),
  'the call carries only the decided reports'' ids');
select is(
  (select url from net.http_request_queue order by id desc limit 1),
  'http://push.test/functions/v1/notify-group-post', 'to notify-group-post''s address in Vault');

delete from q; insert into q select pg_temp.queued();
select is(private.resolve_report(pg_temp.u('mod'), pg_temp.x('r-keep'), 'dismiss', 'It''s an opinion, not an attack.', '2026-11-18 11:01Z'), 2,
  '10.4a keeping a post up settles every report about it, with the reason');
select results_eq(
  $$ select reporter_id, outcome, outcome_note from public.reports where target_id = pg_temp.x('p-keep') order by created_at $$,
  $$ values (pg_temp.u('ria'), 'kept'::text, 'It''s an opinion, not an attack.'::text),
            (pg_temp.u('ugo'), 'kept', 'It''s an opinion, not an attack.') $$,
  'both reporters get the same reason');
select is(pg_temp.queued(), (select n from q) + 1, 'and one call');

-- The author deletes one post; the owner deletes another (R6 placeholder); then decisions.
select private.delete_group_post(pg_temp.u('sam'), pg_temp.x('p-del'), '2026-11-18 11:02Z');
select private.delete_group_post(pg_temp.u('tia'), pg_temp.x('p-adm'), '2026-11-18 11:03Z');
select private.resolve_report(pg_temp.u('mod'), pg_temp.x('r-user'), 'actioned', 'We spoke to them.', '2026-11-18 11:04Z');

-- my_reports -------------------------------------------------------------------------------------------
-- Open first (newest first), then decided (latest decision first). A post its author deleted, or
-- one an owner deleted (R6 placeholder), shows no words; a post a moderator removed still does.
select results_eq(
  $$ select id, target_type, target_state, target_text, group_name, reason, status, outcome, outcome_note, is_new
       from private.my_reports(pg_temp.u('ria')) $$,
  $$ values
       (pg_temp.x('r-open'), 'post'::text, 'shown'::text, 'Still up.'::text, 'Psalms Group'::text, 'Odd'::text, 'open'::text, null::text, null::text, false),
       (pg_temp.x('r-adm'), 'post', 'removed', null, 'Psalms Group', 'Off topic', 'open', null, null, false),
       (pg_temp.x('r-del'), 'post', 'deleted', null, 'Psalms Group', 'Spam', 'open', null, null, false),
       (pg_temp.x('r-user'), 'user', 'shown', 'Sam', null, 'Pesters me', 'actioned', 'action_taken', 'We spoke to them.', true),
       (pg_temp.x('r-keep'), 'post', 'shown', 'A sharp opinion.', 'Psalms Group', 'Mean', 'dismissed', 'kept', 'It''s an opinion, not an attack.', true),
       (pg_temp.x('r-hide'), 'post', 'hidden', 'Rude words.', 'Psalms Group', 'Rude', 'actioned', 'removed', 'Thank you for telling us.', true) $$,
  '10.4a my_reports: every report of hers, its state, the outcome and the moderator''s note, new ones marked');
select is((select count(*)::int from private.my_reports(pg_temp.u('ugo'))), 2,
  '10.4a another reporter sees only his own two');
select is((select count(*)::int from private.my_reports(pg_temp.u('sam'))), 0,
  '10.4a the person reported sees nothing about the reports');
select tests.authenticate_as('ria');
select is((select count(*)::int from public.my_reports()), 6, 'the public wrapper lists the caller''s reports');
select throws_ok($$ select * from private.my_reports(tests.get_supabase_uid('ugo')) $$, 'P0001', 'NOT_ALLOWED',
  '10.4a she can''t list someone else''s reports');
select tests.clear_authentication();
reset role;
set local role anon;
select throws_ok($$ select * from public.my_reports() $$, '42501', null, 'anon can''t list reports');
select throws_ok($$ select public.mark_reports_seen() $$, '42501', null, 'anon can''t mark reports seen');
select throws_ok($$ select * from public.my_blocked_people() $$, '42501', null, 'anon can''t list blocks');
reset role;

-- mark_reports_seen ------------------------------------------------------------------------------------
delete from q; insert into q select pg_temp.queued();
select is(private.mark_reports_seen(pg_temp.u('ria'), '2026-11-18 12:00Z'), 3, 'opening Your reports marks her three decisions seen');
select is((select count(*)::int from private.my_reports(pg_temp.u('ria')) where is_new), 0, 'none is new any more');
select is((select count(*)::int from public.reports where reporter_id = pg_temp.u('ugo') and reporter_seen_at is not null), 0,
  'Ugo''s are still new');
select is(private.mark_reports_seen(pg_temp.u('ria'), '2026-11-18 12:05Z'), 0, 'marking again changes nothing');
select is((select reporter_seen_at from public.reports where id = pg_temp.x('r-hide')), '2026-11-18 12:00Z'::timestamptz,
  'the first time she saw it is kept');
select is(pg_temp.queued(), (select n from q), 'marking seen sends no push');
select tests.authenticate_as('ria');
select throws_ok($$ update public.reports set reporter_seen_at = null where reporter_id = (select auth.uid()) $$,
  '42501', null, 'reports still change only through the RPCs, seen marks included');
select tests.clear_authentication();
reset role;
select throws_ok($$ insert into public.reports (reporter_id, target_type, target_id, reason, status, outcome, resolved_at)
                    values (pg_temp.u('ria'), 'user', pg_temp.u('ugo'), 'x', 'dismissed', 'removed', now()) $$,
  '23514', null, 'a report kept up must say kept (the decision check)');

-- my_blocked_people ------------------------------------------------------------------------------------
insert into public.user_blocks (blocker_id, blocked_id, created_at) values
  (pg_temp.u('ria'), pg_temp.u('sam'), '2026-11-18 12:10Z'),
  (pg_temp.u('ria'), pg_temp.u('tia'), '2026-11-18 12:20Z'),
  (pg_temp.u('ugo'), pg_temp.u('ria'), '2026-11-18 12:30Z');
update public.profiles set avatar_path = id::text || '/a.jpg' where id = pg_temp.u('sam');
select results_eq(
  $$ select person_id, display_name, avatar_path, closed, blocked_at from private.my_blocked_people(pg_temp.u('ria')) $$,
  $$ values (pg_temp.u('tia'), 'Tia'::text, null::text, false, '2026-11-18 12:20Z'::timestamptz),
            (pg_temp.u('sam'), 'Sam', pg_temp.u('sam')::text || '/a.jpg', false, '2026-11-18 12:10Z') $$,
  '10.4a Blocked people: hers, newest first, with name, photo and when');
select tests.authenticate_as('ria');
select is((select count(*)::int from public.my_blocked_people()), 2, 'the public wrapper lists the caller''s blocks');
select throws_ok($$ select * from private.my_blocked_people(tests.get_supabase_uid('ugo')) $$, 'P0001', 'NOT_ALLOWED',
  '10.4a she can''t list someone else''s blocks');
select isnt_empty($$ delete from public.user_blocks where blocked_id = tests.get_supabase_uid('sam') returning blocked_id $$,
  '10.4a she unblocks Sam');
select results_eq($$ select person_id from public.my_blocked_people() $$, $$ values (tests.get_supabase_uid('tia')) $$,
  'and he leaves the list');
select tests.clear_authentication();
reset role;
select tests.authenticate_as('sam');
select is((select count(*)::int from public.my_blocked_people()), 0, 'someone blocked never sees who blocked them');
select tests.clear_authentication();
reset role;

-- A closed account shows as closed (6.1aa) -------------------------------------------------------------
update public.profiles set closed_at = '2026-11-18 13:00Z', delete_after = '2026-12-18 13:00Z'
 where id = pg_temp.u('tia');
select is((select closed from private.my_blocked_people(pg_temp.u('ria'))), true,
  'a blocked person who closed their account is marked closed');

-- The helpers behind the decisions (coverage, 6.1ac follow-up) ------------------------------------------
select trigger_is('public', 'reports', 'reports_notify_reporters', 'private', 'notify_reports_decided',
  'deciding reports calls private.notify_reports_decided');
select ok(not has_function_privilege('authenticated', 'private.settle_reports(uuid, text, uuid, text, text, timestamptz)', 'EXECUTE')
          and not has_function_privilege('anon', 'private.settle_reports(uuid, text, uuid, text, text, timestamptz)', 'EXECUTE'),
  'private.settle_reports is server only (resolve_report calls it)');
select ok(not has_function_privilege('authenticated', 'private.hide_post_with_note(uuid, uuid, text, timestamptz)', 'EXECUTE')
          and not has_function_privilege('anon', 'private.hide_post_with_note(uuid, uuid, text, timestamptz)', 'EXECUTE'),
  'private.hide_post_with_note is server only');
insert into public.user_blocks (blocker_id, blocked_id) values (pg_temp.u('ria'), pg_temp.u('sam'));
select tests.authenticate_as('ria');
select is(private.parent_author_blocked((select id from x where name = 'p-open')), true,
  'private.parent_author_blocked: the post''s author is someone the caller blocked');
select tests.clear_authentication();
reset role;
select tests.authenticate_as('ugo');
select is(private.parent_author_blocked((select id from x where name = 'p-open')), false, 'and not for someone who didn''t block them');
select tests.clear_authentication();
reset role;

select * from finish();
rollback;
