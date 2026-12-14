-- app_config (SPEC §4) and its row in the RLS matrix (SPEC §5):
-- select: authenticated; insert, update, delete: nobody but the service role.
begin;
select plan(17);

select has_table('public', 'app_config', 'app_config exists');
select columns_are('public', 'app_config', array['key', 'value', 'updated_at'],
  'app_config has key, value and updated_at');
select tests.rls_enabled('public', 'app_config');
select policies_are('public', 'app_config',
  array['app_config: authenticated users can read'],
  'app_config has only the read policy');

select results_eq(
  $$ select key, value from public.app_config order by key $$,
  $$ values ('min_view_seconds', '20'::jsonb),
            ('paywall_enabled', 'false'::jsonb),
            ('reader_mode', '"page"'::jsonb),
            ('special_window_days', '14'::jsonb),
            ('support_email', '"support@grow365.net"'::jsonb) $$,
  'seeded with the SPEC §4 keys and defaults (paywall off; support email confirmed 2026-11-28; special window 6.1g)'
);

select tests.create_grow365_user('reader');

-- Signed-in user: reads every flag, changes nothing.
select tests.authenticate_as('reader');
select is((select count(*)::int from public.app_config), 5,
  'authenticated user reads all 5 flags');
select throws_ok($$ insert into public.app_config (key, value) values ('new_flag', '1') $$,
  '42501', null, 'authenticated user cannot insert a flag');
select throws_ok($$ update public.app_config set value = 'true' where key = 'paywall_enabled' $$,
  '42501', null, 'authenticated user cannot update a flag (cannot switch the paywall)');
select throws_ok($$ delete from public.app_config $$,
  '42501', null, 'authenticated user cannot delete flags');
select throws_ok($$ truncate public.app_config $$,
  '42501', null, 'authenticated user cannot truncate app_config');

-- Anon: nothing.
select tests.clear_authentication();
select throws_ok($$ select count(*) from public.app_config $$,
  '42501', null, 'anon cannot read app_config');

-- Service role (Edge Functions, dashboard): can change flags.
select tests.authenticate_as_service_role();
select lives_ok($$ update public.app_config set value = 'true' where key = 'paywall_enabled' $$,
  'service role can change a flag');
select is((select value from public.app_config where key = 'paywall_enabled'), 'true'::jsonb,
  'the service role''s change is stored');

-- updated_at is set by the trigger and can't be forged.
reset role;
select ok((select updated_at < now() from public.app_config where key = 'min_view_seconds'),
  'precondition: the seeded row is older than this transaction');
update public.app_config set value = '30' where key = 'min_view_seconds';
select is((select updated_at from public.app_config where key = 'min_view_seconds'), now(),
  'updated_at moves to now() on update');
update public.app_config set value = '31', updated_at = '2000-01-01' where key = 'min_view_seconds';
select is((select updated_at from public.app_config where key = 'min_view_seconds'), now(),
  'a client-supplied updated_at is overwritten');

select throws_ok($$ insert into public.app_config (key, value) values ('Bad Key', '1') $$,
  '23514', null, 'keys must be lower_snake_case');

select * from finish();
rollback;
