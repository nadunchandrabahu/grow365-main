-- Task 1.1: profiles (SPEC §4, R1, R8; RLS matrix §5).
--   - One row per auth user, created by a trigger on auth.users from the sign-up metadata
--     (display_name, terms_accepted, optional timezone). Terms acceptance is required.
--   - Users read and update only their own row, and only name, avatar, theme and timezone.
--   - Timezone must be a real IANA name and may change at most once per 24 hours.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null
    check (char_length(display_name) between 1 and 40 and display_name !~ '[[:cntrl:]]'),
  -- Storage path in the avatars bucket; must be inside the owner's own folder (R8).
  avatar_path text check (avatar_path is null or avatar_path like id::text || '/%'),
  timezone text not null default 'UTC',
  timezone_changed_at timestamptz,
  theme text not null default 'system' check (theme in ('system', 'light', 'cream', 'dark')),
  is_moderator boolean not null default false,
  terms_accepted_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- Privileges: authenticated may read, and update only the user-editable columns. Inserts come
-- from the sign-up trigger; deletes from account deletion (task 1.5, service role).
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (display_name, avatar_path, theme, timezone) on table public.profiles to authenticated;
grant all on table public.profiles to service_role;

create policy "profiles: users read their own row"
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()));

create policy "profiles: users update their own row"
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Shared rules ------------------------------------------------------------------------------

-- Collapses runs of whitespace and trims; raises INVALID_DISPLAY_NAME if the result isn't
-- 1–40 characters or contains control characters.
create or replace function private.normalise_display_name(p_name text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_name text := pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_name, ''), '[ \t\n\r]+', ' ', 'g'));
begin
  if pg_catalog.char_length(v_name) not between 1 and 40 or v_name ~ '[[:cntrl:]]' then
    raise exception 'INVALID_DISPLAY_NAME';
  end if;
  return v_name;
end;
$$;

create or replace function private.is_valid_timezone(p_tz text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_tz is not null and exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz);
$$;

revoke execute on function private.normalise_display_name(text) from public, anon, authenticated;
revoke execute on function private.is_valid_timezone(text) from public, anon, authenticated;

-- Guard on every insert and update: normalises the name, validates the timezone, enforces the
-- 24-hour timezone rule (R1) and keeps updated_at honest. Runs as the table owner so it can
-- read pg_timezone_names and set timezone_changed_at, which clients can't write.
create or replace function private.profiles_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.display_name := private.normalise_display_name(new.display_name);

  if tg_op = 'INSERT' then
    if not private.is_valid_timezone(new.timezone) then
      new.timezone := 'UTC';
    end if;
    return new;
  end if;

  if new.timezone is distinct from old.timezone then
    if not private.is_valid_timezone(new.timezone) then
      raise exception 'INVALID_TIMEZONE';
    end if;
    if old.timezone_changed_at is not null
       and old.timezone_changed_at > pg_catalog.now() - interval '24 hours' then
      raise exception 'TIMEZONE_CHANGE_LIMIT';
    end if;
    new.timezone_changed_at := pg_catalog.now();
  end if;

  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
revoke execute on function private.profiles_guard() from public, anon, authenticated;

create trigger profiles_guard
  before insert or update on public.profiles
  for each row execute function private.profiles_guard();

-- Sign-up -------------------------------------------------------------------------------------

-- Creates the profile when Supabase Auth creates a user. Raising here makes the sign-up fail,
-- so a user without accepted Terms or a valid name never exists. The app validates first and
-- shows friendlier messages; this is the backstop.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if v_meta -> 'terms_accepted' is distinct from 'true'::jsonb then
    raise exception 'TERMS_NOT_ACCEPTED';
  end if;

  insert into public.profiles (id, display_name, timezone, terms_accepted_at)
  values (
    new.id,
    v_meta ->> 'display_name',
    coalesce(v_meta ->> 'timezone', 'UTC'),
    pg_catalog.now()
  );
  return new;
end;
$$;
revoke execute on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- RPC ---------------------------------------------------------------------------------------

-- SPEC §6. The app calls this on launch with the device timezone. Errors come from the guard:
-- INVALID_TIMEZONE, TIMEZONE_CHANGE_LIMIT. Setting the current timezone again is a no-op.
create or replace function public.set_my_timezone(p_tz text)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.profiles set timezone = p_tz where id = (select auth.uid());
$$;
revoke execute on function public.set_my_timezone(text) from public, anon;
grant execute on function public.set_my_timezone(text) to authenticated, service_role;
