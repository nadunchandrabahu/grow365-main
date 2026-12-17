-- Reports and moderation (SPEC R6, §5, §6, §10.4; task 4.1): report_content for posts, people
-- and groups; who reads reports; the moderator RPCs (list_open_reports, resolve_report,
-- hide_post). Moderators are profiles.is_moderator (set by the ministry in the dashboard).
-- Bodies run as the server at T = 2026-11-18 13:30 UTC.
begin;
select plan(65);

-- Start from no reports: the counts below cover every open report, and the local stack may hold
-- some from Maestro's report flow (task 4.2). Rolled back with everything else at the end.
delete from public.reports;

select tests.create_grow365_user('rae', 'Rae', 'UTC');
select tests.create_grow365_user('sid', 'Sid', 'UTC');
select tests.create_grow365_user('olive', 'Olive', 'UTC');
select tests.create_grow365_user('out', 'Outsider', 'UTC');
select tests.create_grow365_user('mod', 'Mod', 'UTC');
update public.profiles set is_moderator = true where id = tests.get_supabase_uid('mod');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create temp table x (name text primary key, id uuid);
grant select, insert on x to authenticated, anon;
create function pg_temp.x(p_name text) returns uuid language sql stable as $$ select id from x where name = p_name $$;

insert into x values ('g', private.create_group(pg_temp.u('olive'), 'Romans Group', '', null, '2026-11-18 08:00Z'));
select private.join_group(pg_temp.u('rae'), pg_temp.x('g'), null, '2026-11-18 08:01Z');
select private.join_group(pg_temp.u('sid'), pg_temp.x('g'), null, '2026-11-18 08:02Z');
insert into x values ('sid-post', private.create_group_post(pg_temp.u('sid'), pg_temp.x('g'), 'message', 'Something unkind.', null, null, '2026-11-18 09:00Z'));
insert into x values ('sid-post-2', private.create_group_post(pg_temp.u('sid'), pg_temp.x('g'), 'message', 'Something else unkind.', null, null, '2026-11-18 09:01Z'));
insert into x values ('olive-post', private.create_group_post(pg_temp.u('olive'), pg_temp.x('g'), 'message', 'Be kind.', null, null, '2026-11-18 09:02Z'));

-- report_content (R6: on every post, member and group, with a reason) -------------------------
insert into x values ('r-post', private.report_content(pg_temp.u('rae'), 'post', pg_temp.x('sid-post'), '  Unkind words ', '2026-11-18 13:30Z'));
select results_eq(
  $$ select reporter_id, target_type, target_id, reason, status, created_at, resolved_by, resolved_at
       from public.reports where id = pg_temp.x('r-post') $$,
  $$ values (pg_temp.u('rae'), 'post'::text, pg_temp.x('sid-post'), 'Unkind words'::text, 'open'::text,
             '2026-11-18 13:30Z'::timestamptz, null::uuid, null::timestamptz) $$,
  'a member reports a post with a reason; it is open');
select is(private.report_content(pg_temp.u('rae'), 'post', pg_temp.x('sid-post'), 'Again', '2026-11-18 13:31Z'), pg_temp.x('r-post'),
  'reporting it again while it''s open returns the same report');
select is((select count(*)::int from public.reports where reporter_id = pg_temp.u('rae')), 1, 'no duplicate is stored');
insert into x values ('r-user', private.report_content(pg_temp.u('rae'), 'user', pg_temp.u('sid'), 'Harassing me', '2026-11-18 13:32Z'));
insert into x values ('r-group', private.report_content(pg_temp.u('out'), 'group', pg_temp.x('g'), 'Spam group', '2026-11-18 13:33Z'));
insert into x values ('r-post-2', private.report_content(pg_temp.u('rae'), 'post', pg_temp.x('sid-post-2'), 'Also unkind', '2026-11-18 13:34Z'));
insert into x values ('r-post-olive', private.report_content(pg_temp.u('sid'), 'post', pg_temp.x('olive-post'), 'I disagree', '2026-11-18 13:35Z'));
insert into x values ('r-post-2-olive', private.report_content(pg_temp.u('olive'), 'post', pg_temp.x('sid-post-2'), 'Owner agrees', '2026-11-18 13:36Z'));
select is((select count(*)::int from public.reports), 6, 'a person, a group (by a non-member) and more posts are reported');

select throws_ok($$ select private.report_content(pg_temp.u('out'), 'post', pg_temp.x('sid-post'), 'Seen it', '2026-11-18 13:40Z') $$,
  'P0001', 'NOT_FOUND', 'a post in a group the reporter isn''t in can''t be reported (they can''t see it)');
select throws_ok($$ select private.report_content(pg_temp.u('rae'), 'post', gen_random_uuid(), 'Ghost', '2026-11-18 13:40Z') $$,
  'P0001', 'NOT_FOUND', 'a missing post can''t be reported');
select throws_ok($$ select private.report_content(pg_temp.u('rae'), 'user', gen_random_uuid(), 'Ghost', '2026-11-18 13:40Z') $$,
  'P0001', 'NOT_FOUND', 'a missing person can''t be reported');
select throws_ok($$ select private.report_content(pg_temp.u('rae'), 'group', gen_random_uuid(), 'Ghost', '2026-11-18 13:40Z') $$,
  'P0001', 'NOT_FOUND', 'a missing group can''t be reported');
select throws_ok($$ select private.report_content(pg_temp.u('rae'), 'user', pg_temp.u('rae'), 'Me', '2026-11-18 13:40Z') $$,
  'P0001', 'INVALID_INPUT', 'nobody reports themselves');
select throws_ok($$ select private.report_content(pg_temp.u('rae'), 'comment', pg_temp.x('sid-post'), 'Hm', '2026-11-18 13:40Z') $$,
  'P0001', 'INVALID_INPUT', 'only posts, people and groups');
select throws_ok($$ select private.report_content(pg_temp.u('rae'), null, pg_temp.x('sid-post'), 'Hm', '2026-11-18 13:40Z') $$,
  'P0001', 'INVALID_INPUT', 'a missing target type is refused');
select throws_ok($$ select private.report_content(pg_temp.u('rae'), 'post', null, 'Hm', '2026-11-18 13:40Z') $$,
  'P0001', 'INVALID_INPUT', 'a missing target is refused');
select throws_ok($$ select private.report_content(pg_temp.u('rae'), 'user', pg_temp.u('olive'), '   ', '2026-11-18 13:40Z') $$,
  'P0001', 'INVALID_INPUT', 'a blank reason is refused');
select throws_ok($$ select private.report_content(pg_temp.u('rae'), 'user', pg_temp.u('olive'), null, '2026-11-18 13:40Z') $$,
  'P0001', 'INVALID_INPUT', 'a missing reason is refused');
select throws_ok($$ select private.report_content(pg_temp.u('rae'), 'user', pg_temp.u('olive'), repeat('r', 501), '2026-11-18 13:40Z') $$,
  'P0001', 'INVALID_INPUT', 'a 501-character reason is refused');
select lives_ok($$ insert into x values ('r-long', private.report_content(pg_temp.u('rae'), 'user', pg_temp.u('olive'), repeat('r', 500), '2026-11-18 13:40Z')) $$,
  'a 500-character reason is fine');
delete from public.reports where id = pg_temp.x('r-long');
select throws_ok($$ select private.report_content(null, 'user', pg_temp.u('sid'), 'Hm', '2026-11-18 13:40Z') $$,
  'P0001', 'NOT_ALLOWED', 'a null user is refused');

-- Who reads reports (§5: own; moderators all) -----------------------------------------------
select tests.authenticate_as('rae');
select is((select count(*)::int from public.reports), 3, 'rae reads her own three reports');
select throws_ok($$ insert into public.reports (reporter_id, target_type, target_id, reason) values ((select auth.uid()), 'user', tests.get_supabase_uid('sid'), 'Direct') $$,
  '42501', null, 'reports can''t be inserted directly');
select throws_ok($$ select private.report_content(tests.get_supabase_uid('sid'), 'user', tests.get_supabase_uid('olive'), 'As Sid', now()) $$,
  'P0001', 'NOT_ALLOWED', 'she can''t report as someone else');
select lives_ok($$ insert into x select 'r-wrapper', public.report_content('group', (select id from x where name = 'g'), 'Through the wrapper') $$,
  'the public wrapper files a report for the caller');
select ok(not private.is_moderator(), 'the policy helper says rae is not a moderator');
select throws_ok($$ select * from public.list_open_reports() $$, 'P0001', 'NOT_ALLOWED',
  'a non-moderator can''t list open reports');
select tests.clear_authentication();
reset role;

select tests.authenticate_as('sid');
select is((select count(*)::int from public.reports), 1, 'sid reads only the report he filed, not the ones about him');
select tests.clear_authentication();
reset role;

select tests.authenticate_as('mod');
select ok(private.is_moderator(), 'the policy helper says mod is a moderator');
select is((select count(*)::int from public.reports), 7, 'a moderator reads every report');
select throws_ok($$ update public.reports set status = 'dismissed' $$, '42501', null,
  'even a moderator changes reports only through the RPCs');
-- 6.1ab: one row per reported thing (seven open reports about five things).
select is((select count(*)::int from public.list_open_reports()), 5, 'the public wrapper lists the reported things for a moderator');
select tests.clear_authentication();
reset role;

set local role anon;
select throws_ok($$ select count(*) from public.reports $$, '42501', null, 'anon can''t read reports');
select throws_ok($$ select public.report_content('user', (select id from x where name = 'g'), 'Anon') $$, '42501', null,
  'anon can''t report');
reset role;

-- list_open_reports: oldest first, with the reported text -----------------------------------
-- 6.1ab: one row per reported thing, under its oldest open report, with how many people reported
-- it, every reason, and for a post its group and author.
select results_eq(
  $$ select id, target_type, target_text, reason, report_count, reasons, group_name, author_name
       from private.list_open_reports(pg_temp.u('mod')) $$,
  $$ values (pg_temp.x('r-post'), 'post'::text, 'Something unkind.'::text, 'Unkind words'::text, 1,
             array['Unkind words']::text[], 'Romans Group'::text, 'Sid'::text),
            (pg_temp.x('r-user'), 'user', 'Sid', 'Harassing me', 1, array['Harassing me'], null, null),
            (pg_temp.x('r-group'), 'group', 'Romans Group', 'Spam group', 2,
             array['Spam group', 'Through the wrapper'], 'Romans Group', null),
            (pg_temp.x('r-post-2'), 'post', 'Something else unkind.', 'Also unkind', 2,
             array['Also unkind', 'Owner agrees'], 'Romans Group', 'Sid'),
            (pg_temp.x('r-post-olive'), 'post', 'Be kind.', 'I disagree', 1, array['I disagree'],
             'Romans Group', 'Olive') $$,
  'moderators see each reported thing once, oldest first, with its text, context and every reason');
select throws_ok($$ select * from private.list_open_reports(pg_temp.u('olive')) $$, 'P0001', 'NOT_ALLOWED',
  'a group owner is not a moderator');

-- hide_post (10.4 "Moderator hides a post → hidden") -------------------------------------------
select throws_ok($$ select private.hide_post(pg_temp.u('olive'), pg_temp.x('sid-post'), '2026-11-18 14:00Z') $$,
  'P0001', 'NOT_ALLOWED', 'the group owner can''t hide posts (she deletes them instead)');
select throws_ok($$ select private.hide_post(pg_temp.u('mod'), gen_random_uuid(), '2026-11-18 14:00Z') $$,
  'P0001', 'NOT_FOUND', 'hiding a missing post → NOT_FOUND');
select lives_ok($$ select private.hide_post(pg_temp.u('mod'), pg_temp.x('sid-post-2'), '2026-11-18 14:00Z') $$,
  'a moderator hides a post');
select results_eq($$ select hidden_by, hidden_at, deleted_at from public.group_posts where id = pg_temp.x('sid-post-2') $$,
  $$ values (pg_temp.u('mod'), '2026-11-18 14:00Z'::timestamptz, null::timestamptz) $$,
  'the post records who hid it and when');
select tests.authenticate_as('rae');
select is((select count(*)::int from public.group_posts where id = (select id from x where name = 'sid-post-2')), 0,
  '10.4 moderator hides a post → hidden from members');
select tests.clear_authentication();
reset role;
-- 6.1ab (the human's answer): its author still reads it, to see the app's notice.
select tests.authenticate_as('sid');
select is((select count(*)::int from public.group_posts where id = (select id from x where name = 'sid-post-2')), 1,
  '… except its author, who still reads it (the app shows it greyed with the notice)');
select tests.clear_authentication();
reset role;
select results_eq(
  $$ select id, status, outcome, outcome_note, resolved_by, resolved_at from public.reports where target_id = pg_temp.x('sid-post-2') order by created_at $$,
  $$ values (pg_temp.x('r-post-2'), 'actioned'::text, 'removed'::text, null::text, pg_temp.u('mod'), '2026-11-18 14:00Z'::timestamptz),
            (pg_temp.x('r-post-2-olive'), 'actioned', 'removed', null, pg_temp.u('mod'), '2026-11-18 14:00Z') $$,
  'hiding a post settles every open report about it');
select throws_ok($$ select private.edit_group_post(pg_temp.u('sid'), pg_temp.x('sid-post-2'), 'Kind now', '2026-11-18 09:05Z') $$,
  'P0001', 'NOT_FOUND', 'a hidden post can''t be edited');
select throws_ok($$ select private.create_group_post(pg_temp.u('rae'), pg_temp.x('g'), 'message', 'Re', null, pg_temp.x('sid-post-2'), '2026-11-18 14:01Z') $$,
  'P0001', 'NOT_FOUND', 'nobody can reply to a hidden post');

-- resolve_report (6.1ab: with the note the reporters see) ------------------------------------
select throws_ok($$ select private.resolve_report(pg_temp.u('rae'), pg_temp.x('r-post'), 'dismiss', 'Fine', '2026-11-18 14:05Z') $$,
  'P0001', 'NOT_ALLOWED', 'a non-moderator can''t resolve reports');
select throws_ok($$ select private.resolve_report(pg_temp.u('mod'), pg_temp.x('r-post'), 'ban', null, '2026-11-18 14:05Z') $$,
  'P0001', 'INVALID_INPUT', 'only dismiss, hide_post, actioned or remove_group_image');
select throws_ok($$ select private.resolve_report(pg_temp.u('mod'), pg_temp.x('r-post'), null, null, '2026-11-18 14:05Z') $$,
  'P0001', 'INVALID_INPUT', 'a missing action is refused');
select throws_ok($$ select private.resolve_report(pg_temp.u('mod'), pg_temp.x('r-user'), 'hide_post', null, '2026-11-18 14:05Z') $$,
  'P0001', 'INVALID_INPUT', 'hide_post only applies to post reports');
select throws_ok($$ select private.resolve_report(pg_temp.u('mod'), pg_temp.x('r-post-olive'), 'dismiss', null, '2026-11-18 14:06Z') $$,
  'P0001', 'REASON_REQUIRED', '6.1ab: keeping something up without a reason → REASON_REQUIRED');
select throws_ok($$ select private.resolve_report(pg_temp.u('mod'), pg_temp.x('r-post-olive'), 'dismiss', '   ', '2026-11-18 14:06Z') $$,
  'P0001', 'REASON_REQUIRED', '… a blank reason too');
select throws_ok($$ select private.resolve_report(pg_temp.u('mod'), pg_temp.x('r-post-olive'), 'dismiss', repeat('n', 501), '2026-11-18 14:06Z') $$,
  'P0001', 'INVALID_INPUT', 'a 501-character note is refused');
select is(private.resolve_report(pg_temp.u('mod'), pg_temp.x('r-post-olive'), 'dismiss', '  It doesn''t break the guidelines. ', '2026-11-18 14:06Z'), 1,
  'a moderator keeps a post up with a reason');
select results_eq($$ select status, outcome, outcome_note, resolved_by, resolved_at from public.reports where id = pg_temp.x('r-post-olive') $$,
  $$ values ('dismissed'::text, 'kept'::text, 'It doesn''t break the guidelines.'::text, pg_temp.u('mod'), '2026-11-18 14:06Z'::timestamptz) $$,
  'it is dismissed as kept, with the trimmed reason');
select is((select hidden_at from public.group_posts where id = pg_temp.x('olive-post')), null::timestamptz,
  'keeping it leaves the post alone');
select throws_ok($$ select private.resolve_report(pg_temp.u('mod'), pg_temp.x('r-post-olive'), 'actioned', null, '2026-11-18 14:07Z') $$,
  'P0001', 'NOT_FOUND', 'a resolved report can''t be resolved again');
select throws_ok($$ select private.resolve_report(pg_temp.u('mod'), gen_random_uuid(), 'dismiss', 'Fine', '2026-11-18 14:07Z') $$,
  'P0001', 'NOT_FOUND', 'a missing report → NOT_FOUND');
select lives_ok($$ select private.resolve_report(pg_temp.u('mod'), pg_temp.x('r-user'), 'actioned', null, '2026-11-18 14:08Z') $$,
  'a moderator marks a report about a person as dealt with, with no note');
select results_eq($$ select status, outcome, outcome_note from public.reports where id = pg_temp.x('r-user') $$,
  $$ values ('actioned'::text, 'action_taken'::text, null::text) $$, 'it is actioned: action taken');
select is(private.resolve_report(pg_temp.u('mod'), pg_temp.x('r-post'), 'hide_post', 'Thanks for telling us.', '2026-11-18 14:09Z'), 1,
  'a moderator resolves a post report by removing the post, with a note');
select ok((select hidden_at = '2026-11-18 14:09Z' from public.group_posts where id = pg_temp.x('sid-post'))
          and (select status = 'actioned' and outcome = 'removed' and outcome_note = 'Thanks for telling us.'
                 from public.reports where id = pg_temp.x('r-post')),
  'the post is hidden and the report actioned: removed, with the note');
select results_eq($$ select id, report_count from private.list_open_reports(pg_temp.u('mod')) $$,
  $$ values (pg_temp.x('r-group'), 2) $$,
  'only the undecided thing is still listed');
select is(private.report_content(pg_temp.u('rae'), 'user', pg_temp.u('sid'), 'He''s back', '2026-11-18 15:00Z') <> pg_temp.x('r-user'), true,
  'after a report is resolved, the same person can be reported again');

select tests.authenticate_as('mod');
select throws_ok($$ select public.resolve_report((select id from x where name = 'r-group'), 'dismiss') $$,
  'P0001', 'REASON_REQUIRED', '6.1ab: the old two-argument wrapper (older builds) can''t keep something up');
select is(public.resolve_report((select id from x where name = 'r-group'), 'dismiss', 'Not spam: a real study group.'), 2,
  'the wrapper with a note decides, settling both reports about the group');
select lives_ok($$ select public.hide_post((select id from x where name = 'olive-post')) $$,
  'the public wrapper hides a post');
select throws_ok($$ select private.hide_post(tests.get_supabase_uid('rae'), (select id from x where name = 'olive-post'), now()) $$,
  'P0001', 'NOT_ALLOWED', 'a moderator can''t act as someone else');
select tests.clear_authentication();
reset role;
select ok((select bool_and(resolved_at is not null and resolved_by = pg_temp.u('mod') and outcome = 'kept'
                            and outcome_note = 'Not spam: a real study group.')
             from public.reports where id in (pg_temp.x('r-group'), pg_temp.x('r-wrapper')))
          and (select hidden_at is not null from public.group_posts where id = pg_temp.x('olive-post')),
  'both wrappers used the server''s clock and the moderator''s id, and both reports got the reason');

-- Moderators can't make themselves: is_moderator is not writable by users (profiles grants).
select tests.authenticate_as('rae');
select throws_ok($$ update public.profiles set is_moderator = true where id = (select auth.uid()) $$, '42501', null,
  'a user can''t make herself a moderator');
select tests.clear_authentication();
reset role;

select * from finish();
rollback;
