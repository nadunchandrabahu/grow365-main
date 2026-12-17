-- 6.1ai: the streak page (SPEC R4, §6). my_streak_days() lists the studies in the caller's current
-- streak, newest first: one row per day of the run, the study for that day (R1a) and whether the
-- caller can open it now (R1/R2). The rows are exactly the days get_my_streak's `current` counts:
-- the run ends at today when today's study is read, else at yesterday, and its days are the
-- latest `current` days at or before that end that have a study (days without one are skipped,
-- as R4 skips them).

create or replace function private.my_streak_days(p_user uuid, p_now timestamptz)
returns table (
  study_date date,
  study_id uuid,
  title text,
  scripture_ref text,
  cover_path text,
  can_open boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_current integer;
  v_today_done boolean;
  v_end date;
  v_first date;
begin
  perform private.assert_caller(p_user);

  select s.current, s.today_completed into v_current, v_today_done
    from private.streak(p_user, p_now) s;
  if coalesce(v_current, 0) = 0 then
    return;
  end if;

  v_end := private.local_date(p_user, p_now) - case when v_today_done then 0 else 1 end;
  select min(s.study_date) into v_first
    from public.studies s
   where s.is_published and s.special_label is null;

  return query
    select g.day::date,
           st.id,
           st.title,
           st.scripture_ref,
           st.cover_path,
           private.can_access_study(p_user, st.id, p_now)
      from generate_series(v_end::timestamp, v_first::timestamp, interval '-1 day') g(day)
     cross join lateral (select private.study_on(g.day::date) as id) x
      join public.studies st on st.id = x.id
     order by g.day desc
     limit v_current;
end;
$$;
revoke execute on function private.my_streak_days(uuid, timestamptz) from public, anon;
grant execute on function private.my_streak_days(uuid, timestamptz) to authenticated;

create or replace function public.my_streak_days()
returns table (
  study_date date,
  study_id uuid,
  title text,
  scripture_ref text,
  cover_path text,
  can_open boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.my_streak_days((select auth.uid()), pg_catalog.now());
$$;
revoke execute on function public.my_streak_days() from public, anon;
grant execute on function public.my_streak_days() to authenticated;
