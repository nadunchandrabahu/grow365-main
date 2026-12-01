-- Home redesign (2026-12-01): each home card shows the study's short summary under its cover, so
-- home_studies() also returns `summary` (the optional Form field, SPEC §5). Adding a column to a
-- function's result needs drop + create; the body, access checks and grants are otherwise the
-- same as 20261128182841_studies.sql. The new column is last, so existing readers are unaffected.

drop function public.home_studies();
drop function private.home_studies(uuid, timestamptz);

create function private.home_studies(p_user uuid, p_now timestamptz)
returns table (
  id uuid,
  study_date date,
  relative_day integer,
  title text,
  cover_path text,
  express_url text,
  scripture_ref text,
  summary text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date;
begin
  perform private.assert_caller(p_user);
  v_today := private.local_date(p_user, p_now);
  return query
    select s.id, s.study_date, (s.study_date - v_today)::integer, s.title, s.cover_path,
           s.express_url, s.scripture_ref, s.summary
      from public.studies s
     where s.is_published
       and s.study_date between v_today - 1 and v_today + 1
     order by s.study_date;
end;
$$;

revoke execute on function private.home_studies(uuid, timestamptz) from public, anon;
grant execute on function private.home_studies(uuid, timestamptz) to authenticated;

create function public.home_studies()
returns table (
  id uuid,
  study_date date,
  relative_day integer,
  title text,
  cover_path text,
  express_url text,
  scripture_ref text,
  summary text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.home_studies((select auth.uid()), pg_catalog.now());
$$;

revoke execute on function public.home_studies() from public, anon;
grant execute on function public.home_studies() to authenticated;
