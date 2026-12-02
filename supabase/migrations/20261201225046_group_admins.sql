-- Task 6.1b: group admins, and "deleted by an admin" placeholders (human's request and plan,
-- approved 2026-12-02; SPEC R5, R6, R10).
--
-- 1. A third role, 'admin'. Only the owner makes or removes admins (set_group_admin).
-- 2. Owner or admin: update_group, set_group_password, remove_group_member (regular members
--    only; removing an admin needs the owner) and deleting any post. Refused with the new code
--    NOT_GROUP_ADMIN. Owner only, as before: delete_group, transfer_group_ownership (the old owner
--    now becomes an admin) and set_group_admin (NOT_OWNER).
-- 3. group_members lists the owner, then admins, then members, each by joining time.
-- 4. Account deletion hands each owned group to the longest-standing admin, then the
--    longest-standing member (R10).
-- 5. When the owner, an admin or a moderator deletes someone else's post, it stays in place as a
--    placeholder ("This message was deleted by an admin." in the app) with its replies:
--    removed_at and removed_by are set, the body is emptied and the study link dropped. The
--    original text and link move to group_post_removals, which no client role can read, so
--    moderators still see the text in list_open_reports. A removed post can't be edited, replied
--    to, reported, or marked "I prayed". Authors deleting their own post works as before: it
--    disappears for everyone, with its replies.

-- 1. The admin role ------------------------------------------------------------------------------
alter table public.group_members drop constraint group_members_role_check;
alter table public.group_members
  add constraint group_members_role_check check (role in ('owner', 'admin', 'member'));

-- Owner or admin (server only).
create or replace function private.is_group_manager(p_group uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.group_role(p_group, p_user) in ('owner', 'admin'), false);
$$;
revoke execute on function private.is_group_manager(uuid, uuid) from public, anon, authenticated;

-- 2. Removed posts -------------------------------------------------------------------------------
alter table public.group_posts
  add column removed_at timestamptz,
  add column removed_by uuid references auth.users (id) on delete set null;
create index group_posts_removed_by_idx on public.group_posts (removed_by) where removed_by is not null;

-- A removed post keeps an empty body; every other post keeps the R6 rule.
alter table public.group_posts drop constraint group_posts_body_check;
alter table public.group_posts
  add constraint group_posts_body_check check (
    (removed_at is null and char_length(body) <= 2000 and body ~ '\S')
    or (removed_at is not null and body = '')
  );

create table public.group_post_removals (
  post_id uuid primary key references public.group_posts (id) on delete cascade,
  body text not null,
  study_id uuid references public.studies (id) on delete set null,
  removed_by uuid references auth.users (id) on delete set null,
  removed_at timestamptz not null
);
create index group_post_removals_study_id_idx
  on public.group_post_removals (study_id) where study_id is not null;
create index group_post_removals_removed_by_idx
  on public.group_post_removals (removed_by) where removed_by is not null;

comment on table public.group_post_removals is
  'Original text of posts removed by a group owner, admin or moderator (6.1b). Server only.';

alter table public.group_post_removals enable row level security;
-- No policies and no client grants: only the RPC bodies (table owner) and the service role.
revoke all on table public.group_post_removals from anon, authenticated;
grant all on table public.group_post_removals to service_role;

-- 3. Admin-capable RPC bodies --------------------------------------------------------------------
-- As in 20261129195138_groups.sql, for the owner or an admin. A missing group is NOT_GROUP_ADMIN
-- too, so the codes don't tell ids apart.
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
  if not found or not private.is_group_manager(p_group, p_user) then
    raise exception 'NOT_GROUP_ADMIN';
  end if;
  if not private.valid_group_fields(v_name, v_description) then
    raise exception 'INVALID_INPUT';
  end if;
  update public.groups g set name = v_name, description = v_description where g.id = p_group;
end;
$$;

-- Sets, changes or (null) removes the password. Existing members stay (R5).
create or replace function private.set_group_password(p_user uuid, p_group uuid, p_password text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  perform 1 from public.groups g where g.id = p_group for update;
  if not found or not private.is_group_manager(p_group, p_user) then
    raise exception 'NOT_GROUP_ADMIN';
  end if;
  if p_password is null then
    delete from public.group_secrets s where s.group_id = p_group;
    update public.groups g set has_password = false where g.id = p_group;
    return;
  end if;
  if not private.valid_group_password(p_password) then
    raise exception 'INVALID_INPUT';
  end if;
  insert into public.group_secrets (group_id, password_hash)
  values (p_group, extensions.crypt(p_password, extensions.gen_salt('bf', 10)))
  on conflict (group_id) do update set password_hash = excluded.password_hash;
  update public.groups g set has_password = true where g.id = p_group;
end;
$$;

-- The owner removes anyone else; an admin removes regular members only (NOT_OWNER for an admin).
create or replace function private.remove_group_member(p_user uuid, p_group uuid, p_member uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_my_role text;
  v_their_role text;
begin
  perform private.assert_caller(p_user);
  perform 1 from public.groups g where g.id = p_group for update;
  if not found or not private.is_group_manager(p_group, p_user) then
    raise exception 'NOT_GROUP_ADMIN';
  end if;
  if p_member is null or p_member = p_user then
    raise exception 'INVALID_INPUT';
  end if;
  v_my_role := private.group_role(p_group, p_user);
  v_their_role := private.group_role(p_group, p_member);
  if v_their_role is null then
    raise exception 'NOT_MEMBER';
  end if;
  if v_their_role <> 'member' and v_my_role <> 'owner' then
    raise exception 'NOT_OWNER';
  end if;
  delete from public.group_members m where m.group_id = p_group and m.user_id = p_member;
end;
$$;

-- 4. Owner-only RPC bodies -----------------------------------------------------------------------
-- As before, except that the old owner becomes an admin rather than a member.
create or replace function private.transfer_group_ownership(
  p_user uuid,
  p_group uuid,
  p_new_owner uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  perform 1 from public.groups g where g.id = p_group and g.owner_id = p_user for update;
  if not found then
    raise exception 'NOT_OWNER';
  end if;
  if p_new_owner is null or p_new_owner = p_user then
    raise exception 'INVALID_INPUT';
  end if;
  if private.group_role(p_group, p_new_owner) is null then
    raise exception 'NOT_MEMBER';
  end if;
  -- One owner per group (unique index): step down first.
  update public.group_members m set role = 'admin' where m.group_id = p_group and m.user_id = p_user;
  update public.group_members m set role = 'owner' where m.group_id = p_group and m.user_id = p_new_owner;
  update public.groups g set owner_id = p_new_owner where g.id = p_group;
end;
$$;

-- Makes a member an admin (p_admin true) or an admin a member again (false). Doing it twice is the
-- same as once.
create or replace function private.set_group_admin(
  p_user uuid,
  p_group uuid,
  p_member uuid,
  p_admin boolean
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  perform 1 from public.groups g where g.id = p_group and g.owner_id = p_user for update;
  if not found then
    raise exception 'NOT_OWNER';
  end if;
  if p_member is null or p_member = p_user or p_admin is null then
    raise exception 'INVALID_INPUT';
  end if;
  update public.group_members m
     set role = case when p_admin then 'admin' else 'member' end
   where m.group_id = p_group and m.user_id = p_member;
  if not found then
    raise exception 'NOT_MEMBER';
  end if;
end;
$$;

-- 5. Members list: owner, then admins, then members --------------------------------------------
create or replace function private.group_members(p_user uuid, p_group uuid)
returns table (
  user_id uuid,
  display_name text,
  avatar_path text,
  role text,
  joined_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  if private.group_role(p_group, p_user) is null then
    raise exception 'NOT_MEMBER';
  end if;
  return query
    select m.user_id, p.display_name, p.avatar_path, m.role, m.joined_at
      from public.group_members m
      join public.profiles p on p.id = m.user_id
     where m.group_id = p_group
     order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end,
              m.joined_at, m.user_id;
end;
$$;

-- 6. Account deletion: the longest-standing admin first, then member (R10) ----------------------
create or replace function private.hand_over_groups(p_user uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_group uuid;
  v_next uuid;
begin
  for v_group in
    select g.id from public.groups g where g.owner_id = p_user order by g.id for update
  loop
    select m.user_id into v_next
      from public.group_members m
     where m.group_id = v_group and m.user_id <> p_user
     order by (m.role = 'admin') desc, m.joined_at, m.user_id
     limit 1;
    if v_next is null then
      delete from public.groups g where g.id = v_group;
    else
      -- One owner per group (unique index): step down first.
      update public.group_members m set role = 'member'
       where m.group_id = v_group and m.user_id = p_user;
      update public.group_members m set role = 'owner'
       where m.group_id = v_group and m.user_id = v_next;
      update public.groups g set owner_id = v_next where g.id = v_group;
    end if;
  end loop;
end;
$$;

-- 7. Deleting posts ------------------------------------------------------------------------------
-- The author: a soft delete, with its replies (as in 20261130051903_post_replies_follow_parent).
-- The group's owner or an admin, or a moderator, on someone else's post: a placeholder that keeps
-- its replies; the original text and link go to group_post_removals. Anything else, including a
-- missing post, is NOT_ALLOWED. A post that's already deleted or removed is left as it is.
create or replace function private.delete_group_post(p_user uuid, p_post uuid, p_now timestamptz)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_post public.group_posts%rowtype;
begin
  perform private.assert_caller(p_user);
  select * into v_post from public.group_posts p where p.id = p_post for update;
  if not found
     or not (v_post.author_id = p_user
             or private.is_group_manager(v_post.group_id, p_user)
             or private.user_is_moderator(p_user)) then
    raise exception 'NOT_ALLOWED';
  end if;
  if v_post.author_id = p_user then
    update public.group_posts p set deleted_at = coalesce(p.deleted_at, p_now) where p.id = p_post;
    -- Its replies go with it (only top-level posts have replies).
    update public.group_posts p set deleted_at = p_now
     where p.parent_id = p_post and p.deleted_at is null;
    return;
  end if;
  if v_post.deleted_at is not null or v_post.removed_at is not null then
    return;
  end if;
  insert into public.group_post_removals (post_id, body, study_id, removed_by, removed_at)
  values (p_post, v_post.body, v_post.study_id, p_user, p_now);
  update public.group_posts p
     set body = '', study_id = null, removed_at = p_now, removed_by = p_user
   where p.id = p_post;
end;
$$;

-- 8. Removed posts can't be edited, replied to, reported or prayed for -------------------------
-- As in 20261129195138_groups.sql, plus: not removed.
create or replace function private.edit_group_post(
  p_user uuid,
  p_post uuid,
  p_body text,
  p_now timestamptz
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_created timestamptz;
begin
  perform private.assert_caller(p_user);
  select p.created_at into v_created
    from public.group_posts p
   where p.id = p_post and p.author_id = p_user
     and p.deleted_at is null and p.hidden_at is null and p.removed_at is null
     for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if p_now > v_created + interval '15 minutes' then
    raise exception 'EDIT_WINDOW_CLOSED';
  end if;
  if not private.valid_post_body(p_body) then
    raise exception 'INVALID_INPUT';
  end if;
  update public.group_posts p set body = p_body, edited_at = p_now where p.id = p_post;
end;
$$;

-- As in 20261201194839_group_prayer.sql, plus: the parent isn't removed.
create or replace function private.create_group_post(
  p_user uuid,
  p_group uuid,
  p_kind text,
  p_body text,
  p_study uuid,
  p_parent uuid,
  p_now timestamptz
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_parent_parent uuid;
  v_id uuid;
begin
  perform private.assert_caller(p_user);
  if private.group_role(p_group, p_user) is null then
    raise exception 'NOT_MEMBER';
  end if;
  if coalesce(p_kind not in ('message', 'question', 'prayer'), true)
     or not private.valid_post_body(p_body)
     or (p_kind = 'prayer' and (p_study is not null or p_parent is not null)) then
    raise exception 'INVALID_INPUT';
  end if;
  if p_parent is not null then
    select pp.parent_id into v_parent_parent
      from public.group_posts pp
     where pp.id = p_parent and pp.group_id = p_group
       and pp.deleted_at is null and pp.hidden_at is null and pp.removed_at is null;
    if not found then
      raise exception 'NOT_FOUND';
    end if;
    if v_parent_parent is not null then
      raise exception 'INVALID_INPUT';
    end if;
  end if;
  if p_study is not null and not private.can_access_study(p_user, p_study, p_now) then
    raise exception 'STUDY_NOT_ACCESSIBLE';
  end if;
  insert into public.group_posts (group_id, author_id, kind, study_id, parent_id, body, created_at)
  values (p_group, p_user, p_kind, p_study, p_parent, p_body, p_now)
  returning id into v_id;
  return v_id;
end;
$$;

-- As in 20261129195138_groups.sql, plus: a removed post is NOT_FOUND.
create or replace function private.report_content(
  p_user uuid,
  p_target_type text,
  p_target_id uuid,
  p_reason text,
  p_now timestamptz
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(p_reason);
  v_id uuid;
begin
  perform private.assert_caller(p_user);
  if coalesce(p_target_type not in ('post', 'user', 'group'), true)
     or p_target_id is null
     or coalesce(char_length(v_reason) not between 1 and 500, true) then
    raise exception 'INVALID_INPUT';
  end if;
  if p_target_type = 'post' then
    if not exists (select 1 from public.group_posts p
                    where p.id = p_target_id and p.deleted_at is null and p.removed_at is null
                      and private.group_role(p.group_id, p_user) is not null) then
      raise exception 'NOT_FOUND';
    end if;
  elsif p_target_type = 'user' then
    if p_target_id = p_user then
      raise exception 'INVALID_INPUT';
    end if;
    if not exists (select 1 from public.profiles p where p.id = p_target_id) then
      raise exception 'NOT_FOUND';
    end if;
  elsif not exists (select 1 from public.groups g where g.id = p_target_id) then
    raise exception 'NOT_FOUND';
  end if;
  select r.id into v_id
    from public.reports r
   where r.reporter_id = p_user and r.target_type = p_target_type
     and r.target_id = p_target_id and r.status = 'open';
  if found then
    return v_id;
  end if;
  insert into public.reports (reporter_id, target_type, target_id, reason, created_at)
  values (p_user, p_target_type, p_target_id, v_reason, p_now)
  returning id into v_id;
  return v_id;
end;
$$;

-- As in 20261201194839_group_prayer.sql, plus: not removed.
create or replace function private.visible_prayer_request(p_user uuid, p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_posts p
     where p.id = p_post
       and p.kind = 'prayer'
       and p.parent_id is null
       and p.deleted_at is null
       and p.hidden_at is null
       and p.removed_at is null
       and private.group_role(p.group_id, p_user) is not null
       and not exists (select 1 from public.user_blocks b
                        where b.blocker_id = p_user and b.blocked_id = p.author_id)
  );
$$;

-- 9. Moderators still read a removed post's original text in reports ----------------------------
create or replace function private.list_open_reports(p_user uuid)
returns table (
  id uuid,
  reporter_id uuid,
  target_type text,
  target_id uuid,
  target_text text,
  reason text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  if not private.user_is_moderator(p_user) then
    raise exception 'NOT_ALLOWED';
  end if;
  return query
    select r.id, r.reporter_id, r.target_type, r.target_id,
           case r.target_type
             when 'post' then coalesce(
               (select x.body from public.group_post_removals x where x.post_id = r.target_id),
               (select p.body from public.group_posts p where p.id = r.target_id))
             when 'user' then (select pr.display_name from public.profiles pr where pr.id = r.target_id)
             else (select g.name from public.groups g where g.id = r.target_id)
           end,
           r.reason, r.created_at
      from public.reports r
     where r.status = 'open'
     order by r.created_at, r.id;
end;
$$;

-- 10. Grants and the public wrapper for set_group_admin ------------------------------------------
revoke execute on function private.set_group_admin(uuid, uuid, uuid, boolean) from public, anon;
grant execute on function private.set_group_admin(uuid, uuid, uuid, boolean) to authenticated;

create or replace function public.set_group_admin(p_group_id uuid, p_user_id uuid, p_admin boolean)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.set_group_admin((select auth.uid()), p_group_id, p_user_id, p_admin); $$;

revoke execute on function public.set_group_admin(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_group_admin(uuid, uuid, boolean) to authenticated;
