-- 6.1l "Lou's updates" (SPEC R16; the human's request and decisions, 2026-12-14): one group that
-- every account is in, "Updates by Lucien Fortier".
--   - groups.everyone marks it (at most one). It has no owner, so nobody manages it from the app
--     (rename, picture, password, invites, removing people, deleting it); changes are made here, on
--     the server, when the human asks. No 200-member cap for it.
--   - Read only: only accounts on group_posters may post there, and only top-level messages; nobody
--     replies, and no "I did it" is shared there. The list starts empty: the human names the posters
--     later, and they are added by a new migration.
--   - Nobody can leave it (CANT_LEAVE); muting works as in any group.
--   - Every account joins: everyone now, and each new account at sign-up.
--   - It holds every user, so its members see only the posters (whose updates need their names) and
--     themselves, in group_members and the group_members RPC; group_today leaves "who read today"
--     empty there.

-- The group -----------------------------------------------------------------------------------------
alter table public.groups add column everyone boolean not null default false;
alter table public.groups alter column owner_id drop not null;
alter table public.groups add constraint groups_owner_check check (everyone or owner_id is not null);
alter table public.groups drop constraint groups_member_count_check;
alter table public.groups add constraint groups_member_count_check
  check (member_count >= 0 and (everyone or member_count <= 200));
create unique index groups_one_everyone_idx on public.groups (everyone) where everyone;

insert into public.groups (id, name, description, owner_id, everyone)
values ('00000000-0000-4000-8000-00000000a000', 'Lou''s updates', 'Updates by Lucien Fortier', null, true);

-- Every account now (the count trigger keeps member_count).
insert into public.group_members (group_id, user_id, role)
select '00000000-0000-4000-8000-00000000a000', p.id, 'member'
  from public.profiles p
on conflict do nothing;

-- Joins the everyone's group, if there is one. Server only.
create function private.join_everyone_group(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.group_members (group_id, user_id, role)
  select g.id, p_user, 'member' from public.groups g where g.everyone
  on conflict do nothing;
$$;
revoke execute on function private.join_everyone_group(uuid) from public, anon, authenticated;

-- As in 20261201064605_social_sign_in.sql, plus joining the everyone's group.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_provider text := coalesce(new.raw_app_meta_data, '{}'::jsonb) ->> 'provider';
begin
  if private.is_social_provider(v_provider) then
    insert into public.profiles (id, display_name, timezone, terms_accepted_at)
    values (new.id, private.social_display_name(v_meta), 'UTC', null);
    perform private.join_everyone_group(new.id);
    return new;
  end if;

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
  perform private.join_everyone_group(new.id);
  return new;
end;
$$;

-- The posters ---------------------------------------------------------------------------------------
create table public.group_posters (
  group_id uuid not null,
  user_id uuid not null,
  added_at timestamptz not null default now(),
  primary key (group_id, user_id),
  foreign key (group_id, user_id) references public.group_members (group_id, user_id) on delete cascade
);
create index group_posters_user_id_idx on public.group_posters (user_id);
alter table public.group_posters enable row level security;
revoke all on table public.group_posters from public, anon, authenticated;
grant select on table public.group_posters to authenticated;
grant all on table public.group_posters to service_role;
-- The app asks whether the person may post; nobody is added or removed from it.
create policy "group_posters: users read their own"
  on public.group_posters for select to authenticated
  using (user_id = (select auth.uid()));

create function private.group_posters_everyone_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.groups g where g.id = new.group_id and g.everyone) then
    raise exception using errcode = 'check_violation', message = 'POSTERS_ONLY_IN_EVERYONE_GROUP';
  end if;
  return new;
end;
$$;
revoke execute on function private.group_posters_everyone_only() from public, anon, authenticated;
create trigger group_posters_everyone_only
  before insert or update on public.group_posters
  for each row execute function private.group_posters_everyone_only();

-- Read only: every write of a post goes through here, so create_group_post and record_practice
-- (an "I did it" share) both meet it.
create function private.guard_everyone_posts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.groups g where g.id = new.group_id and g.everyone) then
    return new;
  end if;
  if new.kind = 'practice'
     or not exists (select 1 from public.group_posters gp
                     where gp.group_id = new.group_id and gp.user_id = new.author_id) then
    raise exception 'READ_ONLY_GROUP';
  end if;
  if new.kind <> 'message' or new.parent_id is not null then
    raise exception 'INVALID_INPUT';
  end if;
  return new;
end;
$$;
revoke execute on function private.guard_everyone_posts() from public, anon, authenticated;
create trigger group_posts_everyone_read_only
  before insert on public.group_posts
  for each row execute function private.guard_everyone_posts();

-- Who a member may see in a group's member rows: everyone in an ordinary group; in the everyone's
-- group only the posters and themselves. Answers about auth.uid() only, like is_group_member.
create function private.sees_member(p_group uuid, p_member uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_group_member(p_group)
     and (
       not exists (select 1 from public.groups g where g.id = p_group and g.everyone)
       or p_member = (select auth.uid())
       or exists (select 1 from public.group_posters gp where gp.group_id = p_group and gp.user_id = p_member)
     );
$$;
revoke execute on function private.sees_member(uuid, uuid) from public, anon, authenticated;
grant execute on function private.sees_member(uuid, uuid) to authenticated;

drop policy "group_members: members read their group's members" on public.group_members;
create policy "group_members: members read their group's members"
  on public.group_members for select to authenticated
  using (private.sees_member(group_id, user_id));

-- As in 20261201225046_group_admins.sql, with the everyone's group's members hidden.
create or replace function private.group_members(p_user uuid, p_group uuid)
returns table (user_id uuid, display_name text, avatar_path text, role text, joined_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_everyone boolean;
begin
  perform private.assert_caller(p_user);
  if private.group_role(p_group, p_user) is null then
    raise exception 'NOT_MEMBER';
  end if;
  select g.everyone into v_everyone from public.groups g where g.id = p_group;
  return query
    select m.user_id, p.display_name, p.avatar_path, m.role, m.joined_at
      from public.group_members m
      join public.profiles p on p.id = m.user_id
     where m.group_id = p_group
       and (not v_everyone
            or m.user_id = p_user
            or exists (select 1 from public.group_posters gp
                        where gp.group_id = p_group and gp.user_id = m.user_id))
     order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end,
              m.joined_at, m.user_id;
end;
$$;

-- As in 20261213223221_special_studies.sql, with "who read today" left empty in the everyone's
-- group (it holds every user, and the app shows no today card there).
create or replace function private.group_today(p_user uuid, p_group uuid, p_now timestamptz)
returns table (study_id uuid, title text, member_count integer, completed_count integer, completed_user_ids uuid[])
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_everyone boolean;
begin
  perform private.assert_caller(p_user);
  if private.group_role(p_group, p_user) is null then
    raise exception 'NOT_MEMBER';
  end if;
  v_today := private.local_date(p_user, p_now);
  select g.everyone into v_everyone from public.groups g where g.id = p_group;
  return query
    with done as (
      select m.user_id, m.joined_at
        from public.group_members m
       where m.group_id = p_group
         and not v_everyone
         and exists (
           select 1
             from public.study_views v
             join public.studies s on s.id = v.study_id
            where v.user_id = m.user_id
              and v.completed
              and s.is_published
              and s.special_label is null
              and s.study_date = private.local_date(m.user_id, p_now))
    )
    select (select s.id from public.studies s
             where s.study_date = v_today and s.is_published and s.special_label is null),
           (select s.title from public.studies s
             where s.study_date = v_today and s.is_published and s.special_label is null),
           (select g.member_count from public.groups g where g.id = p_group),
           (select count(*)::integer from done),
           coalesce((select array_agg(d.user_id order by d.joined_at, d.user_id) from done d),
                    '{}'::uuid[]);
end;
$$;

-- As in 20261129195138_groups.sql, plus CANT_LEAVE for the everyone's group.
create or replace function private.leave_group(p_user uuid, p_group uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
begin
  perform private.assert_caller(p_user);
  perform 1 from public.groups g where g.id = p_group for update;
  v_role := private.group_role(p_group, p_user);
  if v_role is null then
    raise exception 'NOT_MEMBER';
  end if;
  if exists (select 1 from public.groups g where g.id = p_group and g.everyone) then
    raise exception 'CANT_LEAVE';
  end if;
  if v_role = 'owner' then
    if exists (select 1 from public.group_members m
                where m.group_id = p_group and m.user_id <> p_user) then
      raise exception 'OWNER_MUST_TRANSFER';
    end if;
    delete from public.groups g where g.id = p_group;
  else
    delete from public.group_members m where m.group_id = p_group and m.user_id = p_user;
  end if;
end;
$$;
