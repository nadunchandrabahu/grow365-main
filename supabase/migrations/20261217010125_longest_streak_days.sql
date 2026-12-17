-- 6.1aj: the longest-streak page (SPEC R4, §6). my_longest_streak_days() lists the studies in the
-- caller's longest streak ever, newest first: the longest run of days read in a row, as
-- private.streak counts `longest` (days without a study are skipped, as R4 skips them). When two
-- runs are as long, the later one is shown, so while the current streak is the record, this is
-- the current streak. Each row has the day, its study (R1a) and whether the caller can open it
-- now (R1/R2), as my_streak_days does.

create or replace function private.my_longest_streak_days(p_user uuid, p_now timestamptz)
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
begin
  perform private.assert_caller(p_user);

  return query
    with today as (
      select private.local_date(p_user, p_now) as d
    ),
    first_day as (
      select min(s.study_date) as f
        from public.studies s
       where s.is_published and s.special_label is null
    ),
    days as (
      select g.day::date as day,
             x.id as sid,
             exists (
               select 1 from public.study_views v
                where v.user_id = p_user
                  and v.study_id = x.id
                  and v.read_on = g.day::date
                  and v.completed
             ) as done
        from today t, first_day fd,
             generate_series(fd.f::timestamp, t.d::timestamp, interval '1 day') g(day)
       cross join lateral (select private.study_on(g.day::date) as id) x
       where x.id is not null
    ),
    -- Gaps and islands, as private.streak: consecutive days read share a group.
    runs as (
      select d.day, d.sid, d.done,
             row_number() over (order by d.day)
               - row_number() over (partition by d.done order by d.day) as grp
        from days d
    ),
    best as (
      select r.grp
        from runs r
       where r.done
       group by r.grp
       order by count(*) desc, max(r.day) desc
       limit 1
    )
    select r.day,
           st.id,
           st.title,
           st.scripture_ref,
           st.cover_path,
           private.can_access_study(p_user, st.id, p_now)
      from runs r
      join best b on b.grp = r.grp
      join public.studies st on st.id = r.sid
     where r.done
     order by r.day desc;
end;
$$;
revoke execute on function private.my_longest_streak_days(uuid, timestamptz) from public, anon;
grant execute on function private.my_longest_streak_days(uuid, timestamptz) to authenticated;

create or replace function public.my_longest_streak_days()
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
  select * from private.my_longest_streak_days((select auth.uid()), pg_catalog.now());
$$;
revoke execute on function public.my_longest_streak_days() from public, anon;
grant execute on function public.my_longest_streak_days() to authenticated;
