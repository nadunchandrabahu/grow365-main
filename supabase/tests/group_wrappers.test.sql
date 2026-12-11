-- The public group RPC wrappers (task 6.2: every function covered by pgTAP). The private bodies
-- are tested in groups.test.sql and group_admins.test.sql; these check that each thin wrapper
-- passes the signed-in caller (never a chosen user) and today's date, so a client can only ever
-- act as itself. Clients run as `authenticated`; the checks read back as the server.
begin;
select plan(17);

select tests.create_grow365_user('owen', 'Owen', 'UTC');
select tests.create_grow365_user('ana', 'Ana', 'UTC');
select tests.create_grow365_user('bo', 'Bo', 'UTC');

create temp table ids (name text primary key, id uuid);
insert into ids values ('owen', tests.get_supabase_uid('owen')), ('ana', tests.get_supabase_uid('ana')),
                       ('bo', tests.get_supabase_uid('bo'));
insert into ids values ('g', private.create_group((select id from ids where name = 'owen'), 'Wrapper Group', '', null, now()));
select private.join_group((select id from ids where name = 'ana'), (select id from ids where name = 'g'), null, now());
select private.join_group((select id from ids where name = 'bo'), (select id from ids where name = 'g'), null, now());
grant select on ids to authenticated, anon;

delete from public.studies;
insert into public.studies (study_date, title, express_url)
values ((now() at time zone 'UTC')::date, 'Today', 'https://new.express.adobe.com/webpage/wrap');

-- A member can't run the managers' wrappers: the wrapper passes bo, not the owner.
select tests.authenticate_as('bo');
select throws_ok($$ select public.update_group((select id from ids where name = 'g'), 'Bo''s group', '') $$, 'P0001', 'NOT_GROUP_ADMIN',
  'update_group as a member → NOT_GROUP_ADMIN (acts as the caller)');
select throws_ok($$ select public.set_group_password((select id from ids where name = 'g'), 'bo-secret') $$, 'P0001', 'NOT_GROUP_ADMIN',
  'set_group_password as a member → NOT_GROUP_ADMIN');
select throws_ok($$ select public.remove_group_member((select id from ids where name = 'g'), (select id from ids where name = 'ana')) $$, 'P0001', 'NOT_GROUP_ADMIN',
  'remove_group_member as a member → NOT_GROUP_ADMIN');
select throws_ok($$ select public.transfer_group_ownership((select id from ids where name = 'g'), (select id from ids where name = 'bo')) $$, 'P0001', 'NOT_OWNER',
  'transfer_group_ownership as a member → NOT_OWNER');
select throws_ok($$ select public.delete_group((select id from ids where name = 'g')) $$, 'P0001', 'NOT_OWNER',
  'delete_group as a member → NOT_OWNER');

-- The owner runs each one.
select tests.authenticate_as('owen');
select is((select count(*)::int from public.group_today((select id from ids where name = 'g'))), 1,
  'group_today returns today''s study for the caller''s group');
select is((select title from public.group_today((select id from ids where name = 'g'))), 'Today',
  'group_today uses the caller''s local today');
select lives_ok($$ select public.update_group((select id from ids where name = 'g'), 'Renamed Group', 'New words') $$,
  'update_group as the owner');
select lives_ok($$ select public.set_group_password((select id from ids where name = 'g'), 'owen-secret') $$,
  'set_group_password as the owner');
select lives_ok($$ select public.remove_group_member((select id from ids where name = 'g'), (select id from ids where name = 'bo')) $$,
  'remove_group_member as the owner');
select lives_ok($$ select public.transfer_group_ownership((select id from ids where name = 'g'), (select id from ids where name = 'ana')) $$,
  'transfer_group_ownership as the owner');
select lives_ok($$ select public.leave_group((select id from ids where name = 'g')) $$,
  'leave_group as the former owner');

reset role;
select set_config('request.jwt.claims', '', true);
select results_eq(
  $$ select name, description, has_password, owner_id from public.groups where id = (select id from ids where name = 'g') $$,
  $$ values ('Renamed Group'::text, 'New words'::text, true, (select id from ids where name = 'ana')) $$,
  'the wrappers renamed the group, set its password and handed it to ana');
select results_eq(
  $$ select user_id from public.group_members where group_id = (select id from ids where name = 'g') order by user_id $$,
  $$ values ((select id from ids where name = 'ana')) $$,
  'bo was removed and owen left; only ana is in the group');

select tests.authenticate_as('ana');
select lives_ok($$ select public.delete_group((select id from ids where name = 'g')) $$, 'delete_group as the new owner');
reset role;
select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from public.groups where id = (select id from ids where name = 'g')), 0, 'the group is gone');

-- Anon can run none of them (security.test.sql checks every function; this names these).
select tests.clear_authentication();
select throws_ok($$ select public.leave_group((select id from ids where name = 'g')) $$, '42501', null, 'anon can''t call leave_group');

select * from finish();
rollback;
