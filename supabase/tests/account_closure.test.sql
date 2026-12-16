-- Closing an account (6.1aa, the human's request, 2026-12-16; R10, SPEC §6, §10): Close my account
-- sets the person's memberships aside, hands on groups with someone else in them, keeps a group
-- with nobody else hidden for them, hides their posts (and replies under them) and their prayers,
-- removes their push tokens and refuses every RPC until they restore. Restoring before the 30 days
-- puts it all back (as a member; owner of the group kept for them). Deleting the account (the
-- daily job) takes the kept group and the set-aside rows with it. Fixed times on 2026-11-18.
-- Rolled back at the end.
begin;
select plan(54);

delete from vault.secrets where name in ('notify_group_post_url', 'notify_group_post_secret',
  'purge_closed_accounts_url', 'purge_closed_accounts_secret');

select tests.create_grow365_user('amy', 'Amy', 'UTC');
select tests.create_grow365_user('ben', 'Ben', 'UTC');
select tests.create_grow365_user('cara', 'Cara', 'UTC');
select tests.create_grow365_user('dan', 'Dan', 'UTC');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
grant execute on function pg_temp.u(text) to authenticated, anon;
create temp table g (name text primary key, id uuid);
grant select on g to authenticated, anon;
create function pg_temp.gid(p_name text) returns uuid language sql stable as $$ select id from g where name = p_name $$;
grant execute on function pg_temp.gid(text) to authenticated, anon;
create temp table p (name text primary key, id uuid);
grant select on p to authenticated, anon;
create function pg_temp.pid(p_name text) returns uuid language sql stable as $$ select id from p where name = p_name $$;
grant execute on function pg_temp.pid(text) to authenticated, anon;

-- g1: Amy's, with Ben then Cara; Cara is an admin. g2: Amy's, nobody else. g3: Ben's, Amy in it.
insert into g values ('g1', private.create_group(pg_temp.u('amy'), 'Shared Group', '', null, '2026-11-18 08:00Z'));
insert into g values ('g2', private.create_group(pg_temp.u('amy'), 'Amy Alone', '', null, '2026-11-18 08:00Z'));
insert into g values ('g3', private.create_group(pg_temp.u('ben'), 'Ben Group', '', null, '2026-11-18 08:00Z'));
select private.join_group(pg_temp.u('ben'), pg_temp.gid('g1'), null, '2026-11-18 08:01Z');
select private.join_group(pg_temp.u('cara'), pg_temp.gid('g1'), null, '2026-11-18 08:02Z');
select private.join_group(pg_temp.u('amy'), pg_temp.gid('g3'), null, '2026-11-18 08:03Z');
select private.set_group_admin(pg_temp.u('amy'), pg_temp.gid('g1'), pg_temp.u('cara'), true);

insert into p values ('amy-post', private.create_group_post(pg_temp.u('amy'), pg_temp.gid('g1'), 'message', 'Amy post', null, null, '2026-11-18 08:10Z'));
insert into p values ('ben-post', private.create_group_post(pg_temp.u('ben'), pg_temp.gid('g1'), 'message', 'Ben post', null, null, '2026-11-18 08:15Z'));
insert into p values ('cara-reply', private.create_group_post(pg_temp.u('cara'), pg_temp.gid('g1'), 'message', 'Cara reply to Amy', null, pg_temp.pid('amy-post'), '2026-11-18 08:20Z'));
insert into p values ('amy-reply', private.create_group_post(pg_temp.u('amy'), pg_temp.gid('g1'), 'message', 'Amy reply to Ben', null, pg_temp.pid('ben-post'), '2026-11-18 08:25Z'));
insert into p values ('ben-prayer', private.create_group_post(pg_temp.u('ben'), pg_temp.gid('g3'), 'prayer', 'Pray for Ben', null, null, '2026-11-18 08:30Z'));
select private.set_prayed(pg_temp.u('amy'), pg_temp.pid('ben-prayer'), true, '2026-11-18 08:31Z');
select private.mark_group_read(pg_temp.u('amy'), pg_temp.gid('g1'), 'discussion', '2026-11-18 09:00Z');
select private.register_push_token(pg_temp.u('amy'), 'ExponentPushToken[amy-closure-test-token]', 'android', '2026-11-18 09:00Z');
create temp table j (name text primary key, at timestamptz);
insert into j select 'amy-g1', m.joined_at from public.group_members m
  where m.group_id = pg_temp.gid('g1') and m.user_id = pg_temp.u('amy');
grant select on j to authenticated;

-- Before: what Cara and Ben see -----------------------------------------------------------------------
select tests.authenticate_as('cara');
select is((select discussion from public.group_unread_counts() where group_id = pg_temp.gid('g1')), 3,
  'before: Cara has 3 new in g1 (Amy''s post, Ben''s post, Amy''s reply)');
select tests.clear_authentication();
reset role;
select tests.authenticate_as('ben');
select is((select prayed_count from public.prayer_counts(array[pg_temp.pid('ben-prayer')])), 1,
  'before: Amy''s prayer counts');
select tests.clear_authentication();
reset role;

-- Closing ---------------------------------------------------------------------------------------------
select tests.authenticate_as('amy');
select is(private.close_account(pg_temp.u('amy'), '2026-11-18 10:00Z'), '2026-12-18 10:00Z'::timestamptz,
  '10.x close_account → deleted 30 days later');
select results_eq(
  $$ select closed_at, delete_after from public.profiles where id = pg_temp.u('amy') $$,
  $$ values ('2026-11-18 10:00Z'::timestamptz, '2026-12-18 10:00Z'::timestamptz) $$,
  'she reads her own closing dates');
select throws_ok($$ update public.profiles set closed_at = null, delete_after = null where id = pg_temp.u('amy') $$,
  '42501', null, 'she can''t reopen the account by editing her profile');
select throws_ok($$ select private.close_account(pg_temp.u('amy'), '2026-11-18 10:05Z') $$,
  'P0001', 'ACCOUNT_CLOSED', 'closing twice is ACCOUNT_CLOSED');
select throws_ok($$ select * from private.group_unread_counts(pg_temp.u('amy'), '2026-11-18 10:05Z') $$,
  'P0001', 'ACCOUNT_CLOSED', 'a closed account''s RPCs are refused (unread counts)');
select throws_ok($$ select private.create_group(pg_temp.u('amy'), 'New one', '', null, '2026-11-18 10:05Z') $$,
  'P0001', 'ACCOUNT_CLOSED', 'a closed account''s RPCs are refused (new group)');
select throws_ok($$ select * from public.home_studies() $$,
  'P0001', 'ACCOUNT_CLOSED', 'a closed account''s RPCs are refused (Home, through the wrapper)');
select tests.clear_authentication();
reset role;

select results_eq(
  $$ select g.owner_id, m.role from public.groups g join public.group_members m on m.group_id = g.id and m.user_id = g.owner_id
      where g.id = pg_temp.gid('g1') $$,
  $$ values (pg_temp.u('cara'), 'owner'::text) $$,
  'g1 passes on, admins first: Cara owns it');
select results_eq(
  $$ select owner_id, member_count from public.groups where id = pg_temp.gid('g2') $$,
  $$ values (pg_temp.u('amy'), 0) $$,
  'g2 (nobody else in it) is kept for her, with no members');
select is((select member_count from public.groups where id = pg_temp.gid('g1')), 2,
  'g1 counts Ben and Cara only');
select is((select count(*)::int from public.group_members where user_id = pg_temp.u('amy')), 0,
  'she is in no group while closed');
select is((select count(*)::int from private.set_aside_memberships where user_id = pg_temp.u('amy')), 4,
  'her four memberships are set aside (g1, g2, g3, Lou''s updates)');
select is((select count(*)::int from public.group_reads where user_id = pg_temp.u('amy')), 0,
  'her read marks went with the memberships');
select is((select count(*)::int from public.push_tokens where user_id = pg_temp.u('amy')), 0,
  'her push tokens are removed');

-- The helpers -------------------------------------------------------------------------------------------
select ok(private.account_closed(pg_temp.u('amy')) and not private.account_closed(pg_temp.u('ben')),
  'account_closed: Amy''s is closed, Ben''s isn''t');
select ok(not private.post_shown(pg_temp.u('amy'), null)
      and not private.post_shown(pg_temp.u('cara'), pg_temp.pid('amy-post'))
      and private.post_shown(pg_temp.u('ben'), null)
      and private.post_shown(pg_temp.u('cara'), pg_temp.pid('ben-post')),
  'post_shown: not her posts, not replies under them; everyone else''s are');
select lives_ok($$ select private.assert_same_caller(pg_temp.u('amy')) $$,
  'assert_same_caller: a server context may act for anyone');
-- As if signed in as Amy (her claims, without the client role, which can't call it directly).
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u('amy'), 'role', 'authenticated')::text, true);
select lives_ok($$ select private.assert_same_caller(pg_temp.u('amy')) $$,
  'assert_same_caller: a closed account is still itself (so it can restore)');
select throws_ok($$ select private.assert_same_caller(pg_temp.u('ben')) $$, 'P0001', 'NOT_ALLOWED',
  'assert_same_caller: nobody acts for someone else');
select set_config('request.jwt.claims', '', true);
select tests.authenticate_as('amy');
select throws_ok($$ select private.assert_same_caller(pg_temp.u('amy')) $$, '42501', null,
  'signed-in callers can''t run assert_same_caller directly');
select tests.clear_authentication();
reset role;

-- What others see while she's closed ---------------------------------------------------------------
select tests.authenticate_as('ben');
select results_eq(
  $$ select body from public.group_posts where group_id = pg_temp.gid('g1') order by created_at $$,
  $$ values ('Ben post'::text) $$,
  'her posts and replies are hidden, and so are replies under her posts');
select is((select count(*)::int from public.group_members(pg_temp.gid('g1'))), 2,
  'she''s not in the member list');
select is((select prayed_count from public.prayer_counts(array[pg_temp.pid('ben-prayer')])), 0,
  'her prayer isn''t counted');
select tests.clear_authentication();
reset role;

select tests.authenticate_as('cara');
select is((select discussion from public.group_unread_counts() where group_id = pg_temp.gid('g1')), 1,
  'unread counts leave her out (only Ben''s post is new for Cara)');
select tests.clear_authentication();
reset role;

select tests.authenticate_as('dan');
select is((select count(*)::int from public.groups where id = pg_temp.gid('g2')), 0,
  'the group kept for her is hidden from everyone else');
select is((select count(*)::int from public.groups where id = pg_temp.gid('g1')), 1,
  'groups with members are still there');
select throws_ok($$ select public.join_group(pg_temp.gid('g2'), null) $$,
  'P0001', 'NOT_FOUND', 'the group kept for her can''t be joined');
select throws_ok($$ select private.restore_account(pg_temp.u('amy'), '2026-11-20 10:00Z') $$,
  'P0001', 'NOT_ALLOWED', 'nobody can restore someone else''s account');
select throws_ok($$ select * from private.set_aside_memberships $$, '42501', null,
  'the set-aside memberships are server-only');
select tests.clear_authentication();
reset role;

set local role anon;
select throws_ok($$ select public.restore_account() $$, '42501', null, 'signed out: restore_account() is refused');
select throws_ok($$ select public.close_account() $$, '42501', null, 'signed out: close_account() is refused');
reset role;

-- Restoring -----------------------------------------------------------------------------------------
select tests.authenticate_as('amy');
select throws_ok($$ select private.restore_account(pg_temp.u('amy'), '2026-12-18 10:00Z') $$,
  'P0001', 'TOO_LATE', 'at the deletion time it''s too late to restore');
select is(private.restore_account(pg_temp.u('amy'), '2026-12-01 09:00Z'), 4,
  '10.x restore_account within 30 days → back in her 4 groups');
select throws_ok($$ select private.restore_account(pg_temp.u('amy'), '2026-12-01 09:05Z') $$,
  'P0001', 'NOT_CLOSED', 'restoring an open account is NOT_CLOSED');
select results_eq(
  $$ select g.name, m.role from public.group_members m join public.groups g on g.id = m.group_id
      where m.user_id = pg_temp.u('amy') order by g.name $$,
  $$ values ('Amy Alone'::text, 'owner'::text), ('Ben Group', 'member'), ('Lou''s updates', 'member'), ('Shared Group', 'member') $$,
  'a member where the group passed on; owner of the group kept for her');
select tests.clear_authentication();
reset role;

select is((select m.joined_at from public.group_members m where m.group_id = pg_temp.gid('g1') and m.user_id = pg_temp.u('amy')),
  (select at from j where name = 'amy-g1'), 'her original joining time comes back');
select is((select r.read_at from public.group_reads r where r.group_id = pg_temp.gid('g1') and r.user_id = pg_temp.u('amy') and r.tab = 'discussion'),
  '2026-11-18 09:00Z'::timestamptz, 'her read marks come back');
select results_eq(
  $$ select closed_at, delete_after, deletion_reminded_at from public.profiles where id = pg_temp.u('amy') $$,
  $$ values (null::timestamptz, null::timestamptz, null::timestamptz) $$,
  'the account is open again');
select is((select count(*)::int from private.set_aside_memberships where user_id = pg_temp.u('amy')), 0,
  'nothing is left set aside');
select is((select member_count from public.groups where id = pg_temp.gid('g2')), 1,
  'the kept group has its owner back');

select tests.authenticate_as('ben');
select results_eq(
  $$ select body from public.group_posts where group_id = pg_temp.gid('g1') order by created_at $$,
  $$ values ('Amy post'::text), ('Ben post'), ('Cara reply to Amy'), ('Amy reply to Ben') $$,
  'her posts and the replies under them are back');
select is((select prayed_count from public.prayer_counts(array[pg_temp.pid('ben-prayer')])), 1,
  'her prayer counts again');
select tests.clear_authentication();
reset role;

select tests.authenticate_as('dan');
select is((select count(*)::int from public.groups where id = pg_temp.gid('g2')), 1,
  'her group is visible again');
select tests.clear_authentication();
reset role;

-- A group deleted while she was away isn't restored --------------------------------------------------
select private.close_account(pg_temp.u('cara'), '2026-12-02 10:00Z');
select results_eq(
  $$ select g.owner_id from public.groups g where g.id = pg_temp.gid('g1') $$,
  $$ values (pg_temp.u('amy')) $$,
  'Cara closes: g1 passes to Amy, its longest-standing member (her restored joining time counts)');
select private.delete_group(pg_temp.u('amy'), pg_temp.gid('g1'));
select is(private.restore_account(pg_temp.u('cara'), '2026-12-03 10:00Z'), 1,
  'Cara restores: only Lou''s updates is left to go back to');

-- Deleting a closed account (the daily job deletes the auth user) -----------------------------------
select private.close_account(pg_temp.u('amy'), '2026-12-04 10:00Z');
create temp table gone as select pg_temp.u('amy') as id;
delete from auth.users where id = (select id from gone);
select is((select count(*)::int from public.groups where id = pg_temp.gid('g2')), 0,
  'the group kept for her goes with the account');
select is((select count(*)::int from private.set_aside_memberships where user_id = (select id from gone)), 0,
  'her set-aside memberships go with the account');
select is((select count(*)::int from public.group_posts where author_id = (select id from gone)), 0,
  'her posts go with the account');

-- The daily job ---------------------------------------------------------------------------------------
create temp table q0 as select count(*) as n from net.http_request_queue;
select private.call_purge_closed_accounts();
select is((select count(*) from net.http_request_queue), (select n from q0),
  'call_purge_closed_accounts: without its Vault values it sends nothing');
select vault.create_secret('http://example.test/functions/v1/purge-closed-accounts', 'purge_closed_accounts_url');
select vault.create_secret('test-purge-secret', 'purge_closed_accounts_secret');
select private.call_purge_closed_accounts();
select results_eq(
  $$ select url, headers ->> 'x-grow365-webhook-secret' from net.http_request_queue order by id desc limit 1 $$,
  $$ values ('http://example.test/functions/v1/purge-closed-accounts'::text, 'test-purge-secret'::text) $$,
  'call_purge_closed_accounts: calls the function with the shared secret');

-- Privileges --------------------------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.close_account()', 'execute')
      and has_function_privilege('authenticated', 'public.restore_account()', 'execute')
      and not has_function_privilege('anon', 'public.close_account()', 'execute')
      and not has_function_privilege('anon', 'public.restore_account()', 'execute'),
  'the wrappers are for signed-in callers only');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('close_account', 'restore_account') and p.prosecdef),
  0, 'the wrappers are SECURITY INVOKER');

select * from finish();
rollback;
