-- Task 4.1: group posts as interactions (SPEC R2) and group handover on account deletion (R10).
--
-- 1. A message or question the user wrote and linked to a study is an interaction (R2), as long
--    as it isn't deleted or hidden: has_interaction and my_library count it (post_count).
-- 2. Before any auth user is deleted (delete-account, or the dashboard), each group they own
--    passes to its longest-standing member, or is deleted if nobody else is in it (decided with
--    the human, 2026-11-30: in the database, so no path can skip it).

-- 1. Interactions ----------------------------------------------------------------------------
create or replace function private.has_interaction(p_user uuid, p_study uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.bookmarks b
                  where b.user_id = p_user and b.study_id = p_study)
      or exists (select 1 from public.journal_entries j
                  where j.user_id = p_user and j.study_id = p_study)
      or exists (select 1 from public.group_posts p
                  where p.author_id = p_user and p.study_id = p_study
                    and p.deleted_at is null and p.hidden_at is null);
$$;
revoke execute on function private.has_interaction(uuid, uuid) from public, anon, authenticated;

create or replace function private.my_library(p_user uuid, p_now timestamptz)
returns table (
  study_id uuid,
  study_date date,
  title text,
  cover_path text,
  bookmarked boolean,
  journal_count integer,
  post_count integer,
  accessible boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_paywall boolean;
  v_entitled boolean;
begin
  perform private.assert_caller(p_user);
  v_today := private.local_date(p_user, p_now);
  v_paywall := private.paywall_enabled();
  v_entitled := private.has_active_entitlement(p_user, p_now);
  return query
    with bookmarked as (
      select b.study_id from public.bookmarks b where b.user_id = p_user
    ),
    journaled as (
      select j.study_id, count(*)::integer as n
        from public.journal_entries j
       where j.user_id = p_user and j.study_id is not null
       group by j.study_id
    ),
    posted as (
      select p.study_id, count(*)::integer as n
        from public.group_posts p
       where p.author_id = p_user and p.study_id is not null
         and p.deleted_at is null and p.hidden_at is null
       group by p.study_id
    )
    select s.id,
           s.study_date,
           s.title,
           s.cover_path,
           exists (select 1 from bookmarked b where b.study_id = s.id),
           coalesce(jd.n, 0),
           coalesce(pd.n, 0),
           private.access_decision(
             s.study_date between v_today - 1 and v_today + 1,
             true,
             v_paywall,
             v_entitled)
      from public.studies s
      left join journaled jd on jd.study_id = s.id
      left join posted pd on pd.study_id = s.id
     where s.is_published
       and (jd.study_id is not null
            or pd.study_id is not null
            or exists (select 1 from bookmarked b where b.study_id = s.id))
     order by s.study_date desc;
end;
$$;
revoke execute on function private.my_library(uuid, timestamptz) from public, anon;
grant execute on function private.my_library(uuid, timestamptz) to authenticated;

-- 2. Group handover on account deletion (R10) ------------------------------------------------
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
     order by m.joined_at, m.user_id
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
revoke execute on function private.hand_over_groups(uuid) from public, anon, authenticated;

create or replace function private.handle_deleted_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.hand_over_groups(old.id);
  return old;
end;
$$;
revoke execute on function private.handle_deleted_user() from public, anon, authenticated;

create trigger on_auth_user_deleted_hand_over_groups
  before delete on auth.users
  for each row execute function private.handle_deleted_user();
