-- How often a name can change (6.1ao; the human, 2026-12-17: "any user can only change the name on
-- their profile once every 40 days, but twice if it's their first month (28 days) on the app").
--
-- - In an account's first 28 days (from profiles.created_at): two changes, whenever.
-- - After that: one change, 40 days or more after the last one (also for changes made early).
-- - Not changes: the name given at sign-up, or chosen at accept_terms after a social sign-in (the
--   profile has no terms_accepted_at yet), saving the same name, and changes made by the server
--   (no signed-in caller, e.g. support fixing a name).
-- A trigger records each change and refuses one too soon with NAME_CHANGE_LIMIT, like the
-- timezone's TIMEZONE_CHANGE_LIMIT. name_change_status tells the app what's left and when the next
-- change opens. Clients can't write the two new columns (their update grant names only
-- display_name, avatar_path, theme and timezone).

alter table public.profiles
  add column name_changed_at timestamptz,
  add column name_changes_early smallint not null default 0 check (name_changes_early >= 0);

comment on column public.profiles.name_changed_at is
  'When the person last changed their name themselves (6.1ao). Server-set.';
comment on column public.profiles.name_changes_early is
  'Name changes made in the account''s first 28 days, of the two allowed then (6.1ao). Server-set.';

-- The rule, on a given clock. next_change_at is null while a change is open; first_month says
-- whether the account is still in its first 28 days.
create function private.name_change_status(p_user uuid, p_now timestamptz)
returns table (allowed boolean, changes_left int, next_change_at timestamptz, first_month boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_created timestamptz;
  v_last timestamptz;
  v_early int;
begin
  select p.created_at, p.name_changed_at, p.name_changes_early
    into v_created, v_last, v_early
    from public.profiles p
   where p.id = p_user;
  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if p_now < v_created + interval '28 days' then
    if v_early < 2 then
      return query select true, 2 - v_early, null::timestamptz, true;
    else
      return query select false, 0, v_last + interval '40 days', true;
    end if;
  elsif v_last is null or p_now >= v_last + interval '40 days' then
    return query select true, 1, null::timestamptz, false;
  else
    return query select false, 0, v_last + interval '40 days', false;
  end if;
end;
$$;
revoke execute on function private.name_change_status(uuid, timestamptz) from public, anon, authenticated;

-- For the app: the caller's own status (the body the wrapper calls).
create function private.my_name_change_status(p_user uuid, p_now timestamptz)
returns table (allowed boolean, changes_left int, next_change_at timestamptz, first_month boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  return query select s.allowed, s.changes_left, s.next_change_at, s.first_month
                 from private.name_change_status(p_user, p_now) s;
end;
$$;
revoke execute on function private.my_name_change_status(uuid, timestamptz) from public, anon;
grant execute on function private.my_name_change_status(uuid, timestamptz) to authenticated;

create function public.name_change_status()
returns table (allowed boolean, changes_left int, next_change_at timestamptz, first_month boolean)
language sql stable security invoker set search_path = ''
as $$ select * from private.my_name_change_status((select auth.uid()), pg_catalog.now()); $$;
revoke execute on function public.name_change_status() from public, anon;
grant execute on function public.name_change_status() to authenticated;

-- The limit. Runs after profiles_guard (triggers fire by name), so the name is already trimmed.
create function private.profiles_name_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.now();
  v_allowed boolean;
begin
  if new.display_name is not distinct from old.display_name
     or old.terms_accepted_at is null
     or (select auth.uid()) is distinct from new.id then
    return new;
  end if;

  select s.allowed into v_allowed from private.name_change_status(new.id, v_now) s;
  if not v_allowed then
    raise exception 'NAME_CHANGE_LIMIT';
  end if;

  if v_now < old.created_at + interval '28 days' then
    new.name_changes_early := old.name_changes_early + 1;
  end if;
  new.name_changed_at := v_now;
  return new;
end;
$$;
revoke execute on function private.profiles_name_limit() from public, anon, authenticated;

create trigger profiles_name_limit
  before update of display_name on public.profiles
  for each row execute function private.profiles_name_limit();
