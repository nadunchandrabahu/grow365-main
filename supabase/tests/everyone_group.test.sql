-- "Lou's updates" (6.1l, the human's request and decisions, 2026-12-14; SPEC R16, §4, §5, §6): the
-- one group every account is in. Read only: only accounts on its posters list (server only, empty
-- until the human names them) may post, and only top-level messages; nobody replies or shares an
-- "I did it" there. Nobody can leave it (muting works), and it has no owner, so nobody manages it
-- from the app. It has no 200-member cap. Its members can't see who else is in it: only the
-- posters (whose names their updates need) and themselves; "who read today" is left empty.
-- RPC bodies run as the server at fixed times on 2026-11-18. Rolled back at the end.
begin;
select plan(50);

delete from vault.secrets where name in ('notify_group_post_url', 'notify_group_post_secret');
-- The local seed makes Bob a poster (for the Maestro flow); these tests name their own.
delete from public.group_posters;

create function pg_temp.lou() returns uuid language sql stable as $$
  select g.id from public.groups g where g.everyone;
$$;
grant execute on function pg_temp.lou() to authenticated, anon;
create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
grant execute on function pg_temp.u(text) to authenticated;

-- The group itself --------------------------------------------------------------------------------
select has_column('public', 'groups', 'everyone', 'groups.everyone exists');
select is((select count(*)::int from public.groups where everyone), 1, 'there is exactly one everyone''s group');
select results_eq(
  $$ select name, description, owner_id, has_password from public.groups where everyone $$,
  $$ values ('Lou''s updates'::text, 'Updates by Lucien Fortier'::text, null::uuid, false) $$,
  'it is "Lou''s updates", "Updates by Lucien Fortier", with no owner and no password');
select throws_ok(
  $$ insert into public.groups (name, everyone) values ('Second Everyone', true) $$,
  '23505', null, 'a second everyone''s group is refused');
select throws_ok(
  $$ insert into public.groups (name) values ('No Owner Group') $$,
  '23514', null, 'any other group still needs an owner');
select is(
  (select count(*)::int from public.profiles p
    where not exists (select 1 from public.group_members m
                       where m.group_id = pg_temp.lou() and m.user_id = p.id)),
  0, 'every account is in it (the seed''s too)');
select is((select member_count from public.groups where everyone),
  (select count(*)::int from public.group_members where group_id = pg_temp.lou()),
  'its member count matches its members');

-- New accounts join at sign-up ---------------------------------------------------------------------
select tests.create_grow365_user('amy', 'Amy', 'UTC');
select tests.create_grow365_user('ben', 'Ben', 'UTC');
select tests.create_grow365_user('lou', 'Lucien Fortier', 'UTC');
select tests.create_grow365_user('cal', 'Cal', 'UTC');
select results_eq(
  $$ select role from public.group_members where group_id = pg_temp.lou() and user_id = pg_temp.u('amy') $$,
  $$ values ('member'::text) $$, 'a new account is a member of it straight away');
select is(
  (select count(*)::int from public.group_members m join public.groups g on g.id = m.group_id
    where m.user_id = pg_temp.u('amy')),
  1, '... and of no other group');

-- No 200-member cap -------------------------------------------------------------------------------
select lives_ok($$ update public.groups set member_count = 250 where everyone $$,
  'it can hold more than 200 members');
update public.groups set member_count = (select count(*) from public.group_members where group_id = pg_temp.lou())
 where everyone;
create temp table g (name text primary key, id uuid);
grant select on g to authenticated;
insert into g values ('club', private.create_group(pg_temp.u('cal'), 'Cal Club', '', null, '2026-11-18 08:00Z'));
select throws_ok($$ update public.groups set member_count = 201 where id = (select id from g where name = 'club') $$,
  '23514', null, 'other groups keep the 200 cap');

-- The posters list ---------------------------------------------------------------------------------
select has_table('public', 'group_posters', 'public.group_posters exists');
select ok((select relrowsecurity from pg_class where oid = 'public.group_posters'::regclass),
  'RLS is on for group_posters');
-- The migration adds no posters (the human names them later); the local seed adds Bob for Maestro.
select is((select count(*)::int from public.group_posters where user_id = pg_temp.u('amy')), 0,
  'a new account isn''t a poster');
select throws_ok(
  $$ insert into public.group_posters (group_id, user_id) values ((select id from g where name = 'club'), pg_temp.u('cal')) $$,
  '23514', null, 'posters are only for the everyone''s group');
insert into public.group_posters (group_id, user_id) values (pg_temp.lou(), pg_temp.u('lou'));

-- Posting -----------------------------------------------------------------------------------------
create temp table p (name text primary key, id uuid);
grant select on p to authenticated;
select throws_ok(
  $$ select private.create_group_post(pg_temp.u('amy'), pg_temp.lou(), 'message', 'Hello all', null, null, '2026-11-18 09:00Z') $$,
  'P0001', 'READ_ONLY_GROUP', 'a member can''t post (READ_ONLY_GROUP)');
select throws_ok(
  $$ select private.create_group_post(pg_temp.u('amy'), pg_temp.lou(), 'prayer', 'Pray for me', null, null, '2026-11-18 09:00Z') $$,
  'P0001', 'READ_ONLY_GROUP', '... nor a prayer request');
select lives_ok(
  $$ insert into p values ('update', private.create_group_post(pg_temp.u('lou'), pg_temp.lou(), 'message',
       'Welcome to Grow365', null, null, '2026-11-18 09:05Z')) $$,
  'a poster posts an update');
select throws_ok(
  $$ select private.create_group_post(pg_temp.u('amy'), pg_temp.lou(), 'message', 'Thanks!', null,
       (select id from p where name = 'update'), '2026-11-18 09:10Z') $$,
  'P0001', 'READ_ONLY_GROUP', 'a member can''t reply to it');
select throws_ok(
  $$ select private.create_group_post(pg_temp.u('lou'), pg_temp.lou(), 'message', 'And more', null,
       (select id from p where name = 'update'), '2026-11-18 09:10Z') $$,
  'P0001', 'INVALID_INPUT', 'nobody replies there, the poster included');
select throws_ok(
  $$ select private.create_group_post(pg_temp.u('lou'), pg_temp.lou(), 'question', 'A question?', null, null, '2026-11-18 09:10Z') $$,
  'P0001', 'INVALID_INPUT', 'a poster posts messages only');
select throws_ok(
  $$ insert into public.group_posts (group_id, author_id, kind, body) values (pg_temp.lou(), pg_temp.u('amy'), 'message', 'Sneaky') $$,
  'P0001', 'READ_ONLY_GROUP', 'the rule holds for any write, not only the RPC');
select lives_ok(
  $$ select private.create_group_post(pg_temp.u('cal'), (select id from g where name = 'club'), 'message', 'Fine here', null, null, '2026-11-18 09:00Z') $$,
  'nothing changes in other groups');
select lives_ok(
  $$ select private.edit_group_post(pg_temp.u('lou'), (select id from p where name = 'update'), 'Welcome to Grow365!', '2026-11-18 09:06Z') $$,
  'the poster can still edit an update within 15 minutes');

-- "I did it" isn't shared there -------------------------------------------------------------------
delete from public.studies;
insert into public.studies (study_date, title, express_url) values
  ('2026-11-18', 'Today', 'https://new.express.adobe.com/webpage/e18');
select throws_ok(
  $$ select * from private.record_practice(pg_temp.u('amy'), (select id from public.studies where title = 'Today'),
       'Did it', array[pg_temp.lou()], '2026-11-18 10:00Z') $$,
  'P0001', 'READ_ONLY_GROUP', 'an "I did it" can''t be shared there');
select is((select count(*)::int from public.practice_reports where user_id = pg_temp.u('amy')), 0,
  '... and nothing is kept');
select throws_ok(
  $$ select * from private.record_practice(pg_temp.u('lou'), (select id from public.studies where title = 'Today'),
       'Did it', array[pg_temp.lou()], '2026-11-18 10:00Z') $$,
  'P0001', 'READ_ONLY_GROUP', '... not even by a poster');

-- Reading -----------------------------------------------------------------------------------------
select tests.authenticate_as('amy');
select is((select count(*)::int from public.group_posts where group_id = pg_temp.lou()), 1,
  'a member reads the updates');
select results_eq(
  $$ select user_id from public.group_members(pg_temp.lou()) order by user_id $$,
  $$ select unnest(array[pg_temp.u('amy'), pg_temp.u('lou')]) order by 1 $$,
  'its member list holds only the posters and the caller');
select results_eq(
  $$ select user_id from public.group_members where group_id = pg_temp.lou() order by user_id $$,
  $$ select unnest(array[pg_temp.u('amy'), pg_temp.u('lou')]) order by 1 $$,
  'reading group_members directly: the same, nobody else');
select is((select count(*)::int from public.group_members where group_id = (select id from g where name = 'club')), 0,
  'and nothing of groups she isn''t in');
select results_eq($$ select group_id from public.group_posters $$, $$ select null::uuid where false $$,
  'she isn''t a poster, so she reads no poster rows');
select results_eq(
  $$ select private.sees_member(pg_temp.lou(), pg_temp.u('amy')), private.sees_member(pg_temp.lou(), pg_temp.u('lou')),
            private.sees_member(pg_temp.lou(), pg_temp.u('ben')) $$,
  $$ values (true, true, false) $$, 'sees_member: herself and the poster, not another member');
select results_eq(
  $$ select completed_count, completed_user_ids from public.group_today(pg_temp.lou()) $$,
  $$ values (0, '{}'::uuid[]) $$, '"who read today" stays empty there');
select tests.clear_authentication();
reset role;
select tests.authenticate_as('lou');
select results_eq($$ select group_id from public.group_posters $$, $$ values (pg_temp.lou()) $$,
  'a poster reads her own poster row');
select throws_ok($$ insert into public.group_posters (group_id, user_id) values (pg_temp.lou(), pg_temp.u('amy')) $$,
  '42501', null, 'nobody adds posters from the app');
select tests.clear_authentication();
reset role;
select tests.authenticate_as('cal');
select is((select count(*)::int from public.group_members where group_id = (select id from g where name = 'club')), 1,
  'other groups still list every member');
select tests.clear_authentication();
reset role;
set local role anon;
select throws_ok($$ select * from public.group_posters $$, '42501', null, 'anon can''t read group_posters');
reset role;

-- Leaving and managing ----------------------------------------------------------------------------
select throws_ok($$ select private.leave_group(pg_temp.u('amy'), pg_temp.lou()) $$,
  'P0001', 'CANT_LEAVE', 'nobody can leave it (CANT_LEAVE)');
select tests.authenticate_as('amy');
select lives_ok($$ update public.group_members set muted = true where group_id = pg_temp.lou() and user_id = pg_temp.u('amy') $$,
  '... but a member can mute it');
select tests.clear_authentication();
reset role;
select is((select muted from public.group_members where group_id = pg_temp.lou() and user_id = pg_temp.u('amy')), true,
  '... and it is muted');
select throws_ok($$ select private.update_group(pg_temp.u('lou'), pg_temp.lou(), 'Renamed', '') $$,
  'P0001', 'NOT_GROUP_ADMIN', 'nobody renames it from the app, a poster included');
select throws_ok($$ select private.delete_group(pg_temp.u('lou'), pg_temp.lou()) $$,
  'P0001', 'NOT_OWNER', 'nobody deletes it');
select throws_ok($$ select private.remove_group_member(pg_temp.u('lou'), pg_temp.lou(), pg_temp.u('amy')) $$,
  'P0001', 'NOT_GROUP_ADMIN', 'nobody removes its members');

-- Unread counts and account deletion --------------------------------------------------------------
-- Ben joined before the update (accounts made in this test join at the real time).
update public.group_members set joined_at = '2026-11-18 08:00Z'
 where group_id = pg_temp.lou() and user_id = pg_temp.u('ben');
select results_eq(
  $$ select discussion from private.group_unread_counts(pg_temp.u('ben'), '2026-11-18 12:00Z') where group_id = pg_temp.lou() $$,
  $$ values (1) $$, 'an update counts as unread in Discussion');
select lives_ok($$ delete from auth.users where id = (select pg_temp.u('ben')) $$, 'a member''s account can still be deleted');
select lives_ok($$ delete from auth.users where id = (select pg_temp.u('lou')) $$, '... and a poster''s');
select results_eq(
  $$ select (select count(*)::int from public.groups where everyone),
            (select count(*)::int from public.group_posters),
            (select member_count from public.groups where everyone)
              = (select count(*)::int from public.group_members where group_id = pg_temp.lou()) $$,
  $$ values (1, 0, true) $$, 'the group stays, the poster row goes, and the count follows');

-- Helpers stay with the server ---------------------------------------------------------------------
select ok(
  not has_function_privilege('authenticated', 'private.join_everyone_group(uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.guard_everyone_posts()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.group_posters_everyone_only()', 'EXECUTE'),
  'join_everyone_group, guard_everyone_posts and group_posters_everyone_only are server-only');
select ok(not has_function_privilege('anon', 'private.sees_member(uuid, uuid)', 'EXECUTE'),
  'anon can''t call sees_member');

select * from finish();
rollback;
