-- Group tabs and prayer requests (human's request and plan, approved 2026-12-02; SPEC R6, R9).
--
-- 1. A third post kind, 'prayer'. The group screen shows one tab per kind (Discussion = message,
--    Questions = question, Prayer = prayer). A prayer request has no study link and is never a
--    reply; replies in any tab stay 'message' (they're read with their parent, whatever its kind).
-- 2. "I prayed": prayer_marks, one row per member per prayer request. Only counts leave the
--    server: the table has RLS on, no policies and no client grants, and is read and written
--    through prayer_counts and set_prayed, so nobody can see who prayed.
--    Marks go with the post (hard delete) and with the account (R10, auth.users cascade).
-- 3. notification_prefs.group_prayer: the person's switch for prayer-request pushes (default on).
-- 4. An index for one tab's page of top-level posts.

-- 1. The prayer kind ---------------------------------------------------------------------------
alter table public.group_posts drop constraint group_posts_kind_check;
alter table public.group_posts
  add constraint group_posts_kind_check check (kind in ('message', 'question', 'prayer'));

create index group_posts_group_kind_created_idx
  on public.group_posts (group_id, kind, created_at desc)
  where parent_id is null;

-- As in 20261129195138_groups.sql, plus: a prayer request takes no study and can't be a reply.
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
       and pp.deleted_at is null and pp.hidden_at is null;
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

-- 2. "I prayed" --------------------------------------------------------------------------------
create table public.prayer_marks (
  post_id uuid not null references public.group_posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index prayer_marks_user_id_idx on public.prayer_marks (user_id);

comment on table public.prayer_marks is
  '"I prayed" on group prayer requests (R6). Server only: counts through prayer_counts().';

alter table public.prayer_marks enable row level security;
revoke all on table public.prayer_marks from anon, authenticated;
grant all on table public.prayer_marks to service_role;

-- A prayer request the user can see and mark: top level, not deleted or hidden, in a group they
-- belong to, and not by someone they blocked (the same rule as the group_posts read policy).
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
       and private.group_role(p.group_id, p_user) is not null
       and not exists (select 1 from public.user_blocks b
                        where b.blocker_id = p_user and b.blocked_id = p.author_id)
  );
$$;
revoke execute on function private.visible_prayer_request(uuid, uuid)
  from public, anon, authenticated;

-- How many people prayed for each of these posts, and whether the caller did. Posts the caller
-- can't see, and posts that aren't prayer requests, are left out. At most 100 ids per call.
create or replace function private.prayer_counts(p_user uuid, p_posts uuid[])
returns table (post_id uuid, prayed_count integer, prayed_by_me boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  if p_posts is null or coalesce(pg_catalog.cardinality(p_posts), 0) > 100 then
    raise exception 'INVALID_INPUT';
  end if;
  return query
    select ids.id,
           (select count(*)::integer from public.prayer_marks m where m.post_id = ids.id),
           exists (select 1 from public.prayer_marks m
                    where m.post_id = ids.id and m.user_id = p_user)
      from (select distinct u.id from pg_catalog.unnest(p_posts) as u(id)) ids
     where private.visible_prayer_request(p_user, ids.id);
end;
$$;

-- Marks (p_prayed true) or unmarks the caller's "I prayed". Doing it twice is the same as once.
-- Returns the new count. A post the caller can't see is NOT_FOUND; a message, question or reply
-- is INVALID_INPUT.
create or replace function private.set_prayed(
  p_user uuid,
  p_post uuid,
  p_prayed boolean,
  p_now timestamptz
)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_parent uuid;
  v_count integer;
begin
  perform private.assert_caller(p_user);
  if p_post is null or p_prayed is null then
    raise exception 'INVALID_INPUT';
  end if;
  select p.kind, p.parent_id into v_kind, v_parent
    from public.group_posts p where p.id = p_post;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_kind <> 'prayer' or v_parent is not null then
    raise exception 'INVALID_INPUT';
  end if;
  if not private.visible_prayer_request(p_user, p_post) then
    raise exception 'NOT_FOUND';
  end if;
  if p_prayed then
    insert into public.prayer_marks (post_id, user_id, created_at)
    values (p_post, p_user, p_now)
    on conflict (post_id, user_id) do nothing;
  else
    delete from public.prayer_marks m where m.post_id = p_post and m.user_id = p_user;
  end if;
  select count(*)::integer into v_count from public.prayer_marks m where m.post_id = p_post;
  return v_count;
end;
$$;

revoke execute on function private.prayer_counts(uuid, uuid[]) from public, anon, authenticated;
revoke execute on function private.set_prayed(uuid, uuid, boolean, timestamptz)
  from public, anon, authenticated;
grant execute on function private.prayer_counts(uuid, uuid[]) to authenticated;
grant execute on function private.set_prayed(uuid, uuid, boolean, timestamptz) to authenticated;

create or replace function public.prayer_counts(p_post_ids uuid[])
returns table (post_id uuid, prayed_count integer, prayed_by_me boolean)
language sql stable security invoker set search_path = ''
as $$ select * from private.prayer_counts((select auth.uid()), p_post_ids); $$;

create or replace function public.set_prayed(p_post_id uuid, p_prayed boolean)
returns integer
language sql volatile security invoker set search_path = ''
as $$ select private.set_prayed((select auth.uid()), p_post_id, p_prayed, pg_catalog.now()); $$;

revoke execute on function public.prayer_counts(uuid[]) from public, anon;
revoke execute on function public.set_prayed(uuid, boolean) from public, anon;
grant execute on function public.prayer_counts(uuid[]) to authenticated;
grant execute on function public.set_prayed(uuid, boolean) to authenticated;

-- 3. The prayer-request push switch -------------------------------------------------------------
alter table public.notification_prefs
  add column group_prayer boolean not null default true;
grant insert (group_prayer), update (group_prayer)
  on table public.notification_prefs to authenticated;
