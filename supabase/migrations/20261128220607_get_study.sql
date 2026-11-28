-- Task 2.5: get_study() for the reader (SPEC §6, §7). One study, only when the caller can open it
-- (R1 window or R2 interaction), plus the reader mode from app_config so the app builds the URL
-- in one round trip. Same shape as the 2.1 RPCs: an allowlisted private body that checks the
-- caller, and a SECURITY INVOKER public wrapper passing auth.uid() and now().

create or replace function private.get_study(p_user uuid, p_study uuid, p_now timestamptz)
returns table (
  id uuid,
  study_date date,
  title text,
  cover_path text,
  express_url text,
  scripture_ref text,
  reader_mode text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  if p_study is null or not private.can_access_study(p_user, p_study, p_now) then
    raise exception 'STUDY_NOT_ACCESSIBLE';
  end if;
  return query
    select s.id, s.study_date, s.title, s.cover_path, s.express_url, s.scripture_ref,
           coalesce(
             (select c.value #>> '{}' from public.app_config c where c.key = 'reader_mode'),
             'page')
      from public.studies s
     where s.id = p_study;
end;
$$;

revoke execute on function private.get_study(uuid, uuid, timestamptz) from public, anon;
grant execute on function private.get_study(uuid, uuid, timestamptz) to authenticated;

create or replace function public.get_study(p_study_id uuid)
returns table (
  id uuid,
  study_date date,
  title text,
  cover_path text,
  express_url text,
  scripture_ref text,
  reader_mode text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.get_study((select auth.uid()), p_study_id, pg_catalog.now());
$$;

revoke execute on function public.get_study(uuid) from public, anon;
grant execute on function public.get_study(uuid) to authenticated;
