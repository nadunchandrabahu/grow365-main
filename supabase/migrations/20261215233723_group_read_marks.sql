-- 6.1y The seam's dot is orange only for new posts (the human's request, 2026-12-16; SPEC §8
-- "Seams between posts", R15).
--
-- A group feed colours the dot before each post orange while the post (or a reply under it) is new
-- to the person: written by someone else after their read mark on that tab. The marks live in
-- group_reads, which clients can't read (6.1i), so this gives a member their own marks for one
-- group, one row per tab: the mark, or their joining time on a tab they've never looked at (the
-- same "since" group_unread_counts counts from). The app asks once per visit, before it marks the
-- tab read, so posts that were new when the person came in stay orange until they leave.
-- Errors: NOT_MEMBER (not in the group, or no such group).

create or replace function private.group_read_marks(p_user uuid, p_group uuid)
returns table (tab text, read_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_joined timestamptz;
begin
  perform private.assert_caller(p_user);
  select m.joined_at into v_joined
    from public.group_members m
   where m.group_id = p_group and m.user_id = p_user;
  if v_joined is null then
    raise exception 'NOT_MEMBER';
  end if;
  return query
  select t.tab,
         coalesce((select r.read_at from public.group_reads r
                    where r.group_id = p_group and r.user_id = p_user and r.tab = t.tab),
                  v_joined)
    from (values ('discussion'), ('questions'), ('prayer')) as t(tab);
end;
$$;
revoke execute on function private.group_read_marks(uuid, uuid) from public, anon, authenticated;
grant execute on function private.group_read_marks(uuid, uuid) to authenticated;

-- Public wrapper (SECURITY INVOKER): the caller.
create or replace function public.group_read_marks(p_group_id uuid)
returns table (tab text, read_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$ select * from private.group_read_marks((select auth.uid()), p_group_id); $$;
revoke execute on function public.group_read_marks(uuid) from public, anon;
grant execute on function public.group_read_marks(uuid) to authenticated;
