-- Group prayer requests and "I prayed" (SPEC R6, §5, §6, §10.4; human's request 2026-12-02):
-- the 'prayer' kind, prayer_marks (counts only, never who), and the group_prayer push switch.
-- RPC bodies run as the server at T = 2026-11-18 13:30 UTC.
begin;
select plan(48);

select tests.create_grow365_user('olive', 'Olive', 'UTC');
select tests.create_grow365_user('mia', 'Mia', 'UTC');
select tests.create_grow365_user('vic', 'Vic', 'UTC');
select tests.create_grow365_user('nate', 'Nate', 'UTC');
select tests.create_grow365_user('mod', 'Mod', 'UTC');
update public.profiles set is_moderator = true where id = tests.get_supabase_uid('mod');

delete from public.studies;
insert into public.studies (study_date, title, express_url) values
  ('2026-11-18', 'Today', 'https://new.express.adobe.com/webpage/p18');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create temp table g (name text primary key, id uuid);
create temp table p (name text primary key, id uuid);
grant select, insert on g, p to authenticated, anon;
create function pg_temp.gid(p_name text) returns uuid language sql stable as $$ select id from g where name = p_name $$;
create function pg_temp.pid(p_name text) returns uuid language sql stable as $$ select id from p where name = p_name $$;

insert into g values ('g1', private.create_group(pg_temp.u('olive'), 'Psalms Group', '', null, '2026-11-18 08:00Z'));
insert into g values ('g2', private.create_group(pg_temp.u('nate'), 'Other Group', '', null, '2026-11-18 08:00Z'));
select private.join_group(pg_temp.u('mia'), pg_temp.gid('g1'), null, '2026-11-18 08:01Z');
select private.join_group(pg_temp.u('vic'), pg_temp.gid('g1'), null, '2026-11-18 08:02Z');

-- Writing prayer requests ------------------------------------------------------------------------
insert into p values ('mia-prayer', private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'prayer',
  'Please pray for my mum''s surgery on Friday.', null, null, '2026-11-18 13:30Z'));
select results_eq(
  $$ select kind, study_id, parent_id from public.group_posts where id = pg_temp.pid('mia-prayer') $$,
  $$ values ('prayer'::text, null::uuid, null::uuid) $$,
  'a member posts a prayer request');
insert into p values ('vic-prayer', private.create_group_post(pg_temp.u('vic'), pg_temp.gid('g1'), 'prayer',
  'Wisdom for a job decision.', null, null, '2026-11-18 13:31Z'));
insert into p values ('vic-msg', private.create_group_post(pg_temp.u('vic'), pg_temp.gid('g1'), 'message',
  'Morning all.', null, null, '2026-11-18 13:32Z'));
insert into p values ('olive-reply', private.create_group_post(pg_temp.u('olive'), pg_temp.gid('g1'), 'message',
  'Praying for her.', null, pg_temp.pid('mia-prayer'), '2026-11-18 13:33Z'));
select is((select parent_id from public.group_posts where id = pg_temp.pid('olive-reply')), pg_temp.pid('mia-prayer'),
  'a reply to a prayer request is a message under it');
insert into p values ('nate-prayer', private.create_group_post(pg_temp.u('nate'), pg_temp.gid('g2'), 'prayer',
  'Travel safety.', null, null, '2026-11-18 13:33Z'));

select throws_ok($$ select private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'prayer', 'With a study',
  (select id from public.studies limit 1), null, '2026-11-18 13:34Z') $$,
  'P0001', 'INVALID_INPUT', 'a prayer request can''t link a study');
select throws_ok($$ select private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'prayer', 'As a reply',
  null, pg_temp.pid('vic-msg'), '2026-11-18 13:34Z') $$,
  'P0001', 'INVALID_INPUT', 'a prayer request can''t be a reply');
select throws_ok($$ select private.create_group_post(pg_temp.u('nate'), pg_temp.gid('g1'), 'prayer', 'Let me in',
  null, null, '2026-11-18 13:34Z') $$,
  'P0001', 'NOT_MEMBER', 'a non-member can''t post a prayer request');
select throws_ok($$ select private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'prayer', E'  \n ',
  null, null, '2026-11-18 13:34Z') $$,
  'P0001', 'INVALID_INPUT', 'an empty prayer request is refused');
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'group_posts_group_kind_created_idx'),
  'one tab''s page of posts has an index (group, kind, newest)');

-- Reading a tab (the read policy is the same for every kind) --------------------------------------
select tests.authenticate_as('mia');
select is((select count(*)::int from public.group_posts where group_id = (select id from g where name = 'g1') and kind = 'prayer' and parent_id is null),
  2, 'a member reads the group''s prayer requests');
select tests.clear_authentication();
reset role;
select tests.authenticate_as('nate');
select is((select count(*)::int from public.group_posts where group_id = (select id from g where name = 'g1') and kind = 'prayer'),
  0, 'a non-member reads none of them');
select tests.clear_authentication();
reset role;

-- "I prayed" ---------------------------------------------------------------------------------------
select is(private.set_prayed(pg_temp.u('olive'), pg_temp.pid('mia-prayer'), true, '2026-11-18 13:40Z'), 1,
  'a member marks "I prayed" → count 1');
select is(private.set_prayed(pg_temp.u('olive'), pg_temp.pid('mia-prayer'), true, '2026-11-18 13:41Z'), 1,
  'marking twice counts once');
select is(private.set_prayed(pg_temp.u('vic'), pg_temp.pid('mia-prayer'), true, '2026-11-18 13:42Z'), 2,
  'a second member → count 2');
select is(private.set_prayed(pg_temp.u('mia'), pg_temp.pid('mia-prayer'), true, '2026-11-18 13:43Z'), 3,
  'the author can mark their own request');
select results_eq(
  $$ select user_id, created_at from public.prayer_marks where post_id = pg_temp.pid('mia-prayer') and user_id = pg_temp.u('olive') $$,
  $$ values (pg_temp.u('olive'), '2026-11-18 13:40Z'::timestamptz) $$,
  'a mark records the server time of the first tap');
select is(private.set_prayed(pg_temp.u('mia'), pg_temp.pid('mia-prayer'), false, '2026-11-18 13:44Z'), 2,
  'unmarking takes the caller''s mark away');
select is(private.set_prayed(pg_temp.u('mia'), pg_temp.pid('mia-prayer'), false, '2026-11-18 13:45Z'), 2,
  'unmarking twice changes nothing more');

select throws_ok($$ select private.set_prayed(pg_temp.u('mia'), pg_temp.pid('vic-msg'), true, '2026-11-18 13:46Z') $$,
  'P0001', 'INVALID_INPUT', 'a message can''t be marked');
select throws_ok($$ select private.set_prayed(pg_temp.u('mia'), pg_temp.pid('olive-reply'), true, '2026-11-18 13:46Z') $$,
  'P0001', 'INVALID_INPUT', 'a reply can''t be marked');
select throws_ok($$ select private.set_prayed(pg_temp.u('nate'), pg_temp.pid('mia-prayer'), true, '2026-11-18 13:46Z') $$,
  'P0001', 'NOT_FOUND', 'a non-member can''t mark');
select throws_ok($$ select private.set_prayed(pg_temp.u('mia'), gen_random_uuid(), true, '2026-11-18 13:46Z') $$,
  'P0001', 'NOT_FOUND', 'a missing post is NOT_FOUND');
select throws_ok($$ select private.set_prayed(pg_temp.u('mia'), pg_temp.pid('vic-prayer'), null, '2026-11-18 13:46Z') $$,
  'P0001', 'INVALID_INPUT', 'marked or not must be given');

-- Counts ------------------------------------------------------------------------------------------
select results_eq(
  $$ select post_id, prayed_count, prayed_by_me
       from private.prayer_counts(pg_temp.u('vic'),
              array[pg_temp.pid('mia-prayer'), pg_temp.pid('vic-prayer'), pg_temp.pid('vic-msg'),
                    pg_temp.pid('nate-prayer'), pg_temp.pid('mia-prayer')])
      order by prayed_count desc $$,
  $$ values (pg_temp.pid('mia-prayer'), 2, true), (pg_temp.pid('vic-prayer'), 0, false) $$,
  'counts: each visible prayer request once, with the caller''s own mark; messages and other groups left out');
select is((select count(*)::int from private.prayer_counts(pg_temp.u('nate'), array[pg_temp.pid('mia-prayer')])),
  0, 'a non-member gets no counts');
select throws_ok($$ select * from private.prayer_counts(pg_temp.u('mia'), null) $$,
  'P0001', 'INVALID_INPUT', 'counts need a list of posts');
select throws_ok($$ select * from private.prayer_counts(pg_temp.u('mia'), array(select gen_random_uuid() from generate_series(1, 101))) $$,
  'P0001', 'INVALID_INPUT', 'at most 100 posts per call');

-- Through the public wrappers, as the signed-in caller ----------------------------------------------
select tests.authenticate_as('vic');
select is(public.set_prayed((select id from p where name = 'vic-prayer'), true), 1, 'the wrapper marks as the caller');
select results_eq(
  $$ select prayed_count, prayed_by_me from public.prayer_counts(array[(select id from p where name = 'vic-prayer')]) $$,
  $$ values (1, true) $$, 'the wrapper counts as the caller');
select throws_ok($$ select private.set_prayed(tests.get_supabase_uid('mia'), (select id from p where name = 'vic-prayer'), true, now()) $$,
  'P0001', 'NOT_ALLOWED', 'nobody marks for someone else');
select throws_ok($$ select * from private.prayer_counts(tests.get_supabase_uid('mia'), array[(select id from p where name = 'vic-prayer')]) $$,
  'P0001', 'NOT_ALLOWED', 'nobody reads counts as someone else');
select throws_ok($$ select count(*) from public.prayer_marks $$,
  '42501', null, 'members can''t read the marks (who prayed) directly');
select throws_ok($$ insert into public.prayer_marks (post_id, user_id) values ((select id from p where name = 'mia-prayer'), tests.get_supabase_uid('vic')) $$,
  '42501', null, 'or write them directly');
select tests.clear_authentication();
reset role;
set local role anon;
select throws_ok($$ select public.set_prayed(gen_random_uuid(), true) $$, '42501', null, 'anon can''t mark');
select throws_ok($$ select * from public.prayer_counts(array[]::uuid[]) $$, '42501', null, 'anon can''t read counts');
select throws_ok($$ select count(*) from public.prayer_marks $$, '42501', null, 'anon can''t read the marks');
reset role;

-- Blocked, hidden, deleted, left --------------------------------------------------------------------
insert into public.user_blocks (blocker_id, blocked_id) values (pg_temp.u('olive'), pg_temp.u('vic'));
select throws_ok($$ select private.set_prayed(pg_temp.u('olive'), pg_temp.pid('vic-prayer'), true, '2026-11-18 14:00Z') $$,
  'P0001', 'NOT_FOUND', 'a request by someone the caller blocked can''t be marked (they don''t see it)');
select is((select count(*)::int from private.prayer_counts(pg_temp.u('olive'), array[pg_temp.pid('vic-prayer')])),
  0, 'and has no count for them');

select private.hide_post(pg_temp.u('mod'), pg_temp.pid('mia-prayer'), '2026-11-18 14:01Z');
select throws_ok($$ select private.set_prayed(pg_temp.u('vic'), pg_temp.pid('mia-prayer'), false, '2026-11-18 14:02Z') $$,
  'P0001', 'NOT_FOUND', 'a hidden request can''t be marked');
select is((select count(*)::int from private.prayer_counts(pg_temp.u('vic'), array[pg_temp.pid('mia-prayer')])),
  0, 'a hidden request has no count');

insert into p values ('mia-prayer2', private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'prayer',
  'Thanks for praying.', null, null, '2026-11-18 14:03Z'));
select private.set_prayed(pg_temp.u('vic'), pg_temp.pid('mia-prayer2'), true, '2026-11-18 14:04Z');
select private.delete_group_post(pg_temp.u('mia'), pg_temp.pid('mia-prayer2'), '2026-11-18 14:05Z');
select throws_ok($$ select private.set_prayed(pg_temp.u('vic'), pg_temp.pid('mia-prayer2'), true, '2026-11-18 14:06Z') $$,
  'P0001', 'NOT_FOUND', 'a deleted request can''t be marked');

select private.leave_group(pg_temp.u('vic'), pg_temp.gid('g1'));
select throws_ok($$ select private.set_prayed(pg_temp.u('vic'), pg_temp.pid('vic-prayer'), false, '2026-11-18 14:07Z') $$,
  'P0001', 'NOT_FOUND', 'someone who left can''t mark any more');
select is((select count(*)::int from public.prayer_marks where post_id = pg_temp.pid('vic-prayer')), 1,
  'their earlier marks stay, like their posts');

-- Marks go with the account (R10) and with the post -----------------------------------------------
select is((select count(*)::int from public.prayer_marks where user_id = pg_temp.u('vic')), 3,
  'before deletion the account has marks');
create temp table gone as select pg_temp.u('vic') as vic;
delete from auth.users where id = (select vic from gone);
select is((select count(*)::int from public.prayer_marks where user_id = (select vic from gone)), 0,
  'deleting the account removes its marks');
select private.set_prayed(pg_temp.u('nate'), pg_temp.pid('nate-prayer'), true, '2026-11-18 14:08Z');
select private.delete_group(pg_temp.u('nate'), pg_temp.gid('g2'));
select is((select count(*)::int from public.prayer_marks where post_id = pg_temp.pid('nate-prayer')), 0,
  'a deleted group takes its prayer requests and their marks');

-- The push switch (R9) ---------------------------------------------------------------------------
select tests.authenticate_as('mia');
select lives_ok($$ insert into public.notification_prefs (user_id, group_prayer) values (tests.get_supabase_uid('mia'), false) $$,
  'a user turns off prayer-request pushes on their own row');
select is((select group_prayer from public.notification_prefs where user_id = tests.get_supabase_uid('mia')), false,
  'and reads it back');
select tests.clear_authentication();
reset role;
insert into public.notification_prefs (user_id) values (pg_temp.u('olive'));
select is((select group_prayer from public.notification_prefs where user_id = pg_temp.u('olive')), true,
  'prayer-request pushes are on by default');
select tests.authenticate_as('mia');
update public.notification_prefs set group_prayer = false where user_id = tests.get_supabase_uid('olive');
select tests.clear_authentication();
reset role;
select is((select group_prayer from public.notification_prefs where user_id = pg_temp.u('olive')), true,
  'nobody changes someone else''s switch');

select * from finish();
rollback;
