-- Groups (SPEC R5, §4, §5, §6, §10.4; task 4.1): tables, passwords, joining and its rate limit,
-- membership, ownership and "Today in this group". Posts are in group_posts.test.sql and
-- reports in moderation.test.sql.
-- RPC bodies run as the server with fixed instants around T = 2026-11-18 13:30 UTC; RLS, the
-- public wrappers and anon run as clients.
begin;
select plan(153);

-- The local seed makes Bob a poster in Lou's updates (6.1l), whose row every member would see.
delete from public.group_posters;
select tests.create_grow365_user('olive', 'Olive', 'UTC');
select tests.create_grow365_user('mia', 'Mia', 'UTC');
select tests.create_grow365_user('nate', 'Nate', 'UTC');
select tests.create_grow365_user('lee', 'Lee', 'UTC');
select tests.create_grow365_user('pat', 'Pat', 'UTC');
select tests.create_grow365_user('ray', 'Ray', 'UTC');
select tests.create_grow365_user('sam', 'Sam', 'UTC');
select tests.create_grow365_user('gail', 'Gail', 'UTC');
select tests.create_grow365_user('kiri', 'Kiri', 'Pacific/Kiritimati');
select tests.create_grow365_user('hank', 'Hank', 'UTC');

-- Group ids by name. Clients read it (granted below); pg_temp functions aren't executable by them.
create temp table g (name text primary key, id uuid);
grant select, insert on g to authenticated, anon;
create function pg_temp.gid(p_name text) returns uuid language sql stable as $$
  select id from g where name = p_name;
$$;
create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;

-- Schema ------------------------------------------------------------------------------------
select has_table('public', t, format('public.%s exists', t))
  from unnest(array['groups', 'group_secrets', 'group_members', 'group_posts',
                    'group_join_attempts', 'reports', 'user_blocks', 'blocked_terms']) t;
select is_empty(
  $$ select c.relname::text from pg_class c
      where c.oid in ('public.groups'::regclass, 'public.group_secrets'::regclass,
                      'public.group_members'::regclass, 'public.group_posts'::regclass,
                      'public.group_join_attempts'::regclass, 'public.reports'::regclass,
                      'public.user_blocks'::regclass, 'public.blocked_terms'::regclass)
        and not c.relrowsecurity $$,
  'RLS is on for every group table');
select col_is_pk('public', 'group_members', array['group_id', 'user_id'], 'one membership per user and group');
select has_index('public', 'group_posts', 'group_posts_group_created_idx', array['group_id', 'created_at'],
  'posts are indexed for a group''s feed, newest first');
select is_empty(
  $$ select format('%s on %s', r, t)
       from unnest(array['anon', 'authenticated']) r,
            unnest(array['public.group_secrets', 'public.group_join_attempts', 'public.blocked_terms']) t
      where has_table_privilege(r, t, 'SELECT, INSERT, UPDATE, DELETE') $$,
  'client roles have no privileges on group_secrets, group_join_attempts or blocked_terms');
select ok(not has_table_privilege('service_role', 'public.group_secrets', 'SELECT, INSERT, UPDATE, DELETE'),
  'not even the service role can read or write password hashes');
select is_empty(
  $$ select format('%s %s', r, priv)
       from unnest(array['anon', 'authenticated']) r,
            unnest(array['INSERT', 'UPDATE', 'DELETE']) priv
      where has_table_privilege(r, 'public.groups', priv)
         or has_table_privilege(r, 'public.group_posts', priv)
         or has_table_privilege(r, 'public.reports', priv) $$,
  'clients write groups, posts and reports only through RPCs');
select ok(exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'group_posts'),
  'Realtime is on for group_posts');

-- create_group (R5) -------------------------------------------------------------------------
insert into g values ('open', private.create_group(pg_temp.u('olive'), '  Morning Readers ', 'We read before work.', null, '2026-11-18 13:30Z'));
insert into g values ('locked', private.create_group(pg_temp.u('olive'), 'Night Owls', null, 'secret-pass', '2026-11-18 13:30Z'));

select results_eq(
  $$ select name, description, owner_id, has_password, member_count, created_at from public.groups where id = pg_temp.gid('open') $$,
  $$ values ('Morning Readers'::text, 'We read before work.'::text, pg_temp.u('olive'), false, 1, '2026-11-18 13:30Z'::timestamptz) $$,
  'an open group is created with the trimmed name, its owner and one member');
select results_eq(
  $$ select user_id, role, joined_at from public.group_members where group_id = pg_temp.gid('open') $$,
  $$ values (pg_temp.u('olive'), 'owner'::text, '2026-11-18 13:30Z'::timestamptz) $$,
  'the creator is the owner member');
select results_eq(
  $$ select description, has_password from public.groups where id = pg_temp.gid('locked') $$,
  $$ values (''::text, true) $$,
  'a group with a password is locked; no description is stored as empty');
select is((select count(*)::int from public.group_secrets where group_id = pg_temp.gid('open')), 0,
  'an open group has no secret');
select matches((select password_hash from public.group_secrets where group_id = pg_temp.gid('locked')),
  '^\$2[abxy]\$10\$', 'the password is stored as a bcrypt hash (cost 10)');
select ok((select password_hash <> 'secret-pass'
                  and extensions.crypt('secret-pass', password_hash) = password_hash
             from public.group_secrets where group_id = pg_temp.gid('locked')),
  'the hash matches the password and isn''t the password');

select throws_ok($$ select private.create_group(pg_temp.u('olive'), 'ab', '', null, '2026-11-18 13:30Z') $$,
  'P0001', 'INVALID_INPUT', 'a 2-character name is refused');
select throws_ok($$ select private.create_group(pg_temp.u('olive'), '  ab  ', '', null, '2026-11-18 13:30Z') $$,
  'P0001', 'INVALID_INPUT', 'the name is measured after trimming');
select throws_ok($$ select private.create_group(pg_temp.u('olive'), repeat('n', 51), '', null, '2026-11-18 13:30Z') $$,
  'P0001', 'INVALID_INPUT', 'a 51-character name is refused');
select throws_ok($$ select private.create_group(pg_temp.u('olive'), null, '', null, '2026-11-18 13:30Z') $$,
  'P0001', 'INVALID_INPUT', 'a missing name is refused');
select throws_ok($$ select private.create_group(pg_temp.u('olive'), E'Bad\nname', '', null, '2026-11-18 13:30Z') $$,
  'P0001', 'INVALID_INPUT', 'a name with a control character is refused');
select throws_ok($$ select private.create_group(pg_temp.u('olive'), 'Long words', repeat('d', 501), null, '2026-11-18 13:30Z') $$,
  'P0001', 'INVALID_INPUT', 'a 501-character description is refused');
select throws_ok($$ select private.create_group(pg_temp.u('olive'), 'Short pass', '', '12345', '2026-11-18 13:30Z') $$,
  'P0001', 'INVALID_INPUT', 'a 5-character password is refused');
select throws_ok($$ select private.create_group(pg_temp.u('olive'), 'Long pass', '', repeat('p', 73), '2026-11-18 13:30Z') $$,
  'P0001', 'INVALID_INPUT', 'a 73-character password is refused (bcrypt reads only 72)');
select lives_ok($$ insert into g values ('edges', private.create_group(pg_temp.u('olive'), repeat('n', 50), repeat('d', 500), '123456', '2026-11-18 13:30Z')) $$,
  'a 50-character name, a 500-character description and a 6-character password are fine');
select throws_ok($$ select private.create_group(null, 'Nobody''s', '', null, '2026-11-18 13:30Z') $$,
  'P0001', 'NOT_ALLOWED', 'a null user is refused');

-- 10.4 "User creates a 6th group" → GROUP_LIMIT (owned groups count; 6.1z, 5 since 2026-12-16)
do $$ begin
  for i in 1..5 loop
    insert into g values ('gail-' || i, private.create_group(tests.get_supabase_uid('gail'), 'Gail group ' || i, '', null, '2026-11-18 13:30Z'));
  end loop;
end $$;
select is((select count(*)::int from public.groups where owner_id = pg_temp.u('gail')), 5, 'gail owns 5 groups');
select throws_ok($$ select private.create_group(pg_temp.u('gail'), 'Sixth', '', null, '2026-11-18 13:30Z') $$,
  'P0001', 'GROUP_LIMIT', '10.4 user creates a 6th group → GROUP_LIMIT');
select lives_ok($$ select private.delete_group(pg_temp.u('gail'), pg_temp.gid('gail-1')) $$, 'gail deletes one');
select lives_ok($$ select private.create_group(pg_temp.u('gail'), 'Sixth', '', null, '2026-11-18 13:30Z') $$,
  'the limit counts the groups she owns now, so she can create another');
-- Groups owned, however they came to be: making someone else the owner frees a place, and a
-- group passed to you counts, even above the limit (you keep it but can't start another).
select lives_ok($$ select private.join_group(pg_temp.u('hank'), pg_temp.gid('gail-2'), null, '2026-11-18 13:31Z') $$,
  'hank joins one of gail''s groups');
select lives_ok($$ select private.transfer_group_ownership(pg_temp.u('gail'), pg_temp.gid('gail-2'), pg_temp.u('hank')) $$,
  'gail makes hank its owner');
select lives_ok($$ select private.create_group(pg_temp.u('gail'), 'Seventh', '', null, '2026-11-18 13:32Z') $$,
  'giving a group away frees a place: gail starts another');
select lives_ok($$ select private.transfer_group_ownership(pg_temp.u('hank'), pg_temp.gid('gail-2'), pg_temp.u('gail')) $$,
  'hank gives it back to gail');
select is((select count(*)::int from public.groups where owner_id = pg_temp.u('gail')), 6,
  'a group passed to her counts: gail owns 6, above the limit, and keeps them all');
select throws_ok($$ select private.create_group(pg_temp.u('gail'), 'Eighth', '', null, '2026-11-18 13:33Z') $$,
  'P0001', 'GROUP_LIMIT', 'above the limit, she can''t start another');

-- Clients: Discover, the wrappers, and nothing written directly -----------------------------
select tests.authenticate_as('nate');
select results_eq(
  $$ select name, description, member_count, has_password from public.groups where id = (select id from g where name = 'locked') $$,
  $$ values ('Night Owls'::text, ''::text, 1, true) $$,
  '10.4 non-member selects groups → sees name, description, member_count, has_password');
select ok((select count(*) from public.groups) >= 13, 'every group is listed for Discover');
select throws_ok($$ select * from public.group_secrets $$, '42501', null,
  '10.4 any client role selects group_secrets → permission denied (authenticated)');
select throws_ok($$ select * from public.group_join_attempts $$, '42501', null,
  'signed-in users can''t read join attempts');
select throws_ok($$ select * from public.blocked_terms $$, '42501', null,
  'signed-in users can''t read blocked terms');
select throws_ok($$ insert into public.groups (name, owner_id) values ('Sneaky', (select auth.uid())) $$, '42501', null,
  'a group can''t be inserted directly');
select throws_ok($$ update public.groups set name = 'Renamed' where id = (select id from g where name = 'open') $$, '42501', null,
  'a group can''t be updated directly');
select throws_ok($$ delete from public.groups where id = (select id from g where name = 'open') $$, '42501', null,
  'a group can''t be deleted directly');
select throws_ok($$ select private.create_group(tests.get_supabase_uid('olive'), 'Pretend', '', null, now()) $$,
  'P0001', 'NOT_ALLOWED', 'a signed-in user can''t create a group as someone else');
select lives_ok($$ insert into g select 'nate-wrapper', public.create_group('Nate''s circle') $$,
  'the public wrapper creates a group for the caller');
select tests.clear_authentication();
reset role;
select is((select owner_id from public.groups where id = pg_temp.gid('nate-wrapper')), pg_temp.u('nate'),
  'the wrapper''s group belongs to the caller');

set local role anon;
select throws_ok($$ select * from public.group_secrets $$, '42501', null,
  '10.4 any client role selects group_secrets → permission denied (anon)');
select throws_ok($$ select * from public.groups $$, '42501', null, 'anon can''t list groups');
select throws_ok($$ select public.create_group('Anon group') $$, '42501', null, 'anon can''t create a group');
select throws_ok($$ select public.join_group((select id from g where name = 'open')) $$, '42501', null, 'anon can''t join');
reset role;

-- update_group ------------------------------------------------------------------------------
select lives_ok($$ select private.update_group(pg_temp.u('olive'), pg_temp.gid('open'), ' Early Readers ', ' Before work. ') $$,
  'the owner renames the group');
select results_eq($$ select name, description from public.groups where id = pg_temp.gid('open') $$,
  $$ values ('Early Readers'::text, 'Before work.'::text) $$, 'the new name and description are trimmed');
select throws_ok($$ select private.update_group(pg_temp.u('olive'), pg_temp.gid('open'), 'x', '') $$,
  'P0001', 'INVALID_INPUT', 'the owner can''t set an invalid name');
select throws_ok($$ select private.update_group(pg_temp.u('nate'), pg_temp.gid('open'), 'Taken over', '') $$,
  'P0001', 'NOT_GROUP_ADMIN', 'someone else can''t rename it');
select throws_ok($$ select private.update_group(pg_temp.u('olive'), gen_random_uuid(), 'Ghost', '') $$,
  'P0001', 'NOT_GROUP_ADMIN', 'a missing group is NOT_GROUP_ADMIN too');

-- join_group: open groups (10.4) ------------------------------------------------------------
select is(private.join_group(pg_temp.u('mia'), pg_temp.gid('open'), null, '2026-11-18 13:31Z'), 'JOINED',
  '10.4 join an open group → joined');
select results_eq($$ select role, joined_at from public.group_members where group_id = pg_temp.gid('open') and user_id = pg_temp.u('mia') $$,
  $$ values ('member'::text, '2026-11-18 13:31Z'::timestamptz) $$, '10.4 join an open group → becomes a member');
select is((select member_count from public.groups where id = pg_temp.gid('open')), 2,
  '10.4 join an open group → member_count +1');
select throws_ok($$ select private.join_group(pg_temp.u('mia'), pg_temp.gid('open'), null, '2026-11-18 13:32Z') $$,
  'P0001', 'ALREADY_MEMBER', 'joining again → ALREADY_MEMBER');
select throws_ok($$ select private.join_group(pg_temp.u('mia'), gen_random_uuid(), null, '2026-11-18 13:32Z') $$,
  'P0001', 'NOT_FOUND', 'a missing group → NOT_FOUND');
select throws_ok($$ select private.join_group(pg_temp.u('mia'), null, null, '2026-11-18 13:32Z') $$,
  'P0001', 'NOT_FOUND', 'a null group → NOT_FOUND');
select is(private.join_group(pg_temp.u('kiri'), pg_temp.gid('open'), 'ignored', '2026-11-18 13:33Z'), 'JOINED',
  'a password sent to an open group is ignored');
select is((select count(*)::int from public.group_join_attempts where group_id = pg_temp.gid('open')), 0,
  'joining an open group records no attempts');

-- join_group: locked groups and the rate limit (10.4) ----------------------------------------
select is(private.join_group(pg_temp.u('lee'), pg_temp.gid('locked'), 'wrong-pass', '2026-11-18 13:30Z'), 'WRONG_PASSWORD',
  '10.4 join a locked group with a wrong password → WRONG_PASSWORD');
select results_eq($$ select user_id, succeeded, created_at from public.group_join_attempts where group_id = pg_temp.gid('locked') $$,
  $$ values (pg_temp.u('lee'), false, '2026-11-18 13:30Z'::timestamptz) $$,
  '10.4 join a locked group with a wrong password → attempt logged');
select is((select count(*)::int from public.group_members where group_id = pg_temp.gid('locked') and user_id = pg_temp.u('lee')), 0,
  'a wrong password doesn''t make a member');
select is(private.join_group(pg_temp.u('lee'), pg_temp.gid('locked'), null, '2026-11-18 13:31Z'), 'WRONG_PASSWORD',
  'no password on a locked group → WRONG_PASSWORD');
select is(private.join_group(pg_temp.u('lee'), pg_temp.gid('locked'), 'SECRET-PASS', '2026-11-18 13:32Z'), 'WRONG_PASSWORD',
  'the password is case-sensitive');
select is(private.join_group(pg_temp.u('lee'), pg_temp.gid('locked'), 'secret', '2026-11-18 13:33Z'), 'WRONG_PASSWORD',
  'a prefix of the password is wrong');
select is(private.join_group(pg_temp.u('lee'), pg_temp.gid('locked'), 'nope-nope', '2026-11-18 13:34Z'), 'WRONG_PASSWORD',
  'the fifth wrong attempt is still WRONG_PASSWORD');
select is(private.join_group(pg_temp.u('lee'), pg_temp.gid('locked'), 'secret-pass', '2026-11-18 13:35Z'), 'RATE_LIMITED',
  '10.4 five wrong attempts within 15 min, then the right password → RATE_LIMITED');
select is(private.join_group(pg_temp.u('lee'), pg_temp.gid('locked'), 'wrong-again', '2026-11-18 13:40Z'), 'RATE_LIMITED',
  'a wrong password while blocked → RATE_LIMITED');
select is((select count(*)::int from public.group_join_attempts where group_id = pg_temp.gid('locked') and user_id = pg_temp.u('lee')), 5,
  'attempts while blocked aren''t logged, so the block doesn''t grow');
select is(private.join_group(pg_temp.u('lee'), pg_temp.gid('locked'), 'secret-pass', '2026-11-18 13:48:59Z'), 'RATE_LIMITED',
  'still blocked one second before 15 minutes after the fifth failure');
select is(private.join_group(pg_temp.u('pat'), pg_temp.gid('locked'), 'secret-pass', '2026-11-18 13:36Z'), 'JOINED',
  'another user isn''t blocked by lee''s attempts');
select is(private.join_group(pg_temp.u('lee'), pg_temp.gid('open'), null, '2026-11-18 13:36Z'), 'JOINED',
  'lee isn''t blocked from other groups');
select is(private.join_group(pg_temp.u('lee'), pg_temp.gid('locked'), 'secret-pass', '2026-11-18 13:49Z'), 'JOINED',
  '10.4 right password after the 15-minute window → joins');
select results_eq($$ select succeeded, created_at from public.group_join_attempts
                     where group_id = pg_temp.gid('locked') and user_id = pg_temp.u('lee') order by created_at desc limit 1 $$,
  $$ values (true, '2026-11-18 13:49Z'::timestamptz) $$, 'the successful join is logged');

-- The block is 15 minutes from the fifth failure, even when the first four were earlier.
select is(private.join_group(pg_temp.u('ray'), pg_temp.gid('locked'), 'w', '2026-11-18 14:00Z'), 'WRONG_PASSWORD', 'ray fails at 14:00');
select is(private.join_group(pg_temp.u('ray'), pg_temp.gid('locked'), 'w', '2026-11-18 14:01Z'), 'WRONG_PASSWORD', 'ray fails at 14:01');
select is(private.join_group(pg_temp.u('ray'), pg_temp.gid('locked'), 'w', '2026-11-18 14:02Z'), 'WRONG_PASSWORD', 'ray fails at 14:02');
select is(private.join_group(pg_temp.u('ray'), pg_temp.gid('locked'), 'w', '2026-11-18 14:03Z'), 'WRONG_PASSWORD', 'ray fails at 14:03');
select is(private.join_group(pg_temp.u('ray'), pg_temp.gid('locked'), 'w', '2026-11-18 14:14Z'), 'WRONG_PASSWORD', 'ray''s fifth failure at 14:14');
select is(private.join_group(pg_temp.u('ray'), pg_temp.gid('locked'), 'secret-pass', '2026-11-18 14:16Z'), 'RATE_LIMITED',
  'at 14:16 only four failures are in the last 15 minutes, but the block runs from the fifth (14:14)');
select is(private.join_group(pg_temp.u('ray'), pg_temp.gid('locked'), 'secret-pass', '2026-11-18 14:28:59Z'), 'RATE_LIMITED',
  'still blocked at 14:28:59');
select is(private.join_group(pg_temp.u('ray'), pg_temp.gid('locked'), 'secret-pass', '2026-11-18 14:29Z'), 'JOINED',
  'free again at 14:29, 15 minutes after the fifth failure');
-- Five failures spread over more than 15 minutes don't block.
do $$ begin
  for i in 0..4 loop
    perform private.join_group(tests.get_supabase_uid('sam'), (select id from g where name = 'locked'), 'w',
                               '2026-11-18 15:00Z'::timestamptz + make_interval(mins => i * 10));
  end loop;
end $$;
select is((select count(*)::int from public.group_join_attempts where user_id = pg_temp.u('sam')), 5,
  'sam failed five times, ten minutes apart');
select is(private.join_group(pg_temp.u('sam'), pg_temp.gid('locked'), 'secret-pass', '2026-11-18 15:41Z'), 'JOINED',
  'five failures spread over 40 minutes don''t block');

-- A full group (R5: 200 members)
insert into g values ('full', private.create_group(pg_temp.u('olive'), 'Big Group', '', null, '2026-11-18 13:30Z'));
update public.groups set member_count = 199 where id = pg_temp.gid('full');
select is(private.join_group(pg_temp.u('nate'), pg_temp.gid('full'), null, '2026-11-18 13:40Z'), 'JOINED',
  'the 200th member can join');
select is((select member_count from public.groups where id = pg_temp.gid('full')), 200, 'the group now has 200 members');
select throws_ok($$ select private.join_group(pg_temp.u('mia'), pg_temp.gid('full'), null, '2026-11-18 13:41Z') $$,
  'P0001', 'GROUP_FULL', 'the 201st → GROUP_FULL');
select is((select count(*)::int from public.group_members where group_id = pg_temp.gid('full') and user_id = pg_temp.u('mia')), 0,
  'and isn''t added');

select tests.authenticate_as('gail');
select is(public.join_group((select id from g where name = 'locked'), 'secret-pass'), 'JOINED',
  'the public wrapper joins with the password');
select throws_ok($$ select private.join_group(tests.get_supabase_uid('mia'), (select id from g where name = 'locked'), 'secret-pass', now()) $$,
  'P0001', 'NOT_ALLOWED', 'a signed-in user can''t join as someone else');
select tests.clear_authentication();
reset role;

-- set_group_password (R5: existing members stay) --------------------------------------------
select lives_ok($$ select private.set_group_password(pg_temp.u('olive'), pg_temp.gid('open'), 'dawn-chorus') $$,
  'the owner locks the open group');
select ok((select has_password from public.groups where id = pg_temp.gid('open'))
          and exists (select 1 from public.group_secrets where group_id = pg_temp.gid('open')),
  'it is locked with a stored hash');
select is((select count(*)::int from public.group_members where group_id = pg_temp.gid('open') and user_id = pg_temp.u('mia')), 1,
  'existing members stay when a password is set');
select is(private.join_group(pg_temp.u('sam'), pg_temp.gid('open'), null, '2026-11-18 16:00Z'), 'WRONG_PASSWORD',
  'newcomers now need the password');
select lives_ok($$ select private.set_group_password(pg_temp.u('olive'), pg_temp.gid('open'), 'new-chorus') $$,
  'the owner changes the password');
select is(private.join_group(pg_temp.u('sam'), pg_temp.gid('open'), 'dawn-chorus', '2026-11-18 16:01Z'), 'WRONG_PASSWORD',
  'the old password no longer works');
select throws_ok($$ select private.set_group_password(pg_temp.u('olive'), pg_temp.gid('open'), 'abc') $$,
  'P0001', 'INVALID_INPUT', 'a short password is refused');
select throws_ok($$ select private.set_group_password(pg_temp.u('mia'), pg_temp.gid('open'), null) $$,
  'P0001', 'NOT_GROUP_ADMIN', 'a member can''t change the password');
select lives_ok($$ select private.set_group_password(pg_temp.u('olive'), pg_temp.gid('open'), null) $$,
  'the owner removes the password');
select ok((select not has_password from public.groups where id = pg_temp.gid('open'))
          and not exists (select 1 from public.group_secrets where group_id = pg_temp.gid('open')),
  'it is open again and the hash is gone');
select is(private.join_group(pg_temp.u('sam'), pg_temp.gid('open'), null, '2026-11-18 16:02Z'), 'JOINED',
  'anyone can join again without a password');

-- Members: the list, RLS and the muted flag ----------------------------------------------------
-- open: olive (owner), mia, kiri, lee, sam.
select results_eq(
  $$ select display_name, role, joined_at from private.group_members(pg_temp.u('mia'), pg_temp.gid('open')) $$,
  $$ values ('Olive'::text, 'owner'::text, '2026-11-18 13:30Z'::timestamptz), ('Mia', 'member', '2026-11-18 13:31Z'),
            ('Kiri', 'member', '2026-11-18 13:33Z'), ('Lee', 'member', '2026-11-18 13:36Z'), ('Sam', 'member', '2026-11-18 16:02Z') $$,
  'group_members lists the owner first, then members by joining time');
select ok((select bool_and(avatar_path is null) from private.group_members(pg_temp.u('mia'), pg_temp.gid('open'))),
  'group_members returns avatar paths (none yet)');
select throws_ok($$ select * from private.group_members(pg_temp.u('nate'), pg_temp.gid('open')) $$,
  'P0001', 'NOT_MEMBER', '10.4 non-member calls group_members → NOT_MEMBER');

select tests.authenticate_as('mia');
select is((select count(*)::int from public.group_members where group_id = (select id from g where name = 'open')), 5,
  'a member reads her group''s members');
select is((select count(*)::int from public.group_members where group_id = (select id from g where name = 'locked')), 0,
  'she can''t read another group''s members');
-- 5 in her group, and in Lou's updates (6.1l, every account is in it) only her own row.
select is((select count(*)::int from public.group_members), 6, 'only her groups'' members are visible at all');
select ok(private.is_group_member((select id from g where name = 'open')), 'the policy helper says she''s a member of open');
select ok(not private.is_group_member((select id from g where name = 'locked')), 'and not of locked');
update public.group_members set muted = true where group_id = (select id from g where name = 'open') and user_id = (select auth.uid());
update public.group_members set muted = true where group_id = (select id from g where name = 'open') and user_id = tests.get_supabase_uid('olive');
select throws_ok($$ update public.group_members set role = 'owner' where user_id = (select auth.uid()) $$, '42501', null,
  'she can''t change her role');
select throws_ok($$ insert into public.group_members (group_id, user_id) values ((select id from g where name = 'locked'), (select auth.uid())) $$,
  '42501', null, 'she can''t add herself to a group directly');
select throws_ok($$ delete from public.group_members where user_id = (select auth.uid()) $$, '42501', null,
  'she can''t delete memberships directly');
select is((select count(*)::int from public.group_members m join public.groups gr on gr.id = m.group_id where gr.name = 'Early Readers'), 5,
  'members can join groups to members (the policy helper isn''t recursive)');
select tests.clear_authentication();
reset role;
select results_eq(
  $$ select user_id, muted from public.group_members where group_id = pg_temp.gid('open') and user_id in (pg_temp.u('mia'), pg_temp.u('olive')) order by joined_at $$,
  $$ values (pg_temp.u('olive'), false), (pg_temp.u('mia'), true) $$,
  'she muted the group for herself; olive''s flag is untouched');

select tests.authenticate_as('nate');
select is((select count(*)::int from public.group_members where group_id = (select id from g where name = 'open')), 0,
  'a non-member reads no members');
select tests.clear_authentication();
reset role;

-- leave, transfer, remove, delete (10.4) ----------------------------------------------------
select lives_ok($$ select private.leave_group(pg_temp.u('kiri'), pg_temp.gid('open')) $$, 'a member leaves');
select ok((select member_count from public.groups where id = pg_temp.gid('open')) = 4
          and not exists (select 1 from public.group_members where group_id = pg_temp.gid('open') and user_id = pg_temp.u('kiri')),
  'her membership is gone and member_count -1');
select throws_ok($$ select private.leave_group(pg_temp.u('kiri'), pg_temp.gid('open')) $$,
  'P0001', 'NOT_MEMBER', 'leaving a group you''re not in → NOT_MEMBER');
select throws_ok($$ select private.leave_group(pg_temp.u('olive'), pg_temp.gid('open')) $$,
  'P0001', 'OWNER_MUST_TRANSFER', '10.4 owner leaves while others remain → OWNER_MUST_TRANSFER');
insert into g values ('solo', private.create_group(pg_temp.u('nate'), 'Just Nate', '', 'solo-pass', '2026-11-18 13:30Z'));
select lives_ok($$ select private.leave_group(pg_temp.u('nate'), pg_temp.gid('solo')) $$, 'the last member leaves');
select is((select count(*)::int from public.groups where id = pg_temp.gid('solo'))
          + (select count(*)::int from public.group_secrets where group_id = pg_temp.gid('solo')), 0,
  '10.4 last member leaves → group deleted (with its secret)');

select throws_ok($$ select private.transfer_group_ownership(pg_temp.u('mia'), pg_temp.gid('open'), pg_temp.u('mia')) $$,
  'P0001', 'NOT_OWNER', 'a member can''t take ownership');
select throws_ok($$ select private.transfer_group_ownership(pg_temp.u('olive'), pg_temp.gid('open'), pg_temp.u('nate')) $$,
  'P0001', 'NOT_MEMBER', 'ownership can''t go to a non-member');
select throws_ok($$ select private.transfer_group_ownership(pg_temp.u('olive'), pg_temp.gid('open'), pg_temp.u('olive')) $$,
  'P0001', 'INVALID_INPUT', 'the owner can''t transfer to herself');
select lives_ok($$ select private.transfer_group_ownership(pg_temp.u('olive'), pg_temp.gid('open'), pg_temp.u('mia')) $$,
  'the owner hands the group to mia');
select results_eq(
  $$ select (select owner_id from public.groups where id = pg_temp.gid('open')),
            (select role from public.group_members where group_id = pg_temp.gid('open') and user_id = pg_temp.u('mia')),
            (select role from public.group_members where group_id = pg_temp.gid('open') and user_id = pg_temp.u('olive')) $$,
  $$ values (pg_temp.u('mia'), 'owner'::text, 'admin'::text) $$,
  'mia is the owner in both places; olive is now an admin (6.1b)');
select throws_ok($$ select private.delete_group(pg_temp.u('olive'), pg_temp.gid('open')) $$,
  'P0001', 'NOT_OWNER', 'the old owner has no owner rights');

select throws_ok($$ select private.remove_group_member(pg_temp.u('sam'), pg_temp.gid('open'), pg_temp.u('lee')) $$,
  'P0001', 'NOT_GROUP_ADMIN', '10.4 a member (not owner or admin) calls remove_group_member → NOT_GROUP_ADMIN');
select lives_ok($$ select private.remove_group_member(pg_temp.u('mia'), pg_temp.gid('open'), pg_temp.u('lee')) $$,
  'the owner removes a member');
select ok((select member_count from public.groups where id = pg_temp.gid('open')) = 3
          and not exists (select 1 from public.group_members where group_id = pg_temp.gid('open') and user_id = pg_temp.u('lee')),
  'the member is gone and member_count -1');
select throws_ok($$ select private.remove_group_member(pg_temp.u('mia'), pg_temp.gid('open'), pg_temp.u('lee')) $$,
  'P0001', 'NOT_MEMBER', 'removing a non-member → NOT_MEMBER');
select throws_ok($$ select private.remove_group_member(pg_temp.u('mia'), pg_temp.gid('open'), pg_temp.u('mia')) $$,
  'P0001', 'INVALID_INPUT', 'the owner can''t remove herself (she leaves or transfers)');

select throws_ok($$ select private.delete_group(pg_temp.u('gail'), pg_temp.gid('locked')) $$,
  'P0001', 'NOT_OWNER', 'a member can''t delete the group');
select lives_ok($$ select private.delete_group(pg_temp.u('olive'), pg_temp.gid('locked')) $$, 'the owner deletes the group');
select is((select count(*)::int from public.group_secrets where group_id = pg_temp.gid('locked'))
          + (select count(*)::int from public.group_members where group_id = pg_temp.gid('locked'))
          + (select count(*)::int from public.group_join_attempts where group_id = pg_temp.gid('locked')), 0,
  'its secret, members and attempts go with it');

-- Today in this group (R5) ------------------------------------------------------------------
delete from public.studies;
insert into public.studies (study_date, title, express_url) values
  ('2026-11-17', 'Yesterday', 'https://new.express.adobe.com/webpage/t17'),
  ('2026-11-18', 'Today', 'https://new.express.adobe.com/webpage/t18'),
  ('2026-11-19', 'Tomorrow', 'https://new.express.adobe.com/webpage/t19');
insert into g values ('today', private.create_group(pg_temp.u('olive'), 'Daily Readers', '', null, '2026-11-18 08:00Z'));
select private.join_group(pg_temp.u('mia'), pg_temp.gid('today'), null, '2026-11-18 08:01Z');
select private.join_group(pg_temp.u('kiri'), pg_temp.gid('today'), null, '2026-11-18 08:02Z');
select private.join_group(pg_temp.u('pat'), pg_temp.gid('today'), null, '2026-11-18 08:03Z');
insert into public.study_views (user_id, study_id, read_on, total_seconds, completed, completed_at) values
  (pg_temp.u('olive'), (select id from public.studies where study_date = '2026-11-18'), '2026-11-18', 30, true, '2026-11-18 09:00Z'),
  (pg_temp.u('mia'), (select id from public.studies where study_date = '2026-11-17'), '2026-11-17', 30, true, '2026-11-17 09:00Z'),
  (pg_temp.u('mia'), (select id from public.studies where study_date = '2026-11-18'), '2026-11-18', 10, false, null),
  (pg_temp.u('kiri'), (select id from public.studies where study_date = '2026-11-19'), '2026-11-19', 30, true, '2026-11-18 10:00Z'),
  (pg_temp.u('pat'), (select id from public.studies where study_date = '2026-11-19'), '2026-11-19', 30, true, '2026-11-18 10:00Z');

select results_eq(
  $$ select title, member_count, completed_count, completed_user_ids
       from private.group_today(pg_temp.u('olive'), pg_temp.gid('today'), '2026-11-18 13:30Z') $$,
  $$ values ('Today'::text, 4, 2, array[pg_temp.u('olive'), pg_temp.u('kiri')]) $$,
  'today: olive (her 18th) and kiri (her 19th, UTC+14) count; mia read only yesterday''s and hasn''t finished today''s; pat read tomorrow''s early');
select is((select study_id from private.group_today(pg_temp.u('olive'), pg_temp.gid('today'), '2026-11-18 13:30Z')),
  (select id from public.studies where study_date = '2026-11-18'), 'the study is the caller''s today');
select is((select title from private.group_today(pg_temp.u('kiri'), pg_temp.gid('today'), '2026-11-18 13:30Z')), 'Tomorrow',
  'for kiri (UTC+14) today''s study is the 19th');
select throws_ok($$ select * from private.group_today(pg_temp.u('nate'), pg_temp.gid('today'), '2026-11-18 13:30Z') $$,
  'P0001', 'NOT_MEMBER', 'a non-member can''t see Today in this group');
delete from public.studies where study_date = '2026-11-18';
select results_eq(
  $$ select study_id, title, completed_count from private.group_today(pg_temp.u('olive'), pg_temp.gid('today'), '2026-11-18 13:30Z') $$,
  $$ values (null::uuid, null::text, 1) $$,
  'with no study today there is still one row (kiri''s 19th still counts)');

-- Housekeeping: attempts older than 7 days are purged -----------------------------------------
insert into public.group_join_attempts (group_id, user_id, succeeded, created_at) values
  (pg_temp.gid('open'), pg_temp.u('nate'), false, '2026-11-10 13:29Z'),
  (pg_temp.gid('open'), pg_temp.u('nate'), false, '2026-11-12 13:30Z');
select is(private.purge_group_join_attempts('2026-11-18 13:30Z'), 1, 'one attempt is older than 7 days');
select is((select count(*)::int from public.group_join_attempts where user_id = pg_temp.u('nate') and group_id = pg_temp.gid('open')), 1,
  'the 6-day-old attempt stays');
select is((select count(*)::int from cron.job where jobname = 'purge-group-join-attempts' and command like '%private.purge_group_join_attempts%'), 1,
  'pg_cron runs the purge');

select * from finish();
rollback;
