-- Task 3.3: My Studies (SPEC R2, §6). Every published study the caller has interacted with
-- (a bookmark or a linked journal entry; 4.1 adds group posts), newest first, and whether it
-- opens now. Users can't read `studies`, so this is the only way the list sees titles and dates.
--
-- `accessible` is the R1/R2 rule for each row: in the caller's window, or reached through the
-- interaction while the paywall is off or the caller has the entitlement. With the paywall off
-- (until Phase 7) every listed study is accessible; the app shows a lock when it isn't.
-- Unpublished studies are left out: their titles aren't shown to anyone.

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
    )
    select s.id,
           s.study_date,
           s.title,
           s.cover_path,
           exists (select 1 from bookmarked b where b.study_id = s.id),
           coalesce(jd.n, 0),
           0, -- group posts arrive in 4.1
           private.access_decision(
             s.study_date between v_today - 1 and v_today + 1,
             true,
             v_paywall,
             v_entitled)
      from public.studies s
      left join journaled jd on jd.study_id = s.id
     where s.is_published
       and (jd.study_id is not null or exists (select 1 from bookmarked b where b.study_id = s.id))
     order by s.study_date desc;
end;
$$;

revoke execute on function private.my_library(uuid, timestamptz) from public, anon;
grant execute on function private.my_library(uuid, timestamptz) to authenticated;

create or replace function public.my_library()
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
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.my_library((select auth.uid()), pg_catalog.now());
$$;

revoke execute on function public.my_library() from public, anon;
grant execute on function public.my_library() to authenticated;
