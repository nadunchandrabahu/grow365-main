-- 6.1i Unread counts on groups (the human's request and plan approval, 2026-12-14; SPEC R15).
--
-- Each member has a read mark per group tab (Discussion, Questions, Prayer): when they last looked
-- at it. A post is unread for them when someone else wrote it after they joined and after their
-- mark on its tab, and they can see it in that tab: not deleted, hidden or removed, not by someone
-- they blocked, and (a reply) under a post they can see. A reply counts in its post's tab;
-- "I did it" (practice) posts are in Discussion. Each tab's count stops at 100 ("99+" in the app).
--
-- Marks go with the membership (leaving, removal, account deletion). Existing members start with
-- every tab read when this ships, so nobody opens the app to a wall of old posts. Someone joining
-- later has no marks until they look; until then their joining time stands in.

create table public.group_reads (
  group_id uuid not null,
  user_id uuid not null,
  tab text not null check (tab in ('discussion', 'questions', 'prayer')),
  read_at timestamptz not null,
  primary key (group_id, user_id, tab),
  foreign key (group_id, user_id)
    references public.group_members (group_id, user_id) on delete cascade
);
comment on table public.group_reads is
  'When each member last looked at each tab of a group (6.1i). Server only: written by mark_group_read, read by group_unread_counts.';

-- Server only: RLS on, no policies, no client privileges.
alter table public.group_reads enable row level security;
revoke all on public.group_reads from public, anon, authenticated;

insert into public.group_reads (group_id, user_id, tab, read_at)
select m.group_id, m.user_id, t.tab, now()
  from public.group_members m
 cross join (values ('discussion'), ('questions'), ('prayer')) as t(tab);

-- The tab a post kind is shown in.
create or replace function private.group_tab(p_kind text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_kind
           when 'question' then 'questions'
           when 'prayer' then 'prayer'
           else 'discussion'
         end;
$$;
revoke execute on function private.group_tab(text) from public, anon, authenticated;

-- How many posts in one tab of one group are unread for p_user: written by someone else after
-- p_since and up to p_now, visible to them in that tab. Stops at 100.
create or replace function private.unread_in_tab(
  p_user uuid,
  p_group uuid,
  p_tab text,
  p_since timestamptz,
  p_now timestamptz
)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from (
    select 1
      from public.group_posts p
      left join public.group_posts t on t.id = p.parent_id
     where p.group_id = p_group
       and p.created_at > p_since
       and p.created_at <= p_now
       and p.author_id <> p_user
       and p.deleted_at is null
       and p.hidden_at is null
       and p.removed_at is null
       and (t.id is null or (t.deleted_at is null and t.hidden_at is null))
       and private.group_tab(coalesce(t.kind, p.kind)) = p_tab
       and not exists (select 1 from public.user_blocks b
                        where b.blocker_id = p_user
                          and b.blocked_id in (p.author_id, coalesce(t.author_id, p.author_id)))
     limit 100
  ) as unread;
$$;
revoke execute on function private.unread_in_tab(uuid, uuid, text, timestamptz, timestamptz)
  from public, anon, authenticated;

-- Every group p_user is in, with each tab's unread count and whether they muted the group.
create or replace function private.group_unread_counts(p_user uuid, p_now timestamptz)
returns table (group_id uuid, discussion integer, questions integer, prayer integer, muted boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  return query
  select m.group_id,
         private.unread_in_tab(p_user, m.group_id, 'discussion',
           coalesce((select r.read_at from public.group_reads r
                      where r.group_id = m.group_id and r.user_id = p_user and r.tab = 'discussion'),
                    m.joined_at), p_now),
         private.unread_in_tab(p_user, m.group_id, 'questions',
           coalesce((select r.read_at from public.group_reads r
                      where r.group_id = m.group_id and r.user_id = p_user and r.tab = 'questions'),
                    m.joined_at), p_now),
         private.unread_in_tab(p_user, m.group_id, 'prayer',
           coalesce((select r.read_at from public.group_reads r
                      where r.group_id = m.group_id and r.user_id = p_user and r.tab = 'prayer'),
                    m.joined_at), p_now),
         m.muted
    from public.group_members m
   where m.user_id = p_user;
end;
$$;
revoke execute on function private.group_unread_counts(uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function private.group_unread_counts(uuid, timestamptz) to authenticated;

-- Marks one tab as read up to p_now. A mark only moves forward. Errors: INVALID_INPUT (not one of
-- the three tabs), NOT_MEMBER (not in the group, or no such group).
create or replace function private.mark_group_read(
  p_user uuid,
  p_group uuid,
  p_tab text,
  p_now timestamptz
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  if p_tab is null or p_tab not in ('discussion', 'questions', 'prayer') then
    raise exception 'INVALID_INPUT';
  end if;
  if private.group_role(p_group, p_user) is null then
    raise exception 'NOT_MEMBER';
  end if;
  insert into public.group_reads as r (group_id, user_id, tab, read_at)
  values (p_group, p_user, p_tab, p_now)
  on conflict (group_id, user_id, tab)
  do update set read_at = greatest(r.read_at, excluded.read_at);
end;
$$;
revoke execute on function private.mark_group_read(uuid, uuid, text, timestamptz)
  from public, anon, authenticated;
grant execute on function private.mark_group_read(uuid, uuid, text, timestamptz) to authenticated;

-- Public wrappers (SECURITY INVOKER): the caller and the server's time.
create or replace function public.group_unread_counts()
returns table (group_id uuid, discussion integer, questions integer, prayer integer, muted boolean)
language sql
stable
security invoker
set search_path = ''
as $$ select * from private.group_unread_counts((select auth.uid()), now()); $$;
revoke execute on function public.group_unread_counts() from public, anon;
grant execute on function public.group_unread_counts() to authenticated;

create or replace function public.mark_group_read(p_group_id uuid, p_tab text)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$ select private.mark_group_read((select auth.uid()), p_group_id, p_tab, now()); $$;
revoke execute on function public.mark_group_read(uuid, text) from public, anon;
grant execute on function public.mark_group_read(uuid, text) to authenticated;
