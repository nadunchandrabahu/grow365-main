-- Task 2.1: studies, the access rule (SPEC R1, R2), study views (R3) and the home screen RPC.
--
-- Decisions (human, 2026-11-29):
-- - Reads are RPC-only. `studies` has RLS on and no policies, so clients never read it directly;
--   the app reads through home_studies() now, and later get_study() (2.5) and my_library() (3.3).
--   The access rule lives in one place: private.can_access_study.
-- - Public RPCs are SECURITY INVOKER wrappers. Signed-in users get USAGE on private and EXECUTE
--   only on the allowlisted bodies those wrappers call (home_studies, record_study_view). Each
--   body refuses to run for anyone but the caller (p_user must equal auth.uid()). The API never
--   exposes the private schema. security.test.sql checks the allowlist.
-- - Time logic takes p_now so tests can pin the clock (CLAUDE.md).

-- 1. studies --------------------------------------------------------------------------------
create table public.studies (
  id uuid primary key default gen_random_uuid(),
  study_date date not null unique,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  express_url text not null check (express_url ~ '^https://'),
  cover_path text check (cover_path is null or char_length(cover_path) between 1 and 500),
  scripture_ref text check (scripture_ref is null or char_length(scripture_ref) <= 200),
  summary text check (summary is null or char_length(summary) <= 2000),
  is_published boolean not null default true,
  source_row integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.studies enable row level security;
-- No policies: clients read through the RPCs below; only ingest-study (service role) writes.
revoke all on table public.studies from anon, authenticated;
grant all on table public.studies to service_role;

create trigger studies_set_updated_at
  before update on public.studies
  for each row execute function private.set_updated_at();

-- 2. study_views ----------------------------------------------------------------------------
create table public.study_views (
  user_id uuid not null references auth.users (id) on delete cascade,
  study_id uuid not null references public.studies (id) on delete cascade,
  first_viewed_at timestamptz not null default now(),
  last_viewed_at timestamptz not null default now(),
  total_seconds integer not null default 0 check (total_seconds between 0 and 7200),
  completed boolean not null default false,
  completed_at timestamptz,
  primary key (user_id, study_id),
  check (completed = (completed_at is not null))
);
create index study_views_study_id_idx on public.study_views (study_id);
alter table public.study_views enable row level security;

revoke all on table public.study_views from anon, authenticated;
grant select on table public.study_views to authenticated;
grant all on table public.study_views to service_role;

create policy "study_views: users read their own"
  on public.study_views
  for select
  to authenticated
  using ((select auth.uid()) = user_id);
-- No insert, update or delete policies: writes go only through record_study_view.

-- 3. The access rule (private) --------------------------------------------------------------
-- The caller's local date (R1). Falls back to UTC without a profile or a valid zone.
create or replace function private.local_date(p_user uuid, p_now timestamptz)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (p_now at time zone coalesce(
    (select p.timezone from public.profiles p where p.id = p_user), 'UTC'))::date;
$$;

-- The whole R1/R2 rule, as a pure function so every combination can be tested now.
create or replace function private.access_decision(
  p_in_window boolean,
  p_has_interaction boolean,
  p_paywall_enabled boolean,
  p_has_entitlement boolean
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_in_window or (p_has_interaction and (not p_paywall_enabled or p_has_entitlement));
$$;

-- R2 interactions: a bookmark, a journal entry linked to the study, or a group message or
-- question authored by the user and linked to it. None of those tables exist yet: 3.1 and 4.1
-- replace this function (and add the real-table rows of SPEC §10.2 to access.test.sql).
create or replace function private.has_interaction(p_user uuid, p_study uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select false;
$$;

-- R2 entitlement (the `library` subscription). Always false until Phase 7 (task 7.3).
create or replace function private.has_active_entitlement(p_user uuid, p_now timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select false;
$$;

create or replace function private.paywall_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select (c.value)::text::boolean from public.app_config c where c.key = 'paywall_enabled'),
    false);
$$;

-- R1 + R2 for one study: published, and either in the caller's window or reachable through an
-- interaction (paywall permitting).
create or replace function private.can_access_study(p_user uuid, p_study uuid, p_now timestamptz)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_date date;
  v_today date;
begin
  select s.study_date into v_date
    from public.studies s
   where s.id = p_study and s.is_published;
  if v_date is null then
    return false;
  end if;
  v_today := private.local_date(p_user, p_now);
  return private.access_decision(
    v_date between v_today - 1 and v_today + 1,
    private.has_interaction(p_user, p_study),
    private.paywall_enabled(),
    private.has_active_entitlement(p_user, p_now)
  );
end;
$$;

revoke execute on function private.local_date(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function private.access_decision(boolean, boolean, boolean, boolean) from public, anon, authenticated;
revoke execute on function private.has_interaction(uuid, uuid) from public, anon, authenticated;
revoke execute on function private.has_active_entitlement(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function private.paywall_enabled() from public, anon, authenticated;
revoke execute on function private.can_access_study(uuid, uuid, timestamptz) from public, anon, authenticated;

-- 4. RPC bodies (private, allowlisted) and their public wrappers ----------------------------
-- A signed-in caller may only run these for themselves. The server (no JWT: tests, service
-- role) may pass any user.
create or replace function private.assert_caller(p_user uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_user is null or ((select auth.uid()) is not null and p_user <> (select auth.uid())) then
    raise exception 'NOT_ALLOWED';
  end if;
end;
$$;
revoke execute on function private.assert_caller(uuid) from public, anon, authenticated;

-- Home: the published studies dated yesterday, today and tomorrow in the caller's local date.
-- cover_path is a path in the study-covers bucket; the app builds the public URL (SPEC §6).
create or replace function private.home_studies(p_user uuid, p_now timestamptz)
returns table (
  id uuid,
  study_date date,
  relative_day integer,
  title text,
  cover_path text,
  express_url text,
  scripture_ref text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date;
begin
  perform private.assert_caller(p_user);
  v_today := private.local_date(p_user, p_now);
  return query
    select s.id, s.study_date, (s.study_date - v_today)::integer, s.title, s.cover_path,
           s.express_url, s.scripture_ref
      from public.studies s
     where s.is_published
       and s.study_date between v_today - 1 and v_today + 1
     order by s.study_date;
end;
$$;

-- R3: add foreground seconds to the caller's view of a study they can access. Each report
-- counts at most 60 s; the total stops at 7,200 s; completion (total ≥ min_view_seconds) is
-- permanent. Returns whether the view is completed. Task 2.6 adds current_streak.
create or replace function private.record_study_view(
  p_user uuid,
  p_study uuid,
  p_seconds integer,
  p_now timestamptz
)
returns table (completed boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_add integer;
  v_min integer;
  v_completed boolean;
begin
  perform private.assert_caller(p_user);
  if p_seconds is null or p_seconds < 1 then
    raise exception 'INVALID_INPUT';
  end if;
  if not private.can_access_study(p_user, p_study, p_now) then
    raise exception 'STUDY_NOT_ACCESSIBLE';
  end if;

  v_add := least(p_seconds, 60);
  v_min := coalesce(
    (select (c.value)::text::integer from public.app_config c where c.key = 'min_view_seconds'), 20);

  insert into public.study_views as v
    (user_id, study_id, first_viewed_at, last_viewed_at, total_seconds, completed, completed_at)
  values
    (p_user, p_study, p_now, p_now, v_add, v_add >= v_min,
     case when v_add >= v_min then p_now end)
  on conflict (user_id, study_id) do update
    set last_viewed_at = p_now,
        total_seconds = least(v.total_seconds + v_add, 7200),
        completed = v.completed or least(v.total_seconds + v_add, 7200) >= v_min,
        completed_at = coalesce(v.completed_at,
          case when least(v.total_seconds + v_add, 7200) >= v_min then p_now end)
  returning v.completed into v_completed;

  return query select v_completed;
end;
$$;

revoke execute on function private.home_studies(uuid, timestamptz) from public, anon;
revoke execute on function private.record_study_view(uuid, uuid, integer, timestamptz) from public, anon;
grant execute on function private.home_studies(uuid, timestamptz) to authenticated;
grant execute on function private.record_study_view(uuid, uuid, integer, timestamptz) to authenticated;
grant usage on schema private to authenticated;

create or replace function public.home_studies()
returns table (
  id uuid,
  study_date date,
  relative_day integer,
  title text,
  cover_path text,
  express_url text,
  scripture_ref text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.home_studies((select auth.uid()), pg_catalog.now());
$$;

create or replace function public.record_study_view(p_study_id uuid, p_seconds integer)
returns table (completed boolean)
language sql
volatile
security invoker
set search_path = ''
as $$
  select * from private.record_study_view((select auth.uid()), p_study_id, p_seconds, pg_catalog.now());
$$;

revoke execute on function public.home_studies() from public, anon;
revoke execute on function public.record_study_view(uuid, integer) from public, anon;
grant execute on function public.home_studies() to authenticated;
grant execute on function public.record_study_view(uuid, integer) to authenticated;
