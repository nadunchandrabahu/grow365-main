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

begin;
select plan(1);
select has_function('tests', 'create_grow365_user', array['text', 'text', 'text'],
  'the Grow365 test user helper is installed');
select * from finish();
rollback;
