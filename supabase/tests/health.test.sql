-- public.health(): the one function anon may call (SPEC §5, §6).
begin;
select plan(6);

select has_function('public', 'health', array[]::name[], 'health() exists');
select function_returns('public', 'health', array[]::name[], 'text', 'health() returns text');
select isnt_definer('public', 'health', array[]::name[], 'health() runs as the caller');

select tests.create_supabase_user('health_user');

select tests.clear_authentication();
select is(public.health(), 'ok', 'anon can call health()');

select tests.authenticate_as('health_user');
select is(public.health(), 'ok', 'authenticated user can call health()');

select tests.authenticate_as_service_role();
select is(public.health(), 'ok', 'service role can call health()');

select * from finish();
rollback;
