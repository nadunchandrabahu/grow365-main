-- 6.1k (SPEC R13; the human's request, 2026-12-14): "Done today" only on the study it was for.
-- practice_status also says which study today's share was for, so that card and its reader read
-- "Done today" with a tick while every other "I did it" is greyed out. Null when nothing was
-- shared today, or the shared study has since been deleted (the share keeps a null study).
-- The return type changes, so both functions are dropped and made again with the same rights.

drop function public.practice_status();
drop function private.practice_status(uuid, timestamptz);

create function private.practice_status(p_user uuid, p_now timestamptz)
returns table (practice_count integer, done_today boolean, today_study_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  return query
    select private.practice_count(p_user),
           private.practice_done_today(p_user, p_now),
           (select r.study_id
              from public.practice_reports r
             where r.user_id = p_user
               and r.created_at > p_now - interval '2 days'
               and r.created_at <= p_now + interval '2 days'
               and private.local_date(p_user, r.created_at) = private.local_date(p_user, p_now)
             order by r.created_at desc
             limit 1);
end;
$$;
revoke execute on function private.practice_status(uuid, timestamptz) from public, anon, authenticated;
grant execute on function private.practice_status(uuid, timestamptz) to authenticated;

create function public.practice_status()
returns table (practice_count integer, done_today boolean, today_study_id uuid)
language sql stable security invoker set search_path = ''
as $$ select * from private.practice_status((select auth.uid()), pg_catalog.now()); $$;
revoke execute on function public.practice_status() from public, anon;
grant execute on function public.practice_status() to authenticated;
