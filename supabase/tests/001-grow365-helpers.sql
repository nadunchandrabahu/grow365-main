-- Grow365 test helpers, installed after the Basejump helpers (000-…). Local database only.
--
-- tests.create_grow365_user() creates an auth user the way the app's sign-up does: with the
-- metadata the profiles trigger requires (display name, Terms accepted, optional timezone).
-- Use it instead of tests.create_supabase_user() unless a test is about bad sign-up metadata.

create or replace function tests.create_grow365_user(
  identifier text,
  display_name text default null,
  timezone text default 'UTC'
)
returns uuid
language sql
security invoker
as $$
  select tests.create_supabase_user(
    identifier,
    identifier || '@pgtap.local',
    null,
    jsonb_build_object(
      'display_name', coalesce(display_name, identifier),
      'terms_accepted', true,
      'timezone', timezone
    )
  );
$$;

-- tests.create_social_user() creates an auth user the way Supabase Auth does for a new Google,
-- Apple or Facebook sign-in (task 6.1): raw_app_meta_data names the provider, and the user
-- metadata holds the provider's claims (full_name, name, ...), never the app's sign-up fields.
create or replace function tests.create_social_user(
  identifier text,
  provider text,
  metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = auth, pg_temp
as $$
declare
  v_id uuid := extensions.uuid_generate_v4();
begin
  insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
  values (
    v_id,
    identifier || '@pgtap.local',
    jsonb_build_object('test_identifier', identifier) || coalesce(metadata, '{}'::jsonb),
    jsonb_build_object('provider', provider, 'providers', jsonb_build_array(provider)),
    now(),
    now()
  );
  return v_id;
end;
$$;

begin;
select plan(2);
select has_function('tests', 'create_grow365_user', array['text', 'text', 'text'],
  'the Grow365 test user helper is installed');
select has_function('tests', 'create_social_user', array['text', 'text', 'jsonb'],
  'the social sign-in test user helper is installed');
select * from finish();
rollback;
