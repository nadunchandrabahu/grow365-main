-- Group admins and "deleted by an admin" placeholders (task 6.1b; SPEC R5, R6, R10, §6, §10.4).
-- RPC bodies run as the server with fixed instants around T = 2026-11-18 13:30 UTC; RLS, the
-- public wrappers and anon run as clients.
begin;
select plan(104);

delete from public.studies;
insert into public.studies (study_date, title, express_url) values
  ('2026-11-18', 'Today', 'https://new.express.adobe.com/webpage/a18');
create temp table ids as select (select id from public.studies where study_date = '2026-11-18') as s18;
grant select on ids to authenticated, anon;

-- ola owns g1; ada and abe become admins; max and meg are members; nia owns g2 and isn't in g1;
-- moe is a moderator (ministry staff) and in no group.
select tests.create_grow365_user('ola', 'Ola', 'UTC');
select tests.create_grow365_user('ada', 'Ada', 'UTC');
select tests.create_grow365_user('abe', 'Abe', 'UTC');
select tests.create_grow365_user('max', 'Max', 'UTC');
select tests.create_grow365_user('meg', 'Meg', 'UTC');
select tests.create_grow365_user('nia', 'Nia', 'UTC');
select tests.create_grow365_user('moe', 'Moe', 'UTC');
update public.profiles set is_moderator = true where id = tests.get_supabase_uid('moe');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create temp table g (name text primary key, id uuid);
create temp table p (name text primary key, id uuid);
grant select, insert on g, p to authenticated, anon;
create function pg_temp.gid(p_name text) returns uuid language sql stable as $$ select id from g where name = p_name $$;
create function pg_temp.pid(p_name text) returns uuid language sql stable as $$ select id from p where name = p_name $$;
create function pg_temp.role(p_group text, p_user text) returns text language sql stable as $$
  select role from public.group_members where group_id = pg_temp.gid(p_group) and user_id = pg_temp.u(p_user);
$$;

insert into g values ('g1', private.create_group(pg_temp.u('ola'), 'Psalms Group', '', null, '2026-11-18 08:00Z'));
insert into g values ('g2', private.create_group(pg_temp.u('nia'), 'Other Group', '', null, '2026-11-18 08:00Z'));
select private.join_group(pg_temp.u('ada'), pg_temp.gid('g1'), null, '2026-11-18 08:01Z');
select private.join_group(pg_temp.u('abe'), pg_temp.gid('g1'), null, '2026-11-18 08:02Z');
select private.join_group(pg_temp.u('max'), pg_temp.gid('g1'), null, '2026-11-18 08:03Z');
select private.join_group(pg_temp.u('meg'), pg_temp.gid('g1'), null, '2026-11-18 08:04Z');

-- Schema ------------------------------------------------------------------------------------------
select has_column('public', 'group_posts', 'removed_at', 'group_posts records when a post was removed');
select has_column('public', 'group_posts', 'removed_by', 'and by whom');
select has_table('public', 'group_post_removals', 'group_post_removals exists');
select ok((select relrowsecurity from pg_class where oid = 'public.group_post_removals'::regclass),
  'RLS is on for group_post_removals');
select is_empty(
  $$ select r from unnest(array['anon', 'authenticated']) r
      where has_table_privilege(r, 'public.group_post_removals', 'SELECT, INSERT, UPDATE, DELETE') $$,
  'client roles have no privileges on group_post_removals');
select throws_ok(
  $$ insert into public.group_members (group_id, user_id, role) values (pg_temp.gid('g2'), pg_temp.u('ola'), 'boss') $$,
  '23514', null, 'roles are owner, admin or member only');

-- set_group_admin (owner only) -------------------------------------------------------------------
select lives_ok($$ select private.set_group_admin(pg_temp.u('ola'), pg_temp.gid('g1'), pg_temp.u('ada'), true) $$,
  '10.4 owner makes a member an admin → allowed');
select is(pg_temp.role('g1', 'ada'), 'admin', 'ada is an admin');
select lives_ok($$ select private.set_group_admin(pg_temp.u('ola'), pg_temp.gid('g1'), pg_temp.u('ada'), true) $$,
  'making her an admin again is fine');
select is(pg_temp.role('g1', 'ada'), 'admin', 'and changes nothing');
select private.set_group_admin(pg_temp.u('ola'), pg_temp.gid('g1'), pg_temp.u('abe'), true);
select throws_ok($$ select private.set_group_admin(pg_temp.u('ada'), pg_temp.gid('g1'), pg_temp.u('max'), true) $$,
  'P0001', 'NOT_OWNER', '10.4 admin makes admins → NOT_OWNER');
select throws_ok($$ select private.set_group_admin(pg_temp.u('ada'), pg_temp.gid('g1'), pg_temp.u('abe'), false) $$,
  'P0001', 'NOT_OWNER', 'an admin can''t remove admins');
select throws_ok($$ select private.set_group_admin(pg_temp.u('max'), pg_temp.gid('g1'), pg_temp.u('max'), true) $$,
  'P0001', 'NOT_OWNER', 'a member can''t make himself an admin');
select throws_ok($$ select private.set_group_admin(pg_temp.u('nia'), pg_temp.gid('g1'), pg_temp.u('max'), true) $$,
  'P0001', 'NOT_OWNER', 'a non-member (who owns another group) can''t either');
select throws_ok($$ select private.set_group_admin(pg_temp.u('ola'), gen_random_uuid(), pg_temp.u('max'), true) $$,
  'P0001', 'NOT_OWNER', 'a missing group → NOT_OWNER');
select throws_ok($$ select private.set_group_admin(pg_temp.u('ola'), pg_temp.gid('g1'), pg_temp.u('ola'), false) $$,
  'P0001', 'INVALID_INPUT', 'the owner can''t change her own role');
select throws_ok($$ select private.set_group_admin(pg_temp.u('ola'), pg_temp.gid('g1'), null, true) $$,
  'P0001', 'INVALID_INPUT', 'no member → INVALID_INPUT');
select throws_ok($$ select private.set_group_admin(pg_temp.u('ola'), pg_temp.gid('g1'), pg_temp.u('max'), null) $$,
  'P0001', 'INVALID_INPUT', 'no choice → INVALID_INPUT');
select throws_ok($$ select private.set_group_admin(pg_temp.u('ola'), pg_temp.gid('g1'), pg_temp.u('nia'), true) $$,
  'P0001', 'NOT_MEMBER', 'a non-member can''t be made an admin');
select is(pg_temp.role('g1', 'max'), 'member', 'refused calls change nothing');

select tests.authenticate_as('ola');
select lives_ok($$ select public.set_group_admin((select id from g where name = 'g1'), tests.get_supabase_uid('meg'), true) $$,
  'the public wrapper makes meg an admin');
select lives_ok($$ select public.set_group_admin((select id from g where name = 'g1'), tests.get_supabase_uid('meg'), false) $$,
  'and a member again');
select tests.clear_authentication();
reset role;
select is(pg_temp.role('g1', 'meg'), 'member', 'meg is a member again');
select tests.authenticate_as('max');
select throws_ok($$ select private.set_group_admin(tests.get_supabase_uid('ola'), (select id from g where name = 'g1'), tests.get_supabase_uid('max'), true) $$,
  'P0001', 'NOT_ALLOWED', 'a signed-in user can''t act as the owner');
select tests.clear_authentication();
reset role;
set local role anon;
select throws_ok($$ select public.set_group_admin((select id from g where name = 'g1'), tests.get_supabase_uid('max'), true) $$,
  '42501', null, 'anon can''t call set_group_admin');
reset role;

-- The members list: owner, admins, members ------------------------------------------------------
select results_eq(
  $$ select display_name, role from private.group_members(pg_temp.u('max'), pg_temp.gid('g1')) $$,
  $$ values ('Ola'::text, 'owner'::text), ('Ada', 'admin'), ('Abe', 'admin'), ('Max', 'member'), ('Meg', 'member') $$,
  'group_members lists the owner, then admins, then members, each by joining time');

-- Deleting posts: placeholders (the human's rule) -----------------------------------------------
insert into p values ('max-msg', private.create_group_post(pg_temp.u('max'), pg_temp.gid('g1'), 'message',
  'Psalm 1 stood out to me.', (select s18 from ids), null, '2026-11-18 13:30Z'));
insert into p values ('meg-reply', private.create_group_post(pg_temp.u('meg'), pg_temp.gid('g1'), 'message',
  'Me too.', null, pg_temp.pid('max-msg'), '2026-11-18 13:31Z'));
insert into p values ('max-prayer', private.create_group_post(pg_temp.u('max'), pg_temp.gid('g1'), 'prayer',
  'Please pray for my exams.', null, null, '2026-11-18 13:32Z'));
insert into p values ('ada-msg', private.create_group_post(pg_temp.u('ada'), pg_temp.gid('g1'), 'message',
  'Admin note.', null, null, '2026-11-18 13:33Z'));
insert into p values ('ola-msg', private.create_group_post(pg_temp.u('ola'), pg_temp.gid('g1'), 'message',
  'Welcome, everyone.', null, null, '2026-11-18 13:34Z'));
insert into p values ('meg-msg', private.create_group_post(pg_temp.u('meg'), pg_temp.gid('g1'), 'message',
  'Morning all.', null, null, '2026-11-18 13:35Z'));
insert into p values ('max-q', private.create_group_post(pg_temp.u('max'), pg_temp.gid('g1'), 'question',
  'A rude question.', null, null, '2026-11-18 13:36Z'));
insert into p values ('max-msg2', private.create_group_post(pg_temp.u('max'), pg_temp.gid('g1'), 'message',
  'Another one.', null, null, '2026-11-18 13:37Z'));
select private.set_prayed(pg_temp.u('meg'), pg_temp.pid('max-prayer'), true, '2026-11-18 13:40Z');
select private.report_content(pg_temp.u('meg'), 'post', pg_temp.pid('max-q'), 'Unkind', '2026-11-18 13:41Z');
select ok(private.has_interaction(pg_temp.u('max'), (select s18 from ids)), 'max''s linked post is an interaction (R2)');

select lives_ok($$ select private.delete_group_post(pg_temp.u('ada'), pg_temp.pid('max-msg'), '2026-11-18 14:00Z') $$,
  '10.4 admin deletes any post → allowed');
select results_eq(
  $$ select body, study_id, deleted_at, removed_at, removed_by from public.group_posts where id = pg_temp.pid('max-msg') $$,
  $$ values (''::text, null::uuid, null::timestamptz, '2026-11-18 14:00Z'::timestamptz, pg_temp.u('ada')) $$,
  '10.4 admin deletes any post → a placeholder stays: no text, no study link, removed by ada');
select results_eq(
  $$ select body, study_id, removed_by, removed_at from public.group_post_removals where post_id = pg_temp.pid('max-msg') $$,
  $$ values ('Psalm 1 stood out to me.'::text, (select s18 from ids), pg_temp.u('ada'), '2026-11-18 14:00Z'::timestamptz) $$,
  '10.4 admin deletes any post → original text only in group_post_removals');
select is((select deleted_at from public.group_posts where id = pg_temp.pid('meg-reply')), null::timestamptz,
  'its reply stays');
select ok(not private.has_interaction(pg_temp.u('max'), (select s18 from ids)),
  'the removed post no longer counts as max''s interaction with the study');
select tests.authenticate_as('meg');
select results_eq(
  $$ select body, removed_at is not null from public.group_posts where id = (select id from p where name = 'max-msg') $$,
  $$ values (''::text, true) $$,
  'members still read the placeholder, with no text');
select is((select count(*)::int from public.group_posts where parent_id = (select id from p where name = 'max-msg')), 1,
  'and the reply under it');
select throws_ok($$ select * from public.group_post_removals $$, '42501', null,
  '10.4 any client role reads group_post_removals → permission denied (member)');
select tests.clear_authentication();
reset role;
select tests.authenticate_as('ada');
select throws_ok($$ select * from public.group_post_removals $$, '42501', null,
  '10.4 any client role reads group_post_removals → permission denied (the admin who removed it)');
select tests.clear_authentication();
reset role;

select throws_ok($$ select private.edit_group_post(pg_temp.u('max'), pg_temp.pid('max-msg'), 'Put it back', '2026-11-18 14:01Z') $$,
  'P0001', 'NOT_FOUND', '10.4 a removed post is edited → NOT_FOUND');
select throws_ok($$ select private.create_group_post(pg_temp.u('meg'), pg_temp.gid('g1'), 'message', 'Another reply', null, pg_temp.pid('max-msg'), '2026-11-18 14:01Z') $$,
  'P0001', 'NOT_FOUND', '10.4 a removed post is replied to → NOT_FOUND');
select throws_ok($$ select private.report_content(pg_temp.u('meg'), 'post', pg_temp.pid('max-msg'), 'Still rude', '2026-11-18 14:01Z') $$,
  'P0001', 'NOT_FOUND', '10.4 a removed post is reported → NOT_FOUND');
select lives_ok($$ select private.delete_group_post(pg_temp.u('abe'), pg_temp.pid('max-msg'), '2026-11-18 15:00Z') $$,
  'another admin deleting it again is fine');
select results_eq(
  $$ select removed_at, removed_by from public.group_posts where id = pg_temp.pid('max-msg') $$,
  $$ values ('2026-11-18 14:00Z'::timestamptz, pg_temp.u('ada')) $$,
  'and keeps the first removal');

select lives_ok($$ select private.delete_group_post(pg_temp.u('ada'), pg_temp.pid('max-prayer'), '2026-11-18 14:02Z') $$,
  'an admin deletes a prayer request');
select throws_ok($$ select private.set_prayed(pg_temp.u('ada'), pg_temp.pid('max-prayer'), true, '2026-11-18 14:03Z') $$,
  'P0001', 'NOT_FOUND', '10.4 a removed post is marked "I prayed" → NOT_FOUND');
select is((select count(*)::int from private.prayer_counts(pg_temp.u('meg'), array[pg_temp.pid('max-prayer')])), 0,
  'and its count is left out');

select lives_ok($$ select private.delete_group_post(pg_temp.u('ada'), pg_temp.pid('ola-msg'), '2026-11-18 14:04Z') $$,
  '10.4 admin deletes any post, the owner''s included → allowed');
select ok((select removed_at is not null from public.group_posts where id = pg_temp.pid('ola-msg')), 'it becomes a placeholder too');
select lives_ok($$ select private.delete_group_post(pg_temp.u('ola'), pg_temp.pid('ada-msg'), '2026-11-18 14:05Z') $$,
  '10.4 owner deletes another member''s post → allowed');
select results_eq(
  $$ select removed_by, body from public.group_posts where id = pg_temp.pid('ada-msg') $$,
  $$ values (pg_temp.u('ola'), ''::text) $$,
  'the owner''s delete leaves a placeholder');
select throws_ok($$ select private.delete_group_post(pg_temp.u('meg'), pg_temp.pid('max-q'), '2026-11-18 14:06Z') $$,
  'P0001', 'NOT_ALLOWED', '10.4 member deletes another member''s post → NOT_ALLOWED');
select throws_ok($$ select private.delete_group_post(pg_temp.u('nia'), pg_temp.pid('max-q'), '2026-11-18 14:06Z') $$,
  'P0001', 'NOT_ALLOWED', 'a non-member can''t delete it');
select ok((select removed_at is null and deleted_at is null from public.group_posts where id = pg_temp.pid('max-q')),
  'refused deletes change nothing');

select lives_ok($$ select private.delete_group_post(pg_temp.u('meg'), pg_temp.pid('meg-msg'), '2026-11-18 14:07Z') $$,
  'an author deletes her own post');
select ok((select deleted_at = '2026-11-18 14:07Z' and removed_at is null and body = 'Morning all.'
             from public.group_posts where id = pg_temp.pid('meg-msg'))
          and not exists (select 1 from public.group_post_removals where post_id = pg_temp.pid('meg-msg')),
  'her own delete is a plain soft delete, with no placeholder');
select tests.authenticate_as('max');
select is((select count(*)::int from public.group_posts where id = (select id from p where name = 'meg-msg')), 0,
  'and it''s gone for everyone');
select tests.clear_authentication();
reset role;

select lives_ok($$ select private.delete_group_post(pg_temp.u('ada'), pg_temp.pid('max-q'), '2026-11-18 14:08Z') $$,
  'an admin deletes the reported question');
select results_eq(
  $$ select target_text, reason from private.list_open_reports(pg_temp.u('moe')) where target_id = pg_temp.pid('max-q') $$,
  $$ values ('A rude question.'::text, 'Unkind'::text) $$,
  'moderators still see the removed post''s original text in its report');
select lives_ok($$ select private.delete_group_post(pg_temp.u('moe'), pg_temp.pid('max-msg2'), '2026-11-18 14:09Z') $$,
  'a moderator deletes a post');
select results_eq(
  $$ select removed_by, body, deleted_at from public.group_posts where id = pg_temp.pid('max-msg2') $$,
  $$ values (pg_temp.u('moe'), ''::text, null::timestamptz) $$,
  'a moderator''s delete leaves a placeholder too');

select tests.authenticate_as('ada');
insert into p values ('ada-wrapper', public.create_group_post((select id from g where name = 'g1'), 'message', 'Through the wrapper', null, null));
select tests.clear_authentication();
reset role;
select tests.authenticate_as('abe');
select lives_ok($$ select public.delete_group_post((select id from p where name = 'ada-wrapper')) $$,
  'an admin deletes through the public wrapper');
select tests.clear_authentication();
reset role;
select ok((select removed_by = pg_temp.u('abe') from public.group_posts where id = pg_temp.pid('ada-wrapper')),
  'leaving a placeholder');

-- Admin powers over the group ---------------------------------------------------------------------
select lives_ok($$ select private.update_group(pg_temp.u('ada'), pg_temp.gid('g1'), ' Psalms Readers ', 'Mornings.') $$,
  '10.4 admin edits the group → allowed');
select results_eq($$ select name, description from public.groups where id = pg_temp.gid('g1') $$,
  $$ values ('Psalms Readers'::text, 'Mornings.'::text) $$, 'the new name and description are saved');
select throws_ok($$ select private.update_group(pg_temp.u('max'), pg_temp.gid('g1'), 'Max''s now', '') $$,
  'P0001', 'NOT_GROUP_ADMIN', '10.4 member edits the group → NOT_GROUP_ADMIN');
select throws_ok($$ select private.update_group(pg_temp.u('nia'), pg_temp.gid('g1'), 'Nia''s now', '') $$,
  'P0001', 'NOT_GROUP_ADMIN', 'a non-member can''t rename it');
select throws_ok($$ select private.update_group(pg_temp.u('ada'), pg_temp.gid('g2'), 'Mine now', '') $$,
  'P0001', 'NOT_GROUP_ADMIN', 'being an admin in one group gives no rights in another');
select private.join_group(pg_temp.u('max'), pg_temp.gid('g2'), null, '2026-11-18 15:30Z');
insert into p values ('nia-g2', private.create_group_post(pg_temp.u('nia'), pg_temp.gid('g2'), 'message',
  'Hello from g2.', null, null, '2026-11-18 15:31Z'));
select throws_ok($$ select private.delete_group_post(pg_temp.u('ada'), pg_temp.pid('nia-g2'), '2026-11-18 15:32Z') $$,
  'P0001', 'NOT_ALLOWED', 'an admin of g1 can''t delete a post in g2');
select throws_ok($$ select private.remove_group_member(pg_temp.u('ada'), pg_temp.gid('g2'), pg_temp.u('max')) $$,
  'P0001', 'NOT_GROUP_ADMIN', 'or remove a member of g2');
select throws_ok($$ select private.set_group_password(pg_temp.u('ada'), pg_temp.gid('g2'), 'other-pass') $$,
  'P0001', 'NOT_GROUP_ADMIN', 'or set g2''s password');
select ok((select removed_at is null from public.group_posts where id = pg_temp.pid('nia-g2'))
          and pg_temp.role('g2', 'max') = 'member'
          and not (select has_password from public.groups where id = pg_temp.gid('g2')),
  'g2 is unchanged');
select throws_ok($$ select private.remove_group_member(pg_temp.u('nia'), pg_temp.gid('g1'), pg_temp.u('max')) $$,
  'P0001', 'NOT_GROUP_ADMIN', 'a non-member can''t remove members');
select throws_ok($$ select private.set_group_password(pg_temp.u('nia'), pg_temp.gid('g1'), 'nia-pass') $$,
  'P0001', 'NOT_GROUP_ADMIN', 'a non-member can''t set the password');
select throws_ok($$ select private.remove_group_member(pg_temp.u('ola'), gen_random_uuid(), pg_temp.u('max')) $$,
  'P0001', 'NOT_GROUP_ADMIN', 'remove_group_member on a missing group → NOT_GROUP_ADMIN');
select throws_ok($$ select private.set_group_password(pg_temp.u('ola'), gen_random_uuid(), 'ghost-pass') $$,
  'P0001', 'NOT_GROUP_ADMIN', 'set_group_password on a missing group → NOT_GROUP_ADMIN');

select lives_ok($$ select private.set_group_password(pg_temp.u('ada'), pg_temp.gid('g1'), 'admin-pass') $$,
  '10.4 admin edits its password → allowed');
select is(private.join_group(pg_temp.u('nia'), pg_temp.gid('g1'), 'admin-pass', '2026-11-18 16:00Z'), 'JOINED',
  'newcomers join with the admin''s password');
select private.leave_group(pg_temp.u('nia'), pg_temp.gid('g1'));
select lives_ok($$ select private.set_group_password(pg_temp.u('abe'), pg_temp.gid('g1'), null) $$,
  'an admin removes the password');
select ok(not (select has_password from public.groups where id = pg_temp.gid('g1')), 'the group is open again');
select throws_ok($$ select private.set_group_password(pg_temp.u('max'), pg_temp.gid('g1'), 'max-pass') $$,
  'P0001', 'NOT_GROUP_ADMIN', '10.4 member edits the password → NOT_GROUP_ADMIN');

select throws_ok($$ select private.remove_group_member(pg_temp.u('ada'), pg_temp.gid('g1'), pg_temp.u('abe')) $$,
  'P0001', 'NOT_OWNER', '10.4 admin removes another admin → NOT_OWNER');
select throws_ok($$ select private.remove_group_member(pg_temp.u('ada'), pg_temp.gid('g1'), pg_temp.u('ola')) $$,
  'P0001', 'NOT_OWNER', '10.4 admin removes the owner → NOT_OWNER');
select throws_ok($$ select private.remove_group_member(pg_temp.u('max'), pg_temp.gid('g1'), pg_temp.u('meg')) $$,
  'P0001', 'NOT_GROUP_ADMIN', '10.4 member (not owner or admin) calls remove_group_member → NOT_GROUP_ADMIN');
select throws_ok($$ select private.remove_group_member(pg_temp.u('ada'), pg_temp.gid('g1'), pg_temp.u('nia')) $$,
  'P0001', 'NOT_MEMBER', 'removing a non-member → NOT_MEMBER');
select throws_ok($$ select private.remove_group_member(pg_temp.u('ada'), pg_temp.gid('g1'), pg_temp.u('ada')) $$,
  'P0001', 'INVALID_INPUT', 'an admin can''t remove herself (she leaves)');
select is((select count(*)::int from public.group_members where group_id = pg_temp.gid('g1')), 5,
  'refused removals change nothing');
select lives_ok($$ select private.remove_group_member(pg_temp.u('ada'), pg_temp.gid('g1'), pg_temp.u('meg')) $$,
  '10.4 admin removes a member → allowed');
select is(pg_temp.role('g1', 'meg'), null, 'meg is out');
select lives_ok($$ select private.remove_group_member(pg_temp.u('ola'), pg_temp.gid('g1'), pg_temp.u('abe')) $$,
  'the owner removes an admin');
select is(pg_temp.role('g1', 'abe'), null, 'abe is out');

select throws_ok($$ select private.delete_group(pg_temp.u('ada'), pg_temp.gid('g1')) $$,
  'P0001', 'NOT_OWNER', '10.4 admin deletes the group → NOT_OWNER');
select throws_ok($$ select private.transfer_group_ownership(pg_temp.u('ada'), pg_temp.gid('g1'), pg_temp.u('max')) $$,
  'P0001', 'NOT_OWNER', '10.4 admin transfers the group → NOT_OWNER');
select lives_ok($$ select private.leave_group(pg_temp.u('ada'), pg_temp.gid('g1')) $$, 'an admin can leave');
select private.join_group(pg_temp.u('ada'), pg_temp.gid('g1'), null, '2026-11-18 16:10Z');
select is(pg_temp.role('g1', 'ada'), 'member', 'and comes back as a member');

-- Transfer: the old owner becomes an admin ------------------------------------------------------
select lives_ok($$ select private.transfer_group_ownership(pg_temp.u('ola'), pg_temp.gid('g1'), pg_temp.u('max')) $$,
  'ola hands the group to max');
select results_eq(
  $$ select (select owner_id from public.groups where id = pg_temp.gid('g1')), pg_temp.role('g1', 'max'), pg_temp.role('g1', 'ola') $$,
  $$ values (pg_temp.u('max'), 'owner'::text, 'admin'::text) $$,
  '10.4 owner transfers ownership → the old owner (ola) becomes an admin');
select lives_ok($$ select private.update_group(pg_temp.u('ola'), pg_temp.gid('g1'), 'Psalms Readers', 'Still helping.') $$,
  'as an admin she can still edit the group');
select throws_ok($$ select private.set_group_admin(pg_temp.u('ola'), pg_temp.gid('g1'), pg_temp.u('ada'), true) $$,
  'P0001', 'NOT_OWNER', 'but no longer manage admins');

-- Account deletion: the longest-standing admin takes over, then the longest-standing member (R10) --
select tests.create_grow365_user('hal', 'Hal', 'UTC');
select tests.create_grow365_user('mo1', 'Mo One', 'UTC');
select tests.create_grow365_user('ad1', 'Ad One', 'UTC');
select tests.create_grow365_user('ad2', 'Ad Two', 'UTC');
select tests.create_grow365_user('mo2', 'Mo Two', 'UTC');
insert into g values ('h1', private.create_group(pg_temp.u('hal'), 'Handover', '', null, '2026-11-18 08:00Z'));
insert into g values ('h2', private.create_group(pg_temp.u('hal'), 'No Admins', '', null, '2026-11-18 08:00Z'));
select private.join_group(pg_temp.u('mo1'), pg_temp.gid('h1'), null, '2026-11-18 09:00Z');
select private.join_group(pg_temp.u('ad1'), pg_temp.gid('h1'), null, '2026-11-18 10:00Z');
select private.join_group(pg_temp.u('ad2'), pg_temp.gid('h1'), null, '2026-11-18 11:00Z');
select private.set_group_admin(pg_temp.u('hal'), pg_temp.gid('h1'), pg_temp.u('ad2'), true);
select private.set_group_admin(pg_temp.u('hal'), pg_temp.gid('h1'), pg_temp.u('ad1'), true);
select private.join_group(pg_temp.u('mo1'), pg_temp.gid('h2'), null, '2026-11-18 09:00Z');
select private.join_group(pg_temp.u('mo2'), pg_temp.gid('h2'), null, '2026-11-18 08:30Z');

delete from auth.users where id = (select pg_temp.u('hal'));
select results_eq(
  $$ select (select owner_id from public.groups where id = pg_temp.gid('h1')), pg_temp.role('h1', 'ad1'), pg_temp.role('h1', 'mo1') $$,
  $$ values (pg_temp.u('ad1'), 'owner'::text, 'member'::text) $$,
  'R10 the group passes to the longest-standing admin (ad1), not the earlier member (mo1)');
select results_eq(
  $$ select (select owner_id from public.groups where id = pg_temp.gid('h2')), pg_temp.role('h2', 'mo2') $$,
  $$ values (pg_temp.u('mo2'), 'owner'::text) $$,
  'R10 with no admins, the longest-standing member (mo2) takes over');
delete from auth.users where id = (select pg_temp.u('ad1'));
select results_eq(
  $$ select (select owner_id from public.groups where id = pg_temp.gid('h1')), pg_temp.role('h1', 'ad2') $$,
  $$ values (pg_temp.u('ad2'), 'owner'::text) $$,
  'R10 when that owner goes too, the remaining admin (ad2) takes over');
select is((select count(*)::int from public.group_members where group_id = pg_temp.gid('h1') and role = 'owner'), 1,
  'the group still has exactly one owner');

-- Account deletion and removed posts (R10) --------------------------------------------------------
delete from auth.users where id = (select pg_temp.u('ada'));
select results_eq(
  $$ select removed_by, removed_at from public.group_posts where id = pg_temp.pid('max-msg') $$,
  $$ values (null::uuid, '2026-11-18 14:00Z'::timestamptz) $$,
  'when the remover''s account goes, the placeholder stays and forgets who removed it');
select is((select removed_by from public.group_post_removals where post_id = pg_temp.pid('max-msg')), null::uuid,
  'in group_post_removals too');
delete from auth.users where id = (select pg_temp.u('max'));
select is((select count(*)::int from public.group_post_removals where post_id in (pg_temp.pid('max-msg'), pg_temp.pid('max-q'))), 0,
  'when the author''s account goes, the removed text goes with it');
select results_eq(
  $$ select (select owner_id from public.groups where id = pg_temp.gid('g1')), pg_temp.role('g1', 'ola') $$,
  $$ values (pg_temp.u('ola'), 'owner'::text) $$,
  'and max''s group passes to its admin, ola');

select * from finish();
rollback;
