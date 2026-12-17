-- 6.1ab: Your reports and Blocked people in Profile; moderators give reasons (SPEC R6, §6).
-- The human's request (2026-12-16) and answers the same day:
-- - Every account lists what it reported and what was decided: the post removed, the picture
--   removed, action taken, or kept up with the moderator's reason. Keeping something up needs a
--   reason; removing or taking action takes an optional note. Moderators are never named.
-- - One decision settles every open report about the same post, person or group.
-- - Reporters get a push when a decision is made (notify-group-post, { report_ids }), unless they
--   turned off notification_prefs.report_updates.
-- - The author of a post a moderator removed still sees it, only themselves, with a fixed notice
--   (the app); nobody else does, and they never learn who reported it.
-- - Every account lists the people it blocked and can unblock them there.
-- - Blocking, enforced here: besides the blocked person's own posts and replies, the replies other
--   people wrote under the blocked person's posts are hidden from the blocker too.

-- 1. Reports: the decision -------------------------------------------------------------------------
alter table public.reports
  add column outcome text
    check (outcome in ('removed', 'picture_removed', 'action_taken', 'kept')),
  add column outcome_note text
    check (outcome_note is null
           or (char_length(outcome_note) between 1 and 500 and outcome_note ~ '\S')),
  add column reporter_seen_at timestamptz;

-- Decisions made before 6.1ab: dismissed → kept (no reason was asked for then); a post report on a
-- post that is now hidden → removed; anything else actioned → action taken. Already seen, so
-- nobody gets an "update" for an old decision.
update public.reports r
   set outcome = case
                   when r.status = 'dismissed' then 'kept'
                   when r.target_type = 'post'
                        and exists (select 1 from public.group_posts p
                                     where p.id = r.target_id and p.hidden_at is not null)
                     then 'removed'
                   else 'action_taken'
                 end,
       reporter_seen_at = r.resolved_at
 where r.status <> 'open';

alter table public.reports
  add constraint reports_decision_check check (
    (status = 'open') = (outcome is null)
    and (status <> 'dismissed' or outcome = 'kept')
    and (status <> 'actioned' or outcome <> 'kept')
    and (status <> 'open' or (outcome_note is null and reporter_seen_at is null))
  );
create index reports_reporter_idx on public.reports (reporter_id, created_at desc);

-- 2. The push switch for report decisions ------------------------------------------------------------
alter table public.notification_prefs
  add column report_updates boolean not null default true;
grant insert (report_updates), update (report_updates)
  on table public.notification_prefs to authenticated;

-- 3. Blocking: replies under a blocked person's posts --------------------------------------------------
-- Policy helper (like post_shown): whether the caller blocked the author of the post p_parent.
-- It answers only about auth.uid(), and only what hiding those replies already shows.
create function private.parent_author_blocked(p_parent uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_parent is not null
     and exists (select 1
                   from public.group_posts t
                   join public.user_blocks b on b.blocked_id = t.author_id
                  where t.id = p_parent and b.blocker_id = (select auth.uid()));
$$;
revoke execute on function private.parent_author_blocked(uuid) from public, anon;
grant execute on function private.parent_author_blocked(uuid) to authenticated;

-- Members read their group's visible posts. Two changes from 6.1aa: the author also reads their
-- own post after a moderator hid it (the app shows it greyed, with the notice), and nobody reads
-- replies under a post by someone they blocked.
drop policy "group_posts: members read visible posts" on public.group_posts;
create policy "group_posts: members read visible posts"
  on public.group_posts for select to authenticated
  using (
    deleted_at is null
    and (hidden_at is null or author_id = (select auth.uid()))
    and private.is_group_member(group_id)
    and not exists (select 1 from public.user_blocks b
                     where b.blocker_id = (select auth.uid()) and b.blocked_id = author_id)
    and not private.parent_author_blocked(parent_id)
    and private.post_shown(author_id, parent_id)
  );

-- 4. Deciding --------------------------------------------------------------------------------------------
-- Server only: settles every open report about one thing with the same decision. Returns how many.
create function private.settle_reports(
  p_user uuid,
  p_target_type text,
  p_target_id uuid,
  p_outcome text,
  p_note text,
  p_now timestamptz
)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.reports r
     set status = case p_outcome when 'kept' then 'dismissed' else 'actioned' end,
         outcome = p_outcome,
         outcome_note = p_note,
         resolved_by = p_user,
         resolved_at = p_now
   where r.target_type = p_target_type and r.target_id = p_target_id and r.status = 'open';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function private.settle_reports(uuid, text, uuid, text, text, timestamptz)
  from public, anon, authenticated;

-- Server only: hides a post and its replies, and settles the reports about them (the post's with
-- the moderator's note; its replies' without one, as they went with it).
create function private.hide_post_with_note(
  p_user uuid,
  p_post uuid,
  p_note text,
  p_now timestamptz
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.group_posts p
     set hidden_by = coalesce(p.hidden_by, p_user), hidden_at = coalesce(p.hidden_at, p_now)
   where p.id = p_post;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  update public.group_posts p
     set hidden_by = p_user, hidden_at = p_now
   where p.parent_id = p_post and p.hidden_at is null;
  -- One statement, so the reporters hear once (trigger reports_notify_reporters).
  update public.reports r
     set status = 'actioned',
         outcome = 'removed',
         outcome_note = case when r.target_id = p_post then p_note end,
         resolved_by = p_user,
         resolved_at = p_now
   where r.target_type = 'post'
     and r.status = 'open'
     and (r.target_id = p_post
          or r.target_id in (select c.id from public.group_posts c where c.parent_id = p_post));
end;
$$;
revoke execute on function private.hide_post_with_note(uuid, uuid, text, timestamptz)
  from public, anon, authenticated;

-- A moderator hides a post (from the queue or elsewhere): as before, now through the helper.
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
  perform private.hide_post_with_note(p_user, p_post, null, p_now);
end;
$$;

-- p_action: 'dismiss' (keep it up: p_note, the reason, is required), 'hide_post' (post reports),
-- 'remove_group_image' (group reports) or 'actioned' (dealt with another way). p_note is the
-- message the reporters see (optional except for dismiss). Every open report about the same
-- thing is settled with it.
drop function public.resolve_report(uuid, text);
drop function private.resolve_report(uuid, uuid, text, timestamptz);
create function private.resolve_report(
  p_user uuid,
  p_report uuid,
  p_action text,
  p_note text,
  p_now timestamptz
)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_type text;
  v_target uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_count integer;
begin
  perform private.assert_caller(p_user);
  if not private.user_is_moderator(p_user) then
    raise exception 'NOT_ALLOWED';
  end if;
  if coalesce(p_action not in ('dismiss', 'hide_post', 'actioned', 'remove_group_image'), true)
     or coalesce(char_length(v_note) > 500, false) then
    raise exception 'INVALID_INPUT';
  end if;
  if p_action = 'dismiss' and v_note is null then
    raise exception 'REASON_REQUIRED';
  end if;
  select r.target_type, r.target_id into v_type, v_target
    from public.reports r where r.id = p_report and r.status = 'open' for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if p_action = 'hide_post' then
    if v_type <> 'post' then
      raise exception 'INVALID_INPUT';
    end if;
    perform private.hide_post_with_note(p_user, v_target, v_note, p_now);
    select count(*)::integer into v_count from public.reports r
     where r.target_type = 'post' and r.target_id = v_target
       and r.resolved_at = p_now and r.resolved_by = p_user;
    return v_count;
  end if;
  if p_action = 'remove_group_image' then
    if v_type <> 'group' then
      raise exception 'INVALID_INPUT';
    end if;
    perform private.set_group_image(p_user, v_target, null);
  end if;
  return private.settle_reports(
    p_user, v_type, v_target,
    case p_action
      when 'dismiss' then 'kept'
      when 'remove_group_image' then 'picture_removed'
      else 'action_taken'
    end,
    v_note, p_now);
end;
$$;

-- 5. The moderation queue: one row per reported thing ----------------------------------------------------
-- id is the oldest open report's (deciding on it settles them all); reasons lists every open
-- report's reason, oldest first. group_name and author_name give a post its context.
drop function public.list_open_reports();
drop function private.list_open_reports(uuid);
create function private.list_open_reports(p_user uuid)
returns table (
  id uuid,
  reporter_id uuid,
  target_type text,
  target_id uuid,
  target_text text,
  reason text,
  created_at timestamptz,
  report_count integer,
  reasons text[],
  group_id uuid,
  group_name text,
  author_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  if not private.user_is_moderator(p_user) then
    raise exception 'NOT_ALLOWED';
  end if;
  return query
    with pending as (
      select r.*,
             row_number() over (partition by r.target_type, r.target_id
                                order by r.created_at, r.id) as n,
             count(*) over (partition by r.target_type, r.target_id) as total,
             array_agg(r.reason) over (partition by r.target_type, r.target_id
                                       order by r.created_at, r.id
                                       rows between unbounded preceding
                                                and unbounded following) as all_reasons
        from public.reports r
       where r.status = 'open'
    )
    select o.id, o.reporter_id, o.target_type, o.target_id,
           case o.target_type
             when 'post' then coalesce(
               (select x.body from public.group_post_removals x where x.post_id = o.target_id),
               (select p.body from public.group_posts p where p.id = o.target_id))
             when 'user' then (select pr.display_name from public.profiles pr where pr.id = o.target_id)
             else (select g.name from public.groups g where g.id = o.target_id)
           end,
           o.reason, o.created_at, o.total::integer, o.all_reasons,
           case o.target_type
             when 'post' then (select p.group_id from public.group_posts p where p.id = o.target_id)
             when 'group' then o.target_id
           end,
           case o.target_type
             when 'post' then (select g.name from public.group_posts p
                                 join public.groups g on g.id = p.group_id
                                where p.id = o.target_id)
             when 'group' then (select g.name from public.groups g where g.id = o.target_id)
           end,
           case o.target_type
             when 'post' then (select pr.display_name from public.group_posts p
                                 join public.profiles pr on pr.id = p.author_id
                                where p.id = o.target_id)
           end
      from pending o
     where o.n = 1
     order by o.created_at, o.id;
end;
$$;

-- 6. What the caller reported ------------------------------------------------------------------------------
-- Their own reports, open ones first (newest first), then decided ones (latest decision first).
-- target_state: 'shown'; 'hidden' (a moderator removed the post); 'deleted' (its author deleted
-- it); 'removed' (a group's owner or admin deleted it, R6); 'gone' (nothing left: an account or
-- group deleted). The post's words come only while shown or hidden. is_new: decided and not yet
-- seen in Your reports. Never who decided.
create function private.my_reports(p_user uuid)
returns table (
  id uuid,
  target_type text,
  target_id uuid,
  target_state text,
  target_text text,
  group_name text,
  reason text,
  status text,
  outcome text,
  outcome_note text,
  created_at timestamptz,
  resolved_at timestamptz,
  is_new boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  return query
    select r.id, r.target_type, r.target_id,
           case
             when r.target_type = 'post' then
               case
                 when p.id is null then 'gone'
                 when p.removed_at is not null then 'removed'
                 when p.deleted_at is not null then 'deleted'
                 when p.hidden_at is not null then 'hidden'
                 else 'shown'
               end
             when r.target_type = 'user' then
               case when pr.id is null then 'gone' else 'shown' end
             else case when g.id is null then 'gone' else 'shown' end
           end,
           case
             when r.target_type = 'post' then
               case when p.removed_at is null and p.deleted_at is null then p.body end
             when r.target_type = 'user' then pr.display_name
             else g.name
           end,
           case when r.target_type = 'post' then pg.name end,
           r.reason, r.status, r.outcome, r.outcome_note, r.created_at, r.resolved_at,
           (r.status <> 'open' and r.reporter_seen_at is null)
      from public.reports r
      left join public.group_posts p on r.target_type = 'post' and p.id = r.target_id
      left join public.groups pg on pg.id = p.group_id
      left join public.profiles pr on r.target_type = 'user' and pr.id = r.target_id
      left join public.groups g on r.target_type = 'group' and g.id = r.target_id
     where r.reporter_id = p_user
     order by (r.status = 'open') desc, coalesce(r.resolved_at, r.created_at) desc, r.id
     limit 200;
end;
$$;

-- Marks the caller's decided reports as seen (opening Your reports). Returns how many changed.
create function private.mark_reports_seen(p_user uuid, p_now timestamptz)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform private.assert_caller(p_user);
  update public.reports r
     set reporter_seen_at = p_now
   where r.reporter_id = p_user and r.status <> 'open' and r.reporter_seen_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- 7. Blocked people ------------------------------------------------------------------------------------
-- The people the caller blocked, newest first, with their name and photo (profiles are otherwise
-- readable only through group RPCs, R8) and whether their account is closed.
create function private.my_blocked_people(p_user uuid)
returns table (
  person_id uuid,
  display_name text,
  avatar_path text,
  closed boolean,
  blocked_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  return query
    select b.blocked_id, pr.display_name, pr.avatar_path,
           private.account_closed(b.blocked_id), b.created_at
      from public.user_blocks b
      join public.profiles pr on pr.id = b.blocked_id
     where b.blocker_id = p_user
     order by b.created_at desc, b.blocked_id;
end;
$$;

-- 8. Telling reporters --------------------------------------------------------------------------------
-- One call per statement that decides reports: notify-group-post reads them, skips the moderator
-- who decided and anyone who turned report updates off, and sends "A moderator reviewed your
-- report". Only report ids travel.
create function private.notify_reports_decided()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  select array_agg(n.id order by n.id) into v_ids
    from new_rows n
    join old_rows o on o.id = n.id
   where o.status = 'open' and n.status <> 'open';
  if v_ids is not null then
    perform private.call_notify_group_post(pg_catalog.jsonb_build_object('report_ids', v_ids));
  end if;
  return null;
end;
$$;
revoke execute on function private.notify_reports_decided() from public, anon, authenticated;

create trigger reports_notify_reporters
  after update on public.reports
  referencing old table as old_rows new table as new_rows
  for each statement execute function private.notify_reports_decided();

-- 9. Grants and public wrappers ------------------------------------------------------------------------
revoke execute on function private.resolve_report(uuid, uuid, text, text, timestamptz) from public, anon;
revoke execute on function private.list_open_reports(uuid) from public, anon;
revoke execute on function private.my_reports(uuid) from public, anon;
revoke execute on function private.mark_reports_seen(uuid, timestamptz) from public, anon;
revoke execute on function private.my_blocked_people(uuid) from public, anon;
grant execute on function private.resolve_report(uuid, uuid, text, text, timestamptz) to authenticated;
grant execute on function private.list_open_reports(uuid) to authenticated;
grant execute on function private.my_reports(uuid) to authenticated;
grant execute on function private.mark_reports_seen(uuid, timestamptz) to authenticated;
grant execute on function private.my_blocked_people(uuid) to authenticated;

-- With the moderator's note (6.1ab).
create function public.resolve_report(p_report_id uuid, p_action text, p_note text)
returns integer
language sql volatile security invoker set search_path = ''
as $$ select private.resolve_report((select auth.uid()), p_report_id, p_action, p_note, pg_catalog.now()); $$;

-- Builds before 6.1ab: no note, so they can no longer dismiss (REASON_REQUIRED).
create function public.resolve_report(p_report_id uuid, p_action text)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.resolve_report((select auth.uid()), p_report_id, p_action, null, pg_catalog.now()); $$;

create function public.list_open_reports()
returns table (
  id uuid,
  reporter_id uuid,
  target_type text,
  target_id uuid,
  target_text text,
  reason text,
  created_at timestamptz,
  report_count integer,
  reasons text[],
  group_id uuid,
  group_name text,
  author_name text
)
language sql stable security invoker set search_path = ''
as $$ select * from private.list_open_reports((select auth.uid())); $$;

create function public.my_reports()
returns table (
  id uuid,
  target_type text,
  target_id uuid,
  target_state text,
  target_text text,
  group_name text,
  reason text,
  status text,
  outcome text,
  outcome_note text,
  created_at timestamptz,
  resolved_at timestamptz,
  is_new boolean
)
language sql stable security invoker set search_path = ''
as $$ select * from private.my_reports((select auth.uid())); $$;

create function public.mark_reports_seen()
returns integer
language sql volatile security invoker set search_path = ''
as $$ select private.mark_reports_seen((select auth.uid()), pg_catalog.now()); $$;

create function public.my_blocked_people()
returns table (
  person_id uuid,
  display_name text,
  avatar_path text,
  closed boolean,
  blocked_at timestamptz
)
language sql stable security invoker set search_path = ''
as $$ select * from private.my_blocked_people((select auth.uid())); $$;

revoke execute on function public.resolve_report(uuid, text, text) from public, anon;
revoke execute on function public.resolve_report(uuid, text) from public, anon;
revoke execute on function public.list_open_reports() from public, anon;
revoke execute on function public.my_reports() from public, anon;
revoke execute on function public.mark_reports_seen() from public, anon;
revoke execute on function public.my_blocked_people() from public, anon;
grant execute on function public.resolve_report(uuid, text, text) to authenticated;
grant execute on function public.resolve_report(uuid, text) to authenticated;
grant execute on function public.list_open_reports() to authenticated;
grant execute on function public.my_reports() to authenticated;
grant execute on function public.mark_reports_seen() to authenticated;
grant execute on function public.my_blocked_people() to authenticated;
