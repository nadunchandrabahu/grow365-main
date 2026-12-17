-- Who edits 365 Coaching's details (6.1an; the human, 2026-12-17: "i want the following users only
-- to have access to change the group name, description and photo of the group "365 Coaching" -
-- previously known as "Lou's updates". - user 1: lou@grow365.net, and nadun.c.97@gmail.com").
--
-- The everyone group (6.1l) has no owner or admins, so nobody could change it. Now the accounts
-- with these two addresses, once the address is confirmed (as for its posters, 20261215031746),
-- change its name, description and picture: update_group, set_group_image and the group-images
-- folder policies (through manages_group_folder). Nothing else: they aren't its admins, so they
-- don't set a password, remove anyone, invite or delete it, and they get no say over other groups.
-- The addresses live here so every project gets them. Owners and admins of other groups are as
-- before.

create table private.everyone_editor_emails (
  email text primary key check (email = lower(email) and email like '_%@_%')
);
alter table private.everyone_editor_emails enable row level security;
revoke all on table private.everyone_editor_emails from public, anon, authenticated;

insert into private.everyone_editor_emails (email)
values ('lou@grow365.net'), ('nadun.c.97@gmail.com');

-- True when p_group is the everyone group and p_user's confirmed address is on the list.
create function private.edits_everyone_group(p_group uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.groups g
      join auth.users u on u.id = p_user
      join private.everyone_editor_emails e on e.email = pg_catalog.lower(u.email)
     where g.id = p_group
       and g.everyone
       and u.email_confirmed_at is not null
  );
$$;
revoke execute on function private.edits_everyone_group(uuid, uuid) from public, anon, authenticated;

-- The group's owner or an admin, or a named editor of the everyone group.
create function private.edits_group_details(p_group uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_group_manager(p_group, p_user) or private.edits_everyone_group(p_group, p_user);
$$;
revoke execute on function private.edits_group_details(uuid, uuid) from public, anon, authenticated;

-- For the app: whether to offer the name, description and picture rows (the server decides on
-- each change all the same).
create function private.can_edit_group_details(p_user uuid, p_group uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  return private.edits_group_details(p_group, p_user);
end;
$$;
revoke execute on function private.can_edit_group_details(uuid, uuid) from public, anon;
grant execute on function private.can_edit_group_details(uuid, uuid) to authenticated;

create function public.can_edit_group_details(p_group_id uuid)
returns boolean
language sql stable security invoker set search_path = ''
as $$ select private.can_edit_group_details((select auth.uid()), p_group_id); $$;
revoke execute on function public.can_edit_group_details(uuid) from public, anon;
grant execute on function public.can_edit_group_details(uuid) to authenticated;

-- update_group (20261201225046), with the editors.
create or replace function private.update_group(
  p_user uuid,
  p_group uuid,
  p_name text,
  p_description text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(p_name);
  v_description text := coalesce(btrim(p_description), '');
begin
  perform private.assert_caller(p_user);
  perform 1 from public.groups g where g.id = p_group for update;
  if not found or not private.edits_group_details(p_group, p_user) then
    raise exception 'NOT_GROUP_ADMIN';
  end if;
  if not private.valid_group_fields(v_name, v_description) then
    raise exception 'INVALID_INPUT';
  end if;
  update public.groups g set name = v_name, description = v_description where g.id = p_group;
end;
$$;

-- set_group_image (20261202022123), with the editors.
create or replace function private.set_group_image(p_user uuid, p_group uuid, p_path text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_previous text;
begin
  perform private.assert_caller(p_user);
  if p_path is null then
    if not (private.edits_group_details(p_group, p_user) or private.user_is_moderator(p_user)) then
      raise exception 'NOT_GROUP_ADMIN';
    end if;
  else
    if not private.edits_group_details(p_group, p_user) then
      raise exception 'NOT_GROUP_ADMIN';
    end if;
    -- A fresh file in this group's own folder that has really been uploaded.
    if p_path !~ ('^' || p_group::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$')
       or not exists (select 1 from storage.objects o
                       where o.bucket_id = 'group-images' and o.name = p_path) then
      raise exception 'INVALID_INPUT';
    end if;
  end if;
  select g.image_path into v_previous from public.groups g where g.id = p_group for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  update public.groups g set image_path = p_path where g.id = p_group;
  return v_previous;
end;
$$;

-- manages_group_folder (20261202022123), used by the group-images policies, with the editors.
create or replace function private.manages_group_folder(p_folder text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_folder is null
     or p_folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return private.edits_group_details(p_folder::uuid, (select auth.uid()));
end;
$$;
