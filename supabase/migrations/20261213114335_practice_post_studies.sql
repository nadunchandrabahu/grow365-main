-- "I did it" posts in Discussion (6.1f step 5, SPEC R13, §6): each shows "<name> put <day>'s
-- study into practice". Signed-in users can't read public.studies (study access is decided by the
-- server, R1/R2), so this says which study each "I did it" post is about: its day and title. Only
-- posts the caller can see in Discussion (a member of the group; not deleted, hidden, removed, or by
-- someone they blocked), only 'practice' posts, at most 100 ids per call. A study's day and title
-- aren't secret (Today's study shows them to every member); its page stays behind get_study.

create or replace function private.practice_post_studies(p_user uuid, p_posts uuid[])
returns table (post_id uuid, study_id uuid, study_date date, title text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  if p_posts is null or coalesce(pg_catalog.cardinality(p_posts), 0) > 100 then
    raise exception 'INVALID_INPUT';
  end if;
  return query
    select p.id, s.id, s.study_date, s.title
      from public.group_posts p
      join public.studies s on s.id = p.study_id
     where p.id = any (p_posts)
       and p.kind = 'practice'
       and p.parent_id is null
       and p.deleted_at is null
       and p.hidden_at is null
       and p.removed_at is null
       and private.group_role(p.group_id, p_user) is not null
       and not exists (select 1 from public.user_blocks b
                        where b.blocker_id = p_user and b.blocked_id = p.author_id);
end;
$$;
revoke execute on function private.practice_post_studies(uuid, uuid[])
  from public, anon, authenticated;
grant execute on function private.practice_post_studies(uuid, uuid[]) to authenticated;

create or replace function public.practice_post_studies(p_post_ids uuid[])
returns table (post_id uuid, study_id uuid, study_date date, title text)
language sql stable security invoker set search_path = ''
as $$ select * from private.practice_post_studies((select auth.uid()), p_post_ids); $$;
revoke execute on function public.practice_post_studies(uuid[]) from public, anon;
grant execute on function public.practice_post_studies(uuid[]) to authenticated;
