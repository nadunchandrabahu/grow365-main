-- Unread counts on groups (6.1i, the human's request and plan approval, 2026-12-14; SPEC R15, §5,
-- §6): group_reads (server only) keeps when each member last looked at each tab, mark_group_read
-- moves it on, group_unread_counts gives every group's unread posts per tab.
-- A post is unread for a member when someone else wrote it after they joined and after they last
-- looked at its tab, and they can see it in that tab: not deleted, hidden or removed, not by
-- someone they blocked, and (for a reply) under a post they can see. A reply counts in its post's
-- tab; "I did it" posts count in Discussion. Each count stops at 100.
-- RPC bodies run as the server at fixed times on 2026-11-18. Rolled back at the end.
begin;
select plan(44);

delete from vault.secrets where name in ('notify_group_post_url', 'notify_group_post_secret');

select tests.create_grow365_user('amy', 'Amy', 'UTC');
select tests.create_grow365_user('ben', 'Ben', 'UTC');
select tests.create_grow365_user('cal', 'Cal', 'UTC');
select tests.create_grow365_user('dan', 'Dan', 'UTC');
select tests.create_grow365_user('eve', 'Eve', 'UTC');
-- Every account is in Lou's updates (6.1l); its counts are tested in everyone_group.test.sql, so
-- these accounts leave it and only the groups made here count.
delete from public.group_members m
 using public.groups x
 where x.id = m.group_id and x.everyone
   and m.user_id in (select tests.get_supabase_uid(n) from unnest(array['amy', 'ben', 'cal', 'dan', 'eve']) n);

delete from public.studies;
insert into public.studies (study_date, title, express_url) values
  ('2026-11-18', 'Today', 'https://new.express.adobe.com/webpage/u18');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
grant execute on function pg_temp.u(text) to authenticated;
create temp table g (name text primary key, id uuid);
create temp table p (name text primary key, id uuid);
grant select on g, p to authenticated, anon;
create function pg_temp.gid(p_name text) returns uuid language sql stable as $$ select id from g where name = p_name $$;
create function pg_temp.pid(p_name text) returns uuid language sql stable as $$ select id from p where name = p_name $$;
grant execute on function pg_temp.gid(text) to authenticated, anon;
grant execute on function pg_temp.pid(text) to authenticated;
-- A post by p_who in g1 at p_at.
create function pg_temp.post(p_name text, p_who text, p_kind text, p_at text, p_parent text default null)
returns void language sql as $$
  insert into p values (p_name, private.create_group_post(pg_temp.u(p_who), pg_temp.gid('g1'), p_kind,
    'Post ' || p_name, null, pg_temp.pid(p_parent), p_at::timestamptz));
$$;
-- Ben's counts in g1 at p_at: (discussion, questions, prayer).
create function pg_temp.ben(p_at text) returns table (d integer, q integer, pr integer)
language sql stable as $$
  select c.discussion, c.questions, c.prayer from private.group_unread_counts(pg_temp.u('ben'), p_at::timestamptz) c
   where c.group_id = pg_temp.gid('g1');
$$;

insert into g values ('g1', private.create_group(pg_temp.u('amy'), 'Unread Group', '', null, '2026-11-18 08:00Z'));
insert into g values ('g2', private.create_group(pg_temp.u('cal'), 'Quiet Group', '', null, '2026-11-18 08:00Z'));
select pg_temp.post('before-join', 'amy', 'message', '2026-11-18 08:00:30Z');
select private.join_group(pg_temp.u('ben'), pg_temp.gid('g1'), null, '2026-11-18 08:01Z');
select private.join_group(pg_temp.u('cal'), pg_temp.gid('g1'), null, '2026-11-18 08:02Z');
select private.join_group(pg_temp.u('eve'), pg_temp.gid('g1'), null, '2026-11-18 08:03Z');
select private.join_group(pg_temp.u('ben'), pg_temp.gid('g2'), null, '2026-11-18 08:04Z');

-- Schema and privacy ------------------------------------------------------------------------------
select has_table('public', 'group_reads', 'public.group_reads exists');
select ok((select relrowsecurity from pg_class where oid = 'public.group_reads'::regclass),
  'RLS is on for group_reads');
select ok(
  not has_table_privilege('authenticated', 'public.group_reads', 'select')
  and not has_table_privilege('authenticated', 'public.group_reads', 'insert')
  and not has_table_privilege('authenticated', 'public.group_reads', 'update')
  and not has_table_privilege('authenticated', 'public.group_reads', 'delete')
  and not has_table_privilege('anon', 'public.group_reads', 'select'),
  'clients have no privileges on group_reads (server only)');
select col_is_pk('public', 'group_reads', array['group_id', 'user_id', 'tab'],
  'one read mark per member and tab');
select ok(exists (
    select 1 from pg_constraint c
     where c.conrelid = 'public.group_reads'::regclass and c.contype = 'f'
       and c.confrelid = 'public.group_members'::regclass and c.confdeltype = 'c'),
  'read marks go with the membership (cascade)');
select throws_ok($$ insert into public.group_reads (group_id, user_id, tab, read_at)
    values (pg_temp.gid('g1'), pg_temp.u('ben'), 'photos', now()) $$,
  '23514', null, 'only the three tabs can be marked');

-- Nothing new yet -----------------------------------------------------------------------------------
select results_eq($$ select * from pg_temp.ben('2026-11-18 08:30Z') $$, $$ values (0, 0, 0) $$,
  'a post from before joining isn''t unread');
select results_eq(
  $$ select c.group_id, c.discussion, c.questions, c.prayer, c.muted
       from private.group_unread_counts(pg_temp.u('ben'), '2026-11-18 08:30Z') c order by c.group_id = pg_temp.gid('g2') $$,
  $$ values (pg_temp.gid('g1'), 0, 0, 0, false), (pg_temp.gid('g2'), 0, 0, 0, false) $$,
  'every group the person is in has a row, even with nothing new');
select is_empty($$ select * from private.group_unread_counts(pg_temp.u('dan'), '2026-11-18 08:30Z') $$,
  'someone in no group gets no rows');

-- New posts land in their tabs --------------------------------------------------------------------
select pg_temp.post('m1', 'amy', 'message', '2026-11-18 09:00Z');
select pg_temp.post('q1', 'amy', 'question', '2026-11-18 09:01Z');
select pg_temp.post('p1', 'amy', 'prayer', '2026-11-18 09:02Z');
select pg_temp.post('m2', 'cal', 'message', '2026-11-18 09:03Z');
select pg_temp.post('own', 'ben', 'message', '2026-11-18 09:04Z');
select pg_temp.post('q1-reply', 'cal', 'question', '2026-11-18 09:05Z', 'q1');
select pg_temp.post('m1-reply', 'cal', 'message', '2026-11-18 09:06Z', 'm1');
select private.record_practice(pg_temp.u('cal'), (select id from public.studies where title = 'Today'),
  'I rang my brother.', array[pg_temp.gid('g1')], '2026-11-18 09:07Z');

select results_eq($$ select * from pg_temp.ben('2026-11-18 10:00Z') $$, $$ values (4, 2, 1) $$,
  'messages, replies and "I did it" count in Discussion; questions and their replies in Questions; prayer requests in Prayer');
select results_eq($$ select * from pg_temp.ben('2026-11-18 09:02:30Z') $$, $$ values (1, 1, 1) $$,
  'only posts up to the time asked about count');
select results_eq(
  $$ select c.discussion, c.questions, c.prayer from private.group_unread_counts(pg_temp.u('amy'), '2026-11-18 10:00Z') c
      where c.group_id = pg_temp.gid('g1') $$,
  $$ values (4, 1, 0) $$,
  'the author''s own posts never count for them (Amy: Cal''s two messages, reply and share, Ben''s message; Cal''s reply)');

-- What doesn't count ------------------------------------------------------------------------------
select pg_temp.post('deleted', 'cal', 'message', '2026-11-18 09:10Z');
select private.delete_group_post(pg_temp.u('cal'), pg_temp.pid('deleted'), '2026-11-18 09:10:30Z');
select pg_temp.post('removed', 'cal', 'message', '2026-11-18 09:11Z');
select private.delete_group_post(pg_temp.u('amy'), pg_temp.pid('removed'), '2026-11-18 09:11:30Z');
select pg_temp.post('hidden', 'cal', 'question', '2026-11-18 09:12Z');
select pg_temp.post('hidden-reply', 'amy', 'question', '2026-11-18 09:12:10Z', 'hidden');
update public.group_posts set hidden_at = '2026-11-18 09:12:30Z' where id = pg_temp.pid('hidden');
insert into public.user_blocks (blocker_id, blocked_id) values (pg_temp.u('ben'), pg_temp.u('eve'));
select pg_temp.post('eve-msg', 'eve', 'message', '2026-11-18 09:13Z');
select pg_temp.post('eve-reply-to', 'amy', 'message', '2026-11-18 09:13:30Z', 'eve-msg');
select pg_temp.post('eve-prayer', 'eve', 'prayer', '2026-11-18 09:14Z');

select results_eq($$ select * from pg_temp.ben('2026-11-18 10:00Z') $$, $$ values (4, 2, 1) $$,
  'deleted, removed and hidden posts, replies under a hidden post, and posts by someone blocked (and replies under them) don''t count');
select results_eq(
  $$ select c.discussion, c.prayer from private.group_unread_counts(pg_temp.u('cal'), '2026-11-18 10:00Z') c
      where c.group_id = pg_temp.gid('g1') $$,
  $$ values (4, 2) $$,
  'someone who didn''t block Eve sees her posts counted (Cal: Amy''s message, Ben''s, Eve''s and Amy''s reply to it; two prayer requests)');

-- Looking at a tab ----------------------------------------------------------------------------------
select lives_ok($$ select private.mark_group_read(pg_temp.u('ben'), pg_temp.gid('g1'), 'discussion', '2026-11-18 10:00Z') $$,
  'mark_group_read marks a tab');
select results_eq($$ select * from pg_temp.ben('2026-11-18 10:00Z') $$, $$ values (0, 2, 1) $$,
  'looking at Discussion clears only Discussion');
select private.mark_group_read(pg_temp.u('ben'), pg_temp.gid('g1'), 'questions', '2026-11-18 10:01Z');
select private.mark_group_read(pg_temp.u('ben'), pg_temp.gid('g1'), 'prayer', '2026-11-18 10:01Z');
select results_eq($$ select * from pg_temp.ben('2026-11-18 10:05Z') $$, $$ values (0, 0, 0) $$,
  'and each tab clears on its own');
select pg_temp.post('m3', 'amy', 'message', '2026-11-18 10:10Z');
select pg_temp.post('m1-reply-2', 'cal', 'message', '2026-11-18 10:11Z', 'm1');
select pg_temp.post('q1-reply-2', 'amy', 'question', '2026-11-18 10:12Z', 'q1');
select results_eq($$ select * from pg_temp.ben('2026-11-18 10:15Z') $$, $$ values (2, 1, 0) $$,
  'posts after the last look are unread again, replies to old posts included');
select private.mark_group_read(pg_temp.u('ben'), pg_temp.gid('g1'), 'discussion', '2026-11-18 09:00Z');
select results_eq($$ select * from pg_temp.ben('2026-11-18 10:15Z') $$, $$ values (2, 1, 0) $$,
  'an older mark never moves a tab back');
select is((select count(*)::int from public.group_reads
            where user_id = pg_temp.u('ben') and group_id = pg_temp.gid('g1')), 3,
  'one mark per tab, however often it''s marked');
select results_eq(
  $$ select c.discussion from private.group_unread_counts(pg_temp.u('amy'), '2026-11-18 10:15Z') c
      where c.group_id = pg_temp.gid('g1') $$,
  $$ values (6) $$,
  'one person''s marks don''t touch anyone else''s counts (Amy: still everything from others since she joined)');

select throws_ok($$ select private.mark_group_read(pg_temp.u('ben'), pg_temp.gid('g1'), 'photos', '2026-11-18 10:00Z') $$,
  'P0001', 'INVALID_INPUT', 'mark_group_read: an unknown tab is INVALID_INPUT');
select throws_ok($$ select private.mark_group_read(pg_temp.u('ben'), pg_temp.gid('g1'), null, '2026-11-18 10:00Z') $$,
  'P0001', 'INVALID_INPUT', 'mark_group_read: no tab is INVALID_INPUT');
select throws_ok($$ select private.mark_group_read(pg_temp.u('dan'), pg_temp.gid('g1'), 'discussion', '2026-11-18 10:00Z') $$,
  'P0001', 'NOT_MEMBER', 'mark_group_read: someone not in the group is NOT_MEMBER');
select throws_ok($$ select private.mark_group_read(pg_temp.u('ben'), gen_random_uuid(), 'discussion', '2026-11-18 10:00Z') $$,
  'P0001', 'NOT_MEMBER', 'mark_group_read: a missing group is NOT_MEMBER');

-- Muted groups still count -----------------------------------------------------------------------
update public.group_members set muted = true where group_id = pg_temp.gid('g2') and user_id = pg_temp.u('ben');
insert into p values ('g2-msg', private.create_group_post(pg_temp.u('cal'), pg_temp.gid('g2'), 'message',
  'Hello', null, null, '2026-11-18 10:20Z'));
select results_eq(
  $$ select c.discussion, c.muted from private.group_unread_counts(pg_temp.u('ben'), '2026-11-18 10:30Z') c
      where c.group_id = pg_temp.gid('g2') $$,
  $$ values (1, true) $$,
  'a muted group still counts, and says it''s muted');

-- Counts stop at 100 -----------------------------------------------------------------------------
insert into public.group_posts (group_id, author_id, kind, body, created_at)
select pg_temp.gid('g2'), pg_temp.u('cal'), 'question', 'Q ' || i, '2026-11-18 11:00Z'::timestamptz + i * interval '1 second'
  from generate_series(1, 120) as i;
select results_eq(
  $$ select c.questions from private.group_unread_counts(pg_temp.u('ben'), '2026-11-18 12:00Z') c
      where c.group_id = pg_temp.gid('g2') $$,
  $$ values (100) $$,
  'a tab''s count stops at 100');

-- Leaving, and joining again ---------------------------------------------------------------------
select private.leave_group(pg_temp.u('ben'), pg_temp.gid('g2'));
select is((select count(*)::int from public.group_reads
            where user_id = pg_temp.u('ben') and group_id = pg_temp.gid('g2')), 0,
  'leaving a group removes its read marks');
select private.join_group(pg_temp.u('ben'), pg_temp.gid('g2'), null, '2026-11-18 12:30Z');
select results_eq(
  $$ select c.discussion, c.questions from private.group_unread_counts(pg_temp.u('ben'), '2026-11-18 12:45Z') c
      where c.group_id = pg_temp.gid('g2') $$,
  $$ values (0, 0) $$,
  'joining again starts from the new joining time');

-- Through the app (public wrappers) ---------------------------------------------------------------
select tests.authenticate_as('ben');
select lives_ok($$ select public.mark_group_read(pg_temp.gid('g1'), 'discussion') $$,
  'mark_group_read(): a member marks a tab');
select results_eq(
  $$ select c.discussion from public.group_unread_counts() c where c.group_id = pg_temp.gid('g1') $$,
  $$ values (0) $$,
  'group_unread_counts(): the caller''s own counts, marked at the server''s time');
select is((select count(*)::int from public.group_unread_counts()), 2,
  'group_unread_counts(): one row per group the caller is in');
select throws_ok($$ select private.group_unread_counts(pg_temp.u('amy'), now()) $$, 'P0001', 'NOT_ALLOWED',
  'nobody can read someone else''s counts');
select throws_ok($$ select private.mark_group_read(pg_temp.u('amy'), pg_temp.gid('g1'), 'discussion', now()) $$,
  'P0001', 'NOT_ALLOWED', 'nobody can mark someone else''s tabs');
select throws_ok($$ select public.mark_group_read(pg_temp.gid('g1'), 'photos') $$, 'P0001', 'INVALID_INPUT',
  'mark_group_read(): an unknown tab is refused');
select throws_ok($$ select * from public.group_reads $$, '42501', null,
  'a member can''t read the read marks table');
select throws_ok($$ update public.group_reads set read_at = now() $$, '42501', null,
  'and can''t change marks directly');
select tests.clear_authentication();

select tests.authenticate_as('dan');
select throws_ok($$ select public.mark_group_read(pg_temp.gid('g1'), 'discussion') $$, 'P0001', 'NOT_MEMBER',
  'mark_group_read(): someone not in the group is refused');
select is((select count(*)::int from public.group_unread_counts()), 0,
  'group_unread_counts(): someone in no group gets nothing');
select tests.clear_authentication();

set local role anon;
select throws_ok($$ select * from public.group_unread_counts() $$, '42501', null,
  'signed out: group_unread_counts() is refused');
select throws_ok($$ select public.mark_group_read(pg_temp.gid('g1'), 'discussion') $$, '42501', null,
  'signed out: mark_group_read() is refused');
reset role;

-- Server-only helpers ------------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'private.unread_in_tab(uuid, uuid, text, timestamptz, timestamptz)', 'execute')
      and not has_function_privilege('anon', 'private.unread_in_tab(uuid, uuid, text, timestamptz, timestamptz)', 'execute'),
  'unread_in_tab is server only');
select ok(not has_function_privilege('anon', 'private.group_unread_counts(uuid, timestamptz)', 'execute')
      and not has_function_privilege('anon', 'private.mark_group_read(uuid, uuid, text, timestamptz)', 'execute'),
  'signed-out callers can''t run the private bodies');

-- Which tab each kind of post is in -----------------------------------------------------------------
select ok(private.group_tab('practice') = 'discussion' and private.group_tab('message') = 'discussion'
      and private.group_tab('question') = 'questions' and private.group_tab('prayer') = 'prayer',
  'group_tab: which tab each kind of post is in');

select * from finish();
rollback;
