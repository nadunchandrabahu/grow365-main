-- Task 6.1c: a picture for each group (human's request, 2026-12-02; SPEC R5, R6, R10, §4).
--
-- 1. groups.image_path: the group's picture in the group-images bucket, `{group_id}/{uuid}.jpg`,
--    or null. One picture, shown as a cover on the group's screens and as a thumbnail in lists.
-- 2. The group-images bucket: public read by URL (paths are unguessable, like avatars), JPEG only,
--    at most 1 MB. The owner and admins upload into the group's folder; they and moderators see
--    and delete its files. No updates: every picture gets a new path, so caches never show an old
--    one. A file only becomes the group's picture through set_group_image.
-- 3. set_group_image: the owner or an admin points the group at an uploaded file, or clears it
--    (null). Moderators may only clear it. Returns the previous path, so the app can remove that
--    file. Refused with NOT_GROUP_ADMIN (also for a missing group, as update_group does).
-- 4. resolve_report 'remove_group_image': a moderator clears a reported group's picture (R6).
--
-- Files leave with the group: the app clears the picture before the owner deletes the group or
-- leaves it as the last member, and delete-account removes the pictures of groups that go with
-- the account (R10).

-- 1. The column ----------------------------------------------------------------------------------
alter table public.groups add column image_path text;
alter table public.groups
  add constraint groups_image_path_check check (
    image_path is null
    or image_path ~ ('^' || id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$')
  );

-- 2. The bucket and its policies -----------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('group-images', 'group-images', true, 1048576, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Policy helper: is the caller the owner or an admin of the group a folder is named after? Takes
-- no user (it answers only about auth.uid()), like is_group_member. Anything that isn't a group
-- id is simply false, so a bad folder name can't raise a cast error inside a policy.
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
  return private.is_group_manager(p_folder::uuid, (select auth.uid()));
end;
$$;
revoke execute on function private.manages_group_folder(text) from public, anon;
grant execute on function private.manages_group_folder(text) to authenticated;

create policy "group-images: owners and admins upload into their group's folder"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'group-images'
    and pg_catalog.array_length(storage.foldername(name), 1) = 1
    and private.manages_group_folder((storage.foldername(name))[1])
  );

create policy "group-images: owners, admins and moderators see the group's files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'group-images'
    and pg_catalog.array_length(storage.foldername(name), 1) = 1
    and (private.manages_group_folder((storage.foldername(name))[1]) or private.is_moderator())
  );

create policy "group-images: owners, admins and moderators delete the group's files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'group-images'
    and pg_catalog.array_length(storage.foldername(name), 1) = 1
    and (private.manages_group_folder((storage.foldername(name))[1]) or private.is_moderator())
  );

-- 3. set_group_image -----------------------------------------------------------------------------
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
    if not (private.is_group_manager(p_group, p_user) or private.user_is_moderator(p_user)) then
      raise exception 'NOT_GROUP_ADMIN';
    end if;
  else
    if not private.is_group_manager(p_group, p_user) then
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
revoke execute on function private.set_group_image(uuid, uuid, text) from public, anon;
grant execute on function private.set_group_image(uuid, uuid, text) to authenticated;

create or replace function public.set_group_image(p_group_id uuid, p_path text)
returns text
language sql volatile security invoker set search_path = ''
as $$ select private.set_group_image((select auth.uid()), p_group_id, p_path); $$;
revoke execute on function public.set_group_image(uuid, text) from public, anon;
grant execute on function public.set_group_image(uuid, text) to authenticated;

-- 4. Moderators remove a reported group's picture ------------------------------------------------
-- As in 20261129195138_groups.sql, plus 'remove_group_image' (group reports only): clears the
-- picture and marks this report actioned. The app then removes the file.
create or replace function private.resolve_report(
  p_user uuid,
  p_report uuid,
  p_action text,
  p_now timestamptz
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_type text;
  v_target uuid;
begin
  perform private.assert_caller(p_user);
  if not private.user_is_moderator(p_user) then
    raise exception 'NOT_ALLOWED';
  end if;
  if coalesce(p_action not in ('dismiss', 'hide_post', 'actioned', 'remove_group_image'), true) then
    raise exception 'INVALID_INPUT';
  end if;
  select r.target_type, r.target_id into v_type, v_target
    from public.reports r where r.id = p_report and r.status = 'open' for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if p_action = 'hide_post' then
    if v_type <> 'post' then
      raise exception 'INVALID_INPUT';
    end if;
    perform private.hide_post(p_user, v_target, p_now);
    return;
  end if;
  if p_action = 'remove_group_image' then
    if v_type <> 'group' then
      raise exception 'INVALID_INPUT';
    end if;
    perform private.set_group_image(p_user, v_target, null);
  end if;
  update public.reports r
     set status = case p_action when 'dismiss' then 'dismissed' else 'actioned' end,
         resolved_by = p_user,
         resolved_at = p_now
   where r.id = p_report;
end;
$$;
