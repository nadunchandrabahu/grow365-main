-- Task 2.6: the streak (SPEC R4, §6). get_my_streak() and record_study_view's current_streak.
--
-- R4: the current streak is the number of consecutive published study dates, counting back from
-- local_today if today's study is completed, or from local_today − 1 if it isn't yet, where each
-- date's study has a completed view by the user. When the view happened doesn't matter. Dates
-- with no published study are skipped. A study dated after local_today (tomorrow read early)
-- counts once its date arrives. The longest streak is the longest such run up to local_today.

-- 1. The rule (server-only helper) ----------------------------------------------------------
create or replace function private.streak(p_user uuid, p_now timestamptz)
returns table (current integer, longest integer, today_completed boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with today as (
    select private.local_date(p_user, p_now) as d
  ),
  -- Every published study date up to today, and whether the user completed its study.
  days as (
    select s.study_date,
           exists (
             select 1 from public.study_views v
              where v.user_id = p_user and v.study_id = s.id and v.completed
           ) as done
      from public.studies s, today t
     where s.is_published and s.study_date <= t.d
  ),
  flags as (
    select coalesce((select d.done from days d, today t where d.study_date = t.d), false) as today_done
  ),
  anchor as (
    select case when f.today_done then t.d else t.d - 1 end as a from flags f, today t
  ),
  -- The latest missed date at or before the anchor ends the current run.
  last_miss as (
    select max(d.study_date) as m from days d, anchor a where d.study_date <= a.a and not d.done
  ),
  -- Gaps and islands: consecutive completed dates share a group.
  runs as (
    select d.done,
           row_number() over (order by d.study_date)
             - row_number() over (partition by d.done order by d.study_date) as grp
      from days d
  )
  select
    (select count(*)::integer
       from days d, anchor a, last_miss l
      where d.done and d.study_date <= a.a and (l.m is null or d.study_date > l.m)),
    coalesce((select max(r.n)::integer
                from (select count(*) as n from runs where runs.done group by runs.grp) r), 0),
    f.today_done
  from flags f;
$$;
revoke execute on function private.streak(uuid, timestamptz) from public, anon, authenticated;

-- 2. get_my_streak (allowlisted body + public wrapper) ---------------------------------------
create or replace function private.get_my_streak(p_user uuid, p_now timestamptz)
returns table (current integer, longest integer, today_completed boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  return query select s.current, s.longest, s.today_completed from private.streak(p_user, p_now) s;
end;
$$;
revoke execute on function private.get_my_streak(uuid, timestamptz) from public, anon;
grant execute on function private.get_my_streak(uuid, timestamptz) to authenticated;

create or replace function public.get_my_streak()
returns table (current integer, longest integer, today_completed boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.get_my_streak((select auth.uid()), pg_catalog.now());
$$;
revoke execute on function public.get_my_streak() from public, anon;
grant execute on function public.get_my_streak() to authenticated;

-- 3. record_study_view also returns current_streak (SPEC §6) ---------------------------------
-- The return type changes, so both functions are dropped and created again (same rules as
-- 20261128182841_studies.sql, plus the streak after the report).
drop function public.record_study_view(uuid, integer);
drop function private.record_study_view(uuid, uuid, integer, timestamptz);

create function private.record_study_view(
  p_user uuid,
  p_study uuid,
  p_seconds integer,
  p_now timestamptz
)
returns table (completed boolean, current_streak integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_add integer;
  v_min integer;
  v_completed boolean;
begin
  perform private.assert_caller(p_user);
  if p_seconds is null or p_seconds < 1 then
    raise exception 'INVALID_INPUT';
  end if;
  if not private.can_access_study(p_user, p_study, p_now) then
    raise exception 'STUDY_NOT_ACCESSIBLE';
  end if;

  v_add := least(p_seconds, 60);
  v_min := coalesce(
    (select (c.value)::text::integer from public.app_config c where c.key = 'min_view_seconds'), 20);

  insert into public.study_views as v
    (user_id, study_id, first_viewed_at, last_viewed_at, total_seconds, completed, completed_at)
  values
    (p_user, p_study, p_now, p_now, v_add, v_add >= v_min,
     case when v_add >= v_min then p_now end)
  on conflict (user_id, study_id) do update
    set last_viewed_at = p_now,
        total_seconds = least(v.total_seconds + v_add, 7200),
        completed = v.completed or least(v.total_seconds + v_add, 7200) >= v_min,
        completed_at = coalesce(v.completed_at,
          case when least(v.total_seconds + v_add, 7200) >= v_min then p_now end)
  returning v.completed into v_completed;

  return query select v_completed, s.current from private.streak(p_user, p_now) s;
end;
$$;
revoke execute on function private.record_study_view(uuid, uuid, integer, timestamptz) from public, anon;
grant execute on function private.record_study_view(uuid, uuid, integer, timestamptz) to authenticated;

create function public.record_study_view(p_study_id uuid, p_seconds integer)
returns table (completed boolean, current_streak integer)
language sql
volatile
security invoker
set search_path = ''
as $$
  select * from private.record_study_view((select auth.uid()), p_study_id, p_seconds, pg_catalog.now());
$$;
revoke execute on function public.record_study_view(uuid, integer) from public, anon;
grant execute on function public.record_study_view(uuid, integer) to authenticated;
