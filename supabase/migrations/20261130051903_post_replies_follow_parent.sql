-- Phase 4 gate fix (2026-11-30): replies go with their parent (SPEC §4 group_posts, R6).
--
-- delete_group_post and hide_post marked only the one row, so replies to a deleted or hidden post
-- stayed readable through PostgREST and Realtime; only the app left them out. The access decision
-- belongs in Postgres (CLAUDE.md), so deleting or hiding a top-level post now marks its replies the
-- same way (same time; a hide also records the moderator), and hiding settles open reports about
-- those replies too. Existing replies of already deleted or hidden posts are caught up below.
-- Replies stay deleted or hidden with their parent: nothing un-deletes or un-hides posts.

create or replace function private.delete_group_post(p_user uuid, p_post uuid, p_now timestamptz)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_group uuid;
  v_author uuid;
begin
  perform private.assert_caller(p_user);
  select p.group_id, p.author_id into v_group, v_author
    from public.group_posts p where p.id = p_post for update;
  -- coalesce: a non-member's role is null, and "not null" would let the delete through.
  if not found
     or not coalesce(v_author = p_user
                     or private.group_role(v_group, p_user) = 'owner'
                     or private.user_is_moderator(p_user), false) then
    raise exception 'NOT_ALLOWED';
  end if;
  update public.group_posts p set deleted_at = coalesce(p.deleted_at, p_now) where p.id = p_post;
  -- Its replies go with it (only top-level posts have replies).
  update public.group_posts p set deleted_at = p_now
   where p.parent_id = p_post and p.deleted_at is null;
end;
$$;

create or replace function private.hide_post(p_user uuid, p_post uuid, p_now timestamptz)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  if not private.user_is_moderator(p_user) then
    raise exception 'NOT_ALLOWED';
  end if;
  update public.group_posts p
     set hidden_by = coalesce(p.hidden_by, p_user), hidden_at = coalesce(p.hidden_at, p_now)
   where p.id = p_post;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  -- Its replies are hidden with it.
  update public.group_posts p
     set hidden_by = p_user, hidden_at = p_now
   where p.parent_id = p_post and p.hidden_at is null;
  -- Hiding settles every open report about the post and about its replies.
  update public.reports r
     set status = 'actioned', resolved_by = p_user, resolved_at = p_now
   where r.target_type = 'post'
     and r.status = 'open'
     and (r.target_id = p_post
          or r.target_id in (select c.id from public.group_posts c where c.parent_id = p_post));
end;
$$;

-- Catch up replies whose parent was deleted or hidden before this migration.
update public.group_posts c
   set deleted_at = p.deleted_at
  from public.group_posts p
 where c.parent_id = p.id and p.deleted_at is not null and c.deleted_at is null;
update public.group_posts c
   set hidden_at = p.hidden_at, hidden_by = p.hidden_by
  from public.group_posts p
 where c.parent_id = p.id and p.hidden_at is not null and c.hidden_at is null;
