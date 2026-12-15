-- "I did it" (6.1f, SPEC R13, §5, §6; the human's request and decisions, 2026-12-13):
-- practice_reports (server only, counted through practice_count), the 'practice' post kind
-- written only by record_practice, edits and deletes that keep a share together, one a day on the
-- person's local day (6.1h, practice_status), the 10-an-hour limit, one push call per share, and
-- the two push switches.
-- RPC bodies run as the server at T = 2026-11-18 13:30 UTC. Rolled back at the end.
begin;
select plan(87);

delete from vault.secrets where name in ('notify_group_post_url', 'notify_group_post_secret');

select tests.create_grow365_user('olive', 'Olive', 'UTC');
select tests.create_grow365_user('mia', 'Mia', 'UTC');
select tests.create_grow365_user('nate', 'Nate', 'UTC');
select tests.create_grow365_user('rae', 'Rae', 'UTC');
select tests.create_grow365_user('sam', 'Sam', 'UTC');
select tests.create_grow365_user('kai', 'Kai', 'Pacific/Kiritimati');
select tests.create_grow365_user('hal', 'Hal', 'Pacific/Honolulu');
select tests.create_grow365_user('dee', 'Dee', 'America/New_York');

delete from public.studies;
insert into public.studies (study_date, title, express_url) values
  ('2026-11-18', 'Today', 'https://new.express.adobe.com/webpage/p18'),
  ('2026-11-01', 'DST Sunday', 'https://new.express.adobe.com/webpage/p01n'),
  ('2026-10-01', 'Long ago', 'https://new.express.adobe.com/webpage/p01');
insert into public.blocked_terms (term) values ('badword') on conflict do nothing;

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
-- Signed-in users can't read studies; the ids are copied here for the wrapper checks.
create temp table st as select id, title from public.studies;
grant select on st to authenticated, anon;
create function pg_temp.study(p_title text) returns uuid language sql stable as $$
  select id from st where title = p_title;
$$;
create function pg_temp.queued() returns bigint language sql stable as $$
  select count(*) from net.http_request_queue;
$$;
create temp table g (name text primary key, id uuid);
create temp table s (name text primary key, id uuid);
create temp table q (n bigint);
grant select on g, s to authenticated, anon;
grant execute on function pg_temp.u(text) to authenticated;
grant execute on function pg_temp.study(text) to authenticated;
create function pg_temp.gid(p_name text) returns uuid language sql stable as $$ select id from g where name = p_name $$;
create function pg_temp.sid(p_name text) returns uuid language sql stable as $$ select id from s where name = p_name $$;
grant execute on function pg_temp.gid(text) to authenticated;
grant execute on function pg_temp.sid(text) to authenticated;

insert into g values ('g1', private.create_group(pg_temp.u('olive'), 'Psalms Group', '', null, '2026-11-18 08:00Z'));
insert into g values ('g2', private.create_group(pg_temp.u('nate'), 'Other Group', '', null, '2026-11-18 08:00Z'));
insert into g values ('g3', private.create_group(pg_temp.u('nate'), 'Nate Only', '', null, '2026-11-18 08:00Z'));
select private.join_group(pg_temp.u('mia'), pg_temp.gid('g1'), null, '2026-11-18 08:01Z');
select private.join_group(pg_temp.u('olive'), pg_temp.gid('g2'), null, '2026-11-18 08:02Z');
select private.join_group(pg_temp.u('sam'), pg_temp.gid('g1'), null, '2026-11-18 08:03Z');

-- Schema and privacy ------------------------------------------------------------------------------
select has_table('public', 'practice_reports', 'public.practice_reports exists');
select ok((select relrowsecurity from pg_class where oid = 'public.practice_reports'::regclass),
  'RLS is on for practice_reports');
select ok(
  not has_table_privilege('authenticated', 'public.practice_reports', 'select')
  and not has_table_privilege('authenticated', 'public.practice_reports', 'insert')
  and not has_table_privilege('anon', 'public.practice_reports', 'select'),
  'clients have no privileges on practice_reports (server only, counts through practice_count)');
select col_default_is('public', 'notification_prefs', 'group_practice', 'true',
  'the "I did it" push switch is on by default');
select col_default_is('public', 'group_members', 'notify_practice', 'true',
  'each group''s "I did it" switch is on by default');
select ok(exists (select 1 from pg_trigger where tgname = 'practice_reports_blocked_terms'
                   and tgrelid = 'public.practice_reports'::regclass),
  'blocked terms are checked on notes (practice_reports_check_terms)');
select is(private.valid_practice_note(repeat('x', 1000)), true, 'valid_practice_note: 1,000 characters is fine');
select is(private.valid_practice_note(repeat('x', 1001)), false, 'valid_practice_note: 1,001 is too long');

-- Recording a share ----------------------------------------------------------------------------------
insert into s select 'olive-1', practice_id from private.record_practice(pg_temp.u('olive'), pg_temp.study('Today'),
  'I called my sister and said sorry.', array[pg_temp.gid('g1'), pg_temp.gid('g2')], '2026-11-18 13:30Z');
select results_eq(
  $$ select user_id, study_id, note, created_at from public.practice_reports where id = pg_temp.sid('olive-1') $$,
  $$ values (pg_temp.u('olive'), pg_temp.study('Today'), 'I called my sister and said sorry.'::text, '2026-11-18 13:30Z'::timestamptz) $$,
  'a share keeps who, which study, the note and the server time');
select results_eq(
  $$ select group_id, kind, study_id, body, parent_id from public.group_posts
      where practice_id = pg_temp.sid('olive-1') order by group_id = pg_temp.gid('g2') $$,
  $$ values (pg_temp.gid('g1'), 'practice'::text, pg_temp.study('Today'), 'I called my sister and said sorry.'::text, null::uuid),
            (pg_temp.gid('g2'), 'practice', pg_temp.study('Today'), 'I called my sister and said sorry.', null) $$,
  'it is posted to each chosen group as a top-level practice post linked to the study');
select is(private.practice_count(pg_temp.u('olive')), 1, 'the count is 1');

select results_eq(
  $$ select practice_count from private.record_practice(pg_temp.u('olive'), pg_temp.study('Today'),
       'Did it again, just for me.', '{}', '2026-11-19 13:31Z') $$,
  $$ values (2) $$,
  'with no group it still counts (the same study again, the next day)');
select is((select count(*)::int from public.group_posts p join public.practice_reports r on r.id = p.practice_id
            where r.note = 'Did it again, just for me.'), 0, '... and posts nothing');
insert into s select 'twice', practice_id from private.record_practice(pg_temp.u('olive'), pg_temp.study('Today'),
  'Twice in the list.', array[pg_temp.gid('g1'), pg_temp.gid('g1')], '2026-11-17 13:32Z');
select is((select count(*)::int from public.group_posts p where p.practice_id = pg_temp.sid('twice')),
  1, 'a group named twice gets one post');

select throws_ok($$ select * from private.record_practice(pg_temp.u('olive'), pg_temp.study('Today'), E'  \n ', '{}', '2026-11-18 13:33Z') $$,
  'P0001', 'I_DID_IT_TODAY', 'a blank note isn''t refused (optional since 2026-12-15): it reaches the one-a-day check');
select throws_ok($$ select * from private.record_practice(pg_temp.u('olive'), pg_temp.study('Today'), repeat('x', 1001), '{}', '2026-11-18 13:33Z') $$,
  'P0001', 'INVALID_INPUT', 'a note over 1,000 characters is refused');
select throws_ok($$ select * from private.record_practice(pg_temp.u('olive'), null, 'No study', '{}', '2026-11-18 13:33Z') $$,
  'P0001', 'INVALID_INPUT', 'a share needs a study');
select throws_ok($$ select * from private.record_practice(pg_temp.u('olive'), pg_temp.study('Today'), 'No list', null, '2026-11-18 13:33Z') $$,
  'P0001', 'INVALID_INPUT', 'a share needs a group list (empty for none)');
select throws_ok($$ select * from private.record_practice(pg_temp.u('olive'), pg_temp.study('Today'), 'A hole', array[null::uuid], '2026-11-18 13:33Z') $$,
  'P0001', 'INVALID_INPUT', 'a null group is refused');
select throws_ok($$ select * from private.record_practice(pg_temp.u('olive'), pg_temp.study('Today'), 'Too many',
    array(select gen_random_uuid() from generate_series(1, 51)), '2026-11-18 13:33Z') $$,
  'P0001', 'INVALID_INPUT', 'more than 50 groups is refused');
select throws_ok($$ select * from private.record_practice(pg_temp.u('olive'), pg_temp.study('Today'), 'Not mine',
    array[pg_temp.gid('g1'), pg_temp.gid('g3')], '2026-11-18 13:33Z') $$,
  'P0001', 'NOT_MEMBER', 'a group the person isn''t in is refused');
select throws_ok($$ select * from private.record_practice(pg_temp.u('olive'), pg_temp.study('Long ago'), 'Old one', '{}', '2026-11-18 13:33Z') $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', 'a study the person can''t open is refused (R1/R2)');
select throws_ok($$ select * from private.record_practice(pg_temp.u('nate'), pg_temp.study('Today'), 'That was a badword moment', '{}', '2026-11-18 13:33Z') $$,
  'P0001', 'BLOCKED_CONTENT', 'a note with a blocked term is refused, even with no group');
select is(private.practice_count(pg_temp.u('olive')), 3, 'refused shares saved nothing');

-- One a day, on the person's local day (6.1h) --------------------------------------------------------
select throws_ok($$ select * from private.record_practice(pg_temp.u('olive'), pg_temp.study('Today'), 'Again today',
    array[pg_temp.gid('g1')], '2026-11-19 20:00Z') $$,
  'P0001', 'I_DID_IT_TODAY', 'a second share on the same local day is refused (I_DID_IT_TODAY)');
select is(private.practice_count(pg_temp.u('olive')), 3, '... and saves nothing');
select is((select practice_count from private.record_practice(pg_temp.u('mia'), pg_temp.study('Today'), 'Mine too.', '{}', '2026-11-18 13:40Z')),
  1, 'another person''s share that day doesn''t block');
-- UTC+14: local midnight is 10:00 UTC the day before.
select is((select practice_count from private.record_practice(pg_temp.u('kai'), pg_temp.study('Today'), 'Late night.', '{}', '2026-11-17 09:59Z')),
  1, 'UTC+14: a share at 23:59 local');
select is((select practice_count from private.record_practice(pg_temp.u('kai'), pg_temp.study('Today'), 'New day.', '{}', '2026-11-17 10:00Z')),
  2, 'UTC+14: one minute later it''s the next local day, so it''s allowed');
select throws_ok($$ select * from private.record_practice(pg_temp.u('kai'), pg_temp.study('Today'), 'Same day.', '{}', '2026-11-18 09:59Z') $$,
  'P0001', 'I_DID_IT_TODAY', 'UTC+14: refused again until 23:59 local that day');
-- UTC-10: local midnight is 10:00 UTC the same day.
select is((select practice_count from private.record_practice(pg_temp.u('hal'), pg_temp.study('Today'), 'Early.', '{}', '2026-11-18 10:00Z')),
  1, 'UTC-10: a share at 00:00 local');
select throws_ok($$ select * from private.record_practice(pg_temp.u('hal'), pg_temp.study('Today'), 'Late.', '{}', '2026-11-19 09:59Z') $$,
  'P0001', 'I_DID_IT_TODAY', 'UTC-10: 09:59 UTC the next day is still the same local day');
select is((select practice_count from private.record_practice(pg_temp.u('hal'), pg_temp.study('Today'), 'Next.', '{}', '2026-11-19 10:00Z')),
  2, 'UTC-10: allowed from local midnight');
-- New York leaves daylight saving at 02:00 on 1 November 2026 (UTC-4, then UTC-5).
select is((select practice_count from private.record_practice(pg_temp.u('dee'), pg_temp.study('DST Sunday'), 'Before.', '{}', '2026-11-01 04:30Z')),
  1, 'DST: a share at 00:30 local (UTC-4)');
select throws_ok($$ select * from private.record_practice(pg_temp.u('dee'), pg_temp.study('DST Sunday'), 'After.', '{}', '2026-11-02 04:30Z') $$,
  'P0001', 'I_DID_IT_TODAY', 'DST: 04:30 UTC the next day is 23:30 local (UTC-5), the same day');
select is((select practice_count from private.record_practice(pg_temp.u('dee'), pg_temp.study('DST Sunday'), 'Monday.', '{}', '2026-11-02 05:00Z')),
  2, 'DST: allowed from local midnight (UTC-5)');
select results_eq($$ select * from private.practice_status(pg_temp.u('kai'), '2026-11-18 09:00Z') $$,
  $$ values (2, true, pg_temp.study('Today')) $$, 'practice_status: the count, done today on the local day, and the study it was for (6.1k)');
select results_eq($$ select * from private.practice_status(pg_temp.u('kai'), '2026-11-18 10:00Z') $$,
  $$ values (2, false, null::uuid) $$, 'practice_status: not done once the next local day starts, and no study');
select results_eq($$ select * from private.practice_status(pg_temp.u('dee'), '2026-11-02 06:00Z') $$,
  $$ values (2, true, pg_temp.study('DST Sunday')) $$, 'practice_status: the study is the one shared that day (6.1k)');
update public.practice_reports set study_id = null
 where user_id = pg_temp.u('hal') and created_at = '2026-11-19 10:00Z';
select results_eq($$ select * from private.practice_status(pg_temp.u('hal'), '2026-11-19 12:00Z') $$,
  $$ values (2, true, null::uuid) $$, 'practice_status: done, with no study once the share''s study is gone (6.1k)');
select results_eq($$ select * from private.practice_status(pg_temp.u('hal'), '2026-11-18 12:00Z') $$,
  $$ values (2, true, pg_temp.study('Today')) $$, 'practice_status: an earlier day gives that day''s study (6.1k)');

select throws_ok($$ select private.create_group_post(pg_temp.u('olive'), pg_temp.gid('g1'), 'practice', 'Sneaky',
    pg_temp.study('Today'), null, '2026-11-18 13:34Z') $$,
  'P0001', 'INVALID_INPUT', 'create_group_post can''t write a practice post');
select throws_ok($$ insert into public.group_posts (group_id, author_id, kind, body, practice_id)
    values (pg_temp.gid('g1'), pg_temp.u('olive'), 'message', 'Linked', pg_temp.sid('olive-1')) $$,
  '23514', null, 'only a practice post can carry a share');

-- The count and the wrappers ---------------------------------------------------------------------
select tests.authenticate_as('olive');
select is(public.practice_count(), 3, 'practice_count() gives the caller''s own count');
select results_eq(
  $$ select practice_count from public.record_practice(pg_temp.study('Today'), 'Through the app.', array[pg_temp.gid('g1')]) $$,
  $$ values (4) $$,
  'record_practice() shares as the caller and returns the new count');
select results_eq($$ select * from public.practice_status() $$, $$ values (4, true, pg_temp.study('Today')) $$,
  'practice_status() gives the caller''s count, that today''s is done and its study');
select throws_ok($$ select * from public.record_practice(pg_temp.study('Today'), 'Again through the app.', '{}') $$,
  'P0001', 'I_DID_IT_TODAY', 'record_practice() refuses a second share today');
select throws_ok($$ select * from public.practice_reports $$, '42501', null,
  'the caller can''t read practice_reports directly');
select tests.clear_authentication();
reset role;
select tests.authenticate_as('mia');
select throws_ok($$ select private.practice_count(pg_temp.u('olive')) $$, 'P0001', 'NOT_ALLOWED',
  'nobody can read someone else''s count');
select throws_ok($$ select * from private.practice_status(pg_temp.u('olive'), now()) $$, 'P0001', 'NOT_ALLOWED',
  'nobody can read someone else''s status');
select results_eq($$ select * from public.practice_status() $$, $$ values (1, false, null::uuid) $$,
  'practice_status() is per caller: Mia hasn''t shared today');
select tests.clear_authentication();
reset role;
set local role anon;
select throws_ok($$ select public.practice_count() $$, '42501', null, 'anon can''t call practice_count');
select throws_ok($$ select * from public.practice_status() $$, '42501', null, 'anon can''t call practice_status');
reset role;

-- Who sees the posts (the same read policy as every post) ------------------------------------------
select tests.authenticate_as('mia');
select is((select count(*)::int from public.group_posts where kind = 'practice' and group_id = pg_temp.gid('g1')),
  3, 'a member reads the practice posts in her group');
select is((select count(*)::int from public.group_posts where kind = 'practice' and group_id = pg_temp.gid('g2')),
  0, 'and none from a group she isn''t in');
select tests.clear_authentication();
reset role;
insert into public.user_blocks (blocker_id, blocked_id) values (pg_temp.u('sam'), pg_temp.u('olive'));
select tests.authenticate_as('sam');
select is((select count(*)::int from public.group_posts where kind = 'practice'), 0,
  'someone who blocked the author sees none of them');
select tests.clear_authentication();
reset role;

-- Which study an "I did it" post is about (practice_post_studies; members can't read studies) ---------
create temp table pp as select group_id, id from public.group_posts where practice_id = pg_temp.sid('olive-1');
grant select on pp to authenticated, anon;
select tests.authenticate_as('mia');
select results_eq(
  $$ select study_id, study_date, title from public.practice_post_studies(array(select id from pp where group_id = pg_temp.gid('g1'))) $$,
  $$ values (pg_temp.study('Today'), '2026-11-18'::date, 'Today'::text) $$,
  'practice_post_studies: a member gets the day and title of the study a post is about');
select is((select count(*)::int from public.practice_post_studies(array(select id from pp where group_id = pg_temp.gid('g2')))), 0,
  'practice_post_studies: nothing for a group she isn''t in');
select is((select count(*)::int from public.practice_post_studies(array[gen_random_uuid()])), 0,
  'practice_post_studies: nothing for a post that isn''t there');
select throws_ok($$ select * from public.practice_post_studies(array(select gen_random_uuid() from generate_series(1, 101))) $$,
  'P0001', 'INVALID_INPUT', 'practice_post_studies: more than 100 ids is refused');
select throws_ok($$ select * from private.practice_post_studies(pg_temp.u('olive'), array(select id from pp)) $$,
  'P0001', 'NOT_ALLOWED', 'practice_post_studies: nobody can ask as someone else');
select tests.clear_authentication();
reset role;
select tests.authenticate_as('sam');
select is((select count(*)::int from public.practice_post_studies(array(select id from pp))), 0,
  'practice_post_studies: nothing from an author she blocked');
select tests.clear_authentication();
reset role;
set local role anon;
select throws_ok($$ select * from public.practice_post_studies(array(select id from pp)) $$, '42501', null,
  'practice_post_studies: anon can''t call it');
reset role;

-- Editing keeps a share together -------------------------------------------------------------------
select private.edit_group_post(pg_temp.u('olive'),
  (select id from public.group_posts where practice_id = pg_temp.sid('olive-1') and group_id = pg_temp.gid('g1')),
  'I called my sister, said sorry, and we laughed.', '2026-11-18 13:40Z');
select results_eq(
  $$ select distinct body, edited_at from public.group_posts where practice_id = pg_temp.sid('olive-1') $$,
  $$ values ('I called my sister, said sorry, and we laughed.'::text, '2026-11-18 13:40Z'::timestamptz) $$,
  'editing the post in one group edits it in every group');
select is((select note from public.practice_reports where id = pg_temp.sid('olive-1')),
  'I called my sister, said sorry, and we laughed.', '... and the share''s note');
select throws_ok($$ select private.edit_group_post(pg_temp.u('olive'),
    (select id from public.group_posts where practice_id = pg_temp.sid('olive-1') and group_id = pg_temp.gid('g1')),
    repeat('x', 1001), '2026-11-18 13:41Z') $$,
  'P0001', 'INVALID_INPUT', 'an edit keeps the 1,000-character limit');
select throws_ok($$ select private.edit_group_post(pg_temp.u('mia'),
    (select id from public.group_posts where practice_id = pg_temp.sid('olive-1') and group_id = pg_temp.gid('g1')),
    'Mine now', '2026-11-18 13:41Z') $$,
  'P0001', 'NOT_FOUND', 'nobody else can edit it');
select throws_ok($$ select private.edit_group_post(pg_temp.u('olive'),
    (select id from public.group_posts where practice_id = pg_temp.sid('olive-1') and group_id = pg_temp.gid('g1')),
    'Too late', '2026-11-18 13:46Z') $$,
  'P0001', 'EDIT_WINDOW_CLOSED', 'the 15-minute edit window applies');

-- Removing and deleting -------------------------------------------------------------------------------
select private.delete_group_post(pg_temp.u('nate'),
  (select id from public.group_posts where practice_id = pg_temp.sid('olive-1') and group_id = pg_temp.gid('g2')),
  '2026-11-18 13:50Z');
select results_eq(
  $$ select body, removed_by from public.group_posts where practice_id = pg_temp.sid('olive-1') and group_id = pg_temp.gid('g2') $$,
  $$ values (''::text, pg_temp.u('nate')) $$,
  'a group owner removes it in his group, leaving the placeholder');
select is(private.practice_count(pg_temp.u('olive')), 4, '... which leaves her count alone');

create temp table reply (id uuid);
insert into reply values (private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'message', 'Love this!', null,
  (select id from public.group_posts where practice_id = pg_temp.sid('olive-1') and group_id = pg_temp.gid('g1')),
  '2026-11-18 13:51Z'));
select ok((select id from reply) is not null, 'members reply to an "I did it" like any post');

create temp table olive1_posts as select id from public.group_posts where practice_id = pg_temp.sid('olive-1');
select private.delete_group_post(pg_temp.u('olive'),
  (select id from public.group_posts where practice_id = pg_temp.sid('olive-1') and group_id = pg_temp.gid('g1')),
  '2026-11-18 14:00Z');
select results_eq(
  $$ select count(*)::int, count(deleted_at)::int from public.group_posts where id in (select id from olive1_posts) $$,
  $$ values (2, 2) $$,
  'the author deleting it in one group deletes it in every group (the removed one too)');
select isnt((select deleted_at from public.group_posts where id = (select id from reply)), null, '... with its replies');
select is((select count(*)::int from public.practice_reports where id = pg_temp.sid('olive-1')), 0, '... and the share');
select is(private.practice_count(pg_temp.u('olive')), 3, '... so the count goes down');

insert into s select 'olive-2', practice_id from private.record_practice(pg_temp.u('olive'), pg_temp.study('Today'),
  'Prayed for a neighbour.', array[pg_temp.gid('g1')], '2026-11-18 14:01Z');
select throws_ok($$ select private.delete_practice(pg_temp.u('mia'), pg_temp.sid('olive-2'), '2026-11-18 14:02Z') $$,
  'P0001', 'NOT_FOUND', 'nobody else can delete a share');
select tests.authenticate_as('olive');
select is(public.delete_practice(pg_temp.sid('olive-2')), 3, 'delete_practice() removes the caller''s share and returns the count');
select throws_ok($$ select public.delete_practice(gen_random_uuid()) $$, 'P0001', 'NOT_FOUND', 'a missing share is NOT_FOUND');
select tests.clear_authentication();
reset role;

-- The limit: 10 shares an hour, deleted ones included --------------------------------------------------
-- Deleting frees the day (6.1h), so share-and-delete is the one way to reach it.
do $$
begin
  for n in 0..9 loop
    perform private.delete_practice(pg_temp.u('sam'),
      (select practice_id from private.record_practice(pg_temp.u('sam'), pg_temp.study('Today'), 'Group share ' || n,
         array[pg_temp.gid('g1')], '2026-11-18 15:00Z'::timestamptz + n * interval '1 minute')),
      '2026-11-18 15:00:30Z'::timestamptz + n * interval '1 minute');
  end loop;
end $$;
select is(private.practice_shares_last_hour(pg_temp.u('sam'), '2026-11-18 15:30Z'), 10,
  'deleting frees the day, and practice_shares_last_hour still counts the deleted shares of the past hour');
select ok(
  not has_function_privilege('authenticated', 'private.practice_shares_last_hour(uuid, timestamptz)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.practice_reports_check_terms()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.valid_practice_note(text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.practice_done_today(uuid, timestamptz)', 'EXECUTE'),
  'the helpers stay server-only');
select throws_ok($$ select * from private.record_practice(pg_temp.u('sam'), pg_temp.study('Today'), 'Again', array[pg_temp.gid('g1')], '2026-11-18 15:30Z') $$,
  'P0001', 'I_DID_IT_LIMIT', 'the 11th share within an hour is refused, deleted ones included (no flood of pushes)');
select is((select practice_count from private.record_practice(pg_temp.u('sam'), pg_temp.study('Today'), 'An hour on', array[pg_temp.gid('g1')], '2026-11-18 16:00:30Z')),
  1, 'once the first slides out of the hour, sharing works again');

-- One push call per share ---------------------------------------------------------------------------
select vault.create_secret('http://notify.test/functions/v1/notify-group-post', 'notify_group_post_url');
select vault.create_secret('test-push-secret', 'notify_group_post_secret');
insert into q values (pg_temp.queued());
insert into s select 'olive-3', practice_id from private.record_practice(pg_temp.u('olive'), pg_temp.study('Today'),
  'Shared with both.', array[pg_temp.gid('g1'), pg_temp.gid('g2')], '2026-11-18 16:00Z');
select is(pg_temp.queued(), (select n from q) + 1, 'a share to two groups queues one call, not one per post');
select is((select convert_from(body, 'utf8')::jsonb from net.http_request_queue order by id desc limit 1),
  pg_catalog.jsonb_build_object('practice_id', pg_temp.sid('olive-3')),
  'the call carries only the share''s id (notify_new_group_post skips practice posts)');
select private.record_practice(pg_temp.u('nate'), pg_temp.study('Today'), 'Just for me.', '{}', '2026-11-19 16:01Z');
select is(pg_temp.queued(), (select n from q) + 1, 'a share with no group queues nothing');

-- The switches ------------------------------------------------------------------------------------------
select tests.authenticate_as('mia');
update public.group_members set notify_practice = false where user_id = pg_temp.u('mia');
update public.group_members set notify_practice = false where user_id = pg_temp.u('olive');
insert into public.notification_prefs (user_id, group_practice) values (pg_temp.u('mia'), false)
  on conflict (user_id) do update set group_practice = excluded.group_practice;
select tests.clear_authentication();
reset role;
select results_eq(
  $$ select (select bool_and(notify_practice) from public.group_members where user_id = pg_temp.u('mia')),
            (select bool_and(notify_practice) from public.group_members where user_id = pg_temp.u('olive')),
            (select group_practice from public.notification_prefs where user_id = pg_temp.u('mia')) $$,
  $$ values (false, true, false) $$,
  'a member turns off her own switches, never someone else''s');

-- The account goes, its shares go (R10) ------------------------------------------------------------------
create temp table gone as select pg_temp.u('olive') as id;
delete from auth.users where id = (select id from gone);
select is((select count(*)::int from public.practice_reports where user_id = (select id from gone)), 0,
  'deleting the account deletes its shares');

select * from finish();
rollback;
