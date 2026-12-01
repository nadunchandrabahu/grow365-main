-- Push for group posts (SPEC R9, §4 push_tokens, §5; task 5.4).
--   - push_tokens: own rows only (read, delete); registered through register_push_token, which
--     validates the token, moves a token to the account now using the phone, and keeps 10 per
--     account.
--   - push_receipts_pending: the server's alone.
--   - A new visible group post queues one call to notify-group-post (only the post id and the
--     shared secret) when Vault has both values; nothing otherwise. The receipts job is scheduled.
-- Rolled back at the end, so the Vault changes never last.
begin;
select plan(41);

delete from vault.secrets where name in ('notify_group_post_url', 'notify_group_post_secret');

select tests.create_grow365_user('pia', 'Pia', 'UTC');
select tests.create_grow365_user('quin', 'Quin', 'UTC');
create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create function pg_temp.queued() returns bigint language sql stable as $$
  select count(*) from net.http_request_queue;
$$;
create function pg_temp.tok(p_n int) returns text language sql immutable as $$
  select 'ExponentPushToken[' || lpad(p_n::text, 22, 'x') || ']';
$$;
-- The client-side checks below call these helpers as signed-in users.
grant execute on function pg_temp.u(text) to authenticated;
grant execute on function pg_temp.tok(int) to authenticated;

-- Schema --------------------------------------------------------------------------------------
select has_table('public', 'push_tokens', 'public.push_tokens exists');
select ok((select relrowsecurity from pg_class where oid = 'public.push_tokens'::regclass),
  'RLS is on for push_tokens');
select col_is_unique('public', 'push_tokens', 'expo_token', 'a token is one phone');
select fk_ok('public', 'push_tokens', 'user_id', 'auth', 'users', 'id', 'tokens belong to an auth user');
select is(
  (select string_agg(p.cmd || ' ' || array_to_string(p.roles, ','), '; ' order by p.cmd)
     from pg_policies p where p.schemaname = 'public' and p.tablename = 'push_tokens'),
  'DELETE authenticated; SELECT authenticated',
  'signed-in users may read and delete their tokens; nothing else is a policy');
select is(
  (select count(*)::int from pg_policies p
    where p.schemaname = 'public' and p.tablename = 'push_tokens'
      and p.qual like '%user_id = ( SELECT auth.uid()%'),
  2, 'both policies are limited to the caller''s own rows');
select ok((select relrowsecurity from pg_class where oid = 'public.push_receipts_pending'::regclass),
  'RLS is on for push_receipts_pending');
select ok(
  not has_table_privilege('authenticated', 'public.push_receipts_pending', 'SELECT, INSERT, UPDATE, DELETE')
  and not has_table_privilege('anon', 'public.push_receipts_pending', 'SELECT, INSERT, UPDATE, DELETE'),
  'client roles have no access to pending receipts');
select is(
  (select prosecdef from pg_proc where oid = 'private.register_push_token(uuid, text, text, timestamptz)'::regprocedure),
  true, 'register_push_token''s body is SECURITY DEFINER (it may move a token between accounts)');
select is(
  (select prosecdef from pg_proc where oid = 'public.register_push_token(text, text)'::regprocedure),
  false, 'the public wrapper is SECURITY INVOKER');

-- Registering -----------------------------------------------------------------------------------
select tests.authenticate_as('pia');
select lives_ok($$ select public.register_push_token(pg_temp.tok(1), 'android') $$,
  'pia registers her phone');
select results_eq(
  $$ select user_id, expo_token, platform from public.push_tokens $$,
  $$ values (pg_temp.u('pia'), pg_temp.tok(1), 'android'::text) $$,
  'she sees her one token');
select lives_ok($$ select public.register_push_token(pg_temp.tok(1), 'android') $$,
  'registering the same phone again is fine');
select is((select count(*)::int from public.push_tokens), 1, 'still one row (idempotent)');
select throws_ok($$ select public.register_push_token('not-a-token', 'android') $$,
  'P0001', 'INVALID_INPUT', 'a malformed token is refused');
select throws_ok($$ select public.register_push_token(pg_temp.tok(2), 'web') $$,
  'P0001', 'INVALID_INPUT', 'only ios and android are platforms');
select throws_ok($$ select public.register_push_token(null, 'ios') $$,
  'P0001', 'INVALID_INPUT', 'a missing token is refused');
select throws_ok(
  $$ select private.register_push_token(pg_temp.u('quin'), pg_temp.tok(3), 'ios', now()) $$,
  'P0001', 'NOT_ALLOWED', 'pia can''t register a token for quin');
select throws_ok(
  $$ insert into public.push_tokens (user_id, expo_token, platform) values ((select auth.uid()), pg_temp.tok(4), 'ios') $$,
  '42501', null, 'tokens can''t be inserted directly');
select throws_ok(
  $$ update public.push_tokens set user_id = pg_temp.u('quin') $$,
  '42501', null, 'tokens can''t be updated directly');

-- The phone changes hands: quin signs in on it ---------------------------------------------------
select tests.authenticate_as('quin');
select is((select count(*)::int from public.push_tokens), 0, 'quin doesn''t see pia''s token');
delete from public.push_tokens where expo_token = pg_temp.tok(1);
select tests.clear_authentication();
reset role;
select is((select user_id from public.push_tokens where expo_token = pg_temp.tok(1)), pg_temp.u('pia'),
  'quin''s delete of pia''s token removed nothing');
select tests.authenticate_as('quin');
select lives_ok($$ select public.register_push_token(pg_temp.tok(1), 'ios') $$,
  'quin registers the same phone');
select results_eq(
  $$ select user_id, platform from public.push_tokens where expo_token = pg_temp.tok(1) $$,
  $$ values (pg_temp.u('quin'), 'ios'::text) $$,
  'the token now belongs to quin (pia no longer gets pushes on his phone)');

-- Sign-out removes this phone's token (own row) ----------------------------------------------
delete from public.push_tokens where expo_token = pg_temp.tok(1);
select is((select count(*)::int from public.push_tokens), 0, 'quin removes his token on sign-out');

-- At most 10 phones per account --------------------------------------------------------------
select tests.clear_authentication();
reset role;
select private.register_push_token(pg_temp.u('pia'), pg_temp.tok(100 + n), 'android',
  '2026-12-01 08:00Z'::timestamptz + n * interval '1 minute')
  from generate_series(1, 12) as n;
select is((select count(*)::int from public.push_tokens where user_id = pg_temp.u('pia')), 10,
  'an account keeps at most 10 tokens');
select is(
  (select count(*)::int from public.push_tokens
    where user_id = pg_temp.u('pia') and expo_token in (pg_temp.tok(101), pg_temp.tok(102))),
  0, 'the two least recently seen are the ones dropped');

-- Signed out ------------------------------------------------------------------------------------
set local role anon;
select throws_ok($$ select count(*) from public.push_tokens $$, '42501', null, 'anon can''t read tokens');
select throws_ok($$ select public.register_push_token('ExponentPushToken[abcdefghij]', 'ios') $$,
  '42501', null, 'anon can''t register a token');
reset role;

-- A new post calls notify-group-post ---------------------------------------------------------------
create temp table g (id uuid);
insert into g values (private.create_group(pg_temp.u('pia'), 'Push Readers', '', null, '2026-12-01 08:00Z'));
create temp table q (n bigint);
insert into q select pg_temp.queued();

select has_trigger('public', 'group_posts', 'group_posts_notify_members',
  'group_posts has the trigger that notifies members');
select ok(
  not has_function_privilege('authenticated', 'private.notify_new_group_post()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.call_notify_group_post(jsonb)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.call_notify_group_post(jsonb)', 'EXECUTE'),
  'client roles cannot call the notify functions');

select lives_ok(
  $$ select private.create_group_post(pg_temp.u('pia'), (select id from g), 'message', 'Hello', null, null, now()) $$,
  'a post is saved when push is not set up');
select is(pg_temp.queued(), (select n from q), 'without Vault values nothing is queued');

select vault.create_secret('http://notify.test/functions/v1/notify-group-post', 'notify_group_post_url');
select private.create_group_post(pg_temp.u('pia'), (select id from g), 'message', 'Still nothing', null, null, now());
select is(pg_temp.queued(), (select n from q), 'without the secret nothing is queued');

select vault.create_secret('test-push-secret', 'notify_group_post_secret');
create temp table p (id uuid);
insert into p values (
  private.create_group_post(pg_temp.u('pia'), (select id from g), 'question', 'Who reads at night?', null, null, now()));
select is(pg_temp.queued(), (select n from q) + 1, 'a new post queues one call');
select results_eq(
  $$ select method::text, url, timeout_milliseconds from net.http_request_queue order by id desc limit 1 $$,
  $$ values ('POST'::text, 'http://notify.test/functions/v1/notify-group-post'::text, 30000) $$,
  'the call is a POST to the address in Vault, waiting up to 30 s (cold starts)');
select is(
  (select convert_from(body, 'utf8')::jsonb from net.http_request_queue order by id desc limit 1),
  pg_catalog.jsonb_build_object('post_id', (select id from p)),
  'the body carries only the post id (no text, names or group)');
select is(
  (select headers ->> 'x-grow365-webhook-secret' from net.http_request_queue order by id desc limit 1),
  'test-push-secret', 'the call carries the shared secret header');

-- A post that arrives already hidden or deleted (server only) sends nothing ------------------
insert into q values (pg_temp.queued());
insert into public.group_posts (group_id, author_id, kind, body, hidden_at)
  values ((select id from g), pg_temp.u('pia'), 'message', 'Hidden on arrival', now());
insert into public.group_posts (group_id, author_id, kind, body, deleted_at)
  values ((select id from g), pg_temp.u('pia'), 'message', 'Deleted on arrival', now());
select is(pg_temp.queued(), (select max(n) from q), 'hidden or deleted posts send nothing');

-- The receipts job -------------------------------------------------------------------------------
select is(
  (select schedule from cron.job where jobname = 'check-push-receipts'),
  '*/30 * * * *', 'receipts are checked every 30 minutes');

-- Account deletion takes the tokens (R10) ---------------------------------------------------------
create temp table gone as select pg_temp.u('pia') as id;
delete from auth.users where id = (select id from gone);
select is((select count(*)::int from public.push_tokens where user_id = (select id from gone)), 0,
  'deleting the account removes its tokens');

select * from finish();
rollback;
