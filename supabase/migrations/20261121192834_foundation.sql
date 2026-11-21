-- Task 0.6: foundations for every later migration.
--   1. Locked-down default privileges (SPEC §5: anon gets nothing anywhere except health()).
--   2. The private schema for SECURITY DEFINER functions and helpers (never exposed by the API).
--   3. app_config (SPEC §4) with RLS: authenticated users can read it; only the service role writes.
--   4. public.health() for connection checks from the app.

-- 1. Default privileges ---------------------------------------------------------------------
-- Supabase's defaults grant anon and authenticated every privilege on new tables, sequences
-- and functions in public. Grant explicitly per object instead, so a forgotten grant fails
-- closed. Migrations run as postgres, so these cover every object they create.
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke execute on functions from anon;
-- RLS doesn't apply to TRUNCATE, and clients never need REFERENCES or TRIGGER.
alter default privileges for role postgres in schema public
  revoke truncate, references, trigger on tables from authenticated;
-- Postgres grants EXECUTE on new functions to PUBLIC (every role, anon included). That default
-- is global, so it can only be revoked globally.
alter default privileges for role postgres revoke execute on functions from public;

-- 2. Private schema -------------------------------------------------------------------------
-- Not listed in [api] schemas in supabase/config.toml, so PostgREST never exposes it.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Keeps updated_at honest on every table that has one.
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
revoke execute on function private.set_updated_at() from public, anon, authenticated;

-- 3. app_config -----------------------------------------------------------------------------
-- Server flags the app reads (paywall switch, reader settings). Never secrets: anything here
-- is readable by every signed-in user.
create table public.app_config (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{0,62}$'),
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_config enable row level security;

revoke all on table public.app_config from anon, authenticated;
grant select on table public.app_config to authenticated;
grant all on table public.app_config to service_role;

-- Not user-specific: every signed-in user reads the same flags (SPEC §5).
create policy "app_config: authenticated users can read"
  on public.app_config
  for select
  to authenticated
  using (true);
-- No insert, update or delete policies: only the service role (which bypasses RLS) and the
-- dashboard change these values.

create trigger app_config_set_updated_at
  before update on public.app_config
  for each row execute function private.set_updated_at();

insert into public.app_config (key, value) values
  ('paywall_enabled', 'false'),            -- R2 paywall; stays false until Phase 7
  ('min_view_seconds', '20'),              -- reading time that counts a study as viewed
  ('reader_mode', '"page"'),               -- "page" or "static"; decided by the 0.7 spike
  ('support_email', 'null');               -- set once the ministry confirms it (SPEC §12 Q7)

-- 4. health() -------------------------------------------------------------------------------
-- The only thing anon may call. Touches no data.
create or replace function public.health()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select 'ok'::text;
$$;
revoke execute on function public.health() from public;
grant execute on function public.health() to anon, authenticated, service_role;
