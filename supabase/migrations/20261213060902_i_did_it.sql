-- 6.1f "I did it" (the human's request and decisions, 2026-12-13; SPEC R13).
--
-- From the study's Practice section, a person says how they put it into practice. The note is
-- shared to the groups they pick (all of theirs by default) as a 'practice' post in Discussion,
-- and every share adds one to their "I did it" count, also with no group (kept privately then).
--
-- 1. practice_reports: one row per share (the count). Server only, like prayer_marks: RLS on, no
--    policies, no client grants; written by record_practice, counted by practice_count, removed
--    by delete_practice. Goes with the account (R10, auth.users cascade).
-- 2. The 'practice' post kind, linked to its share (group_posts.practice_id). Only
--    record_practice writes it (create_group_post still takes message, question and prayer).
--    Edits keep a share's posts and note together; the author's Delete removes the whole share
--    from every group and the count. An admin or moderator removing it in one group leaves a
--    placeholder there, as for any post (R6), and leaves the count alone.
-- 3. A rate limit: at most 10 shares per person per hour (I_DID_IT_LIMIT), since shares are
--    unlimited per study. Deleted shares still count towards the hour (their posts stay, soft
--    deleted), so deleting and sharing again can't flood a group with pushes.
-- 4. The two push switches: notification_prefs.group_practice (Profile → Notifications) and
--    group_members.notify_practice (Group info), both on by default.
-- 5. One push call per share, not per post (so a person in several of the chosen groups hears
--    once): the post trigger skips 'practice' posts and record_practice calls notify-group-post
--    with the share's id.
--
-- The study gate (the Practice section on screen) is in the app only: the server can't see the
-- screen. The server checks that the person can open the study (R1/R2), the groups, the note
-- and the rate.

-- 1. Shares ----------------------------------------------------------------------------------------
create table public.practice_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  study_id uuid references public.studies (id) on delete set null,
  note text not null check (char_length(note) between 1 and 1000 and note ~ '\S'),
  created_at timestamptz not null default now()
);
create index practice_reports_user_created_idx on public.practice_reports (user_id, created_at desc);
create index practice_reports_study_id_idx on public.practice_reports (study_id)
  where study_id is not null;

comment on table public.practice_reports is
  '"I did it" shares (6.1f, R13). Server only: written by record_practice, counted by practice_count.';

alter table public.practice_reports enable row level security;
revoke all on table public.practice_reports from anon, authenticated;
grant all on table public.practice_reports to service_role;

create or replace function private.practice_reports_check_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.contains_blocked_term(new.note) then
    raise exception 'BLOCKED_CONTENT';
  end if;
  return new;
end;
$$;
revoke execute on function private.practice_reports_check_terms() from public, anon, authenticated;
create trigger practice_reports_blocked_terms
  before insert or update of note on public.practice_reports
  for each row execute function private.practice_reports_check_terms();

-- A note: 1–1,000 characters with something other than spaces.
create or replace function private.valid_practice_note(p_note text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(char_length(p_note) between 1 and 1000 and p_note ~ '\S', false);
$$;
revoke execute on function private.valid_practice_note(text) from public, anon, authenticated;

-- 2. The post kind ---------------------------------------------------------------------------------
alter table public.group_posts drop constraint group_posts_kind_check;
alter table public.group_posts
  add constraint group_posts_kind_check
  check (kind in ('message', 'question', 'prayer', 'practice'));

alter table public.group_posts
  add column practice_id uuid references public.practice_reports (id) on delete set null;
alter table public.group_posts
  add constraint group_posts_practice_kind_check check (practice_id is null or kind = 'practice');
create index group_posts_practice_id_idx on public.group_posts (practice_id)
  where practice_id is not null;
-- The rate limit reads a person's recent 'practice' posts, deleted ones included.
create index group_posts_author_practice_idx on public.group_posts (author_id, created_at)
  where kind = 'practice';

-- How many "I did it" shares the person has made.
create or replace function private.practice_count(p_user uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  return (select count(*)::integer from public.practice_reports r where r.user_id = p_user);
end;
$$;

-- Shares in the hour before p_now, deleted ones included: kept shares, plus the posts of deleted
-- ones (a share's posts all carry its time, so they count once).
create or replace function private.practice_shares_last_hour(p_user uuid, p_now timestamptz)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from (
    select r.created_at from public.practice_reports r
     where r.user_id = p_user and r.created_at > p_now - interval '1 hour'
    union
    select p.created_at from public.group_posts p
     where p.author_id = p_user and p.kind = 'practice'
       and p.created_at > p_now - interval '1 hour'
  ) shares;
$$;
revoke execute on function private.practice_shares_last_hour(uuid, timestamptz)
  from public, anon, authenticated;

-- Records an "I did it" for a study the person can open, with their note, shared as a 'practice'
-- post to each of p_groups (any number of their groups, none included; at most 50). Returns the
-- share's id and the person's new count. Errors: INVALID_INPUT (no study, a bad note, no group
-- list or too many), STUDY_NOT_ACCESSIBLE, NOT_MEMBER (any group they aren't in),
-- I_DID_IT_LIMIT (10 in the last hour), BLOCKED_CONTENT (the note).
create or replace function private.record_practice(
  p_user uuid,
  p_study uuid,
  p_note text,
  p_groups uuid[],
  p_now timestamptz
)
returns table (practice_id uuid, practice_count integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_group uuid;
  v_groups uuid[];
begin
  perform private.assert_caller(p_user);
  if p_study is null or not private.valid_practice_note(p_note) or p_groups is null
     or pg_catalog.array_position(p_groups, null) is not null then
    raise exception 'INVALID_INPUT';
  end if;
  select coalesce(pg_catalog.array_agg(distinct u.id), '{}') into v_groups
    from pg_catalog.unnest(p_groups) as u(id);
  if pg_catalog.cardinality(v_groups) > 50 then
    raise exception 'INVALID_INPUT';
  end if;
  if not private.can_access_study(p_user, p_study, p_now) then
    raise exception 'STUDY_NOT_ACCESSIBLE';
  end if;
  foreach v_group in array v_groups loop
    if private.group_role(v_group, p_user) is null then
      raise exception 'NOT_MEMBER';
    end if;
  end loop;
  -- One share at a time per person, so two at once can't both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('practice:' || p_user::text, 0));
  if private.practice_shares_last_hour(p_user, p_now) >= 10 then
    raise exception 'I_DID_IT_LIMIT';
  end if;

  insert into public.practice_reports (user_id, study_id, note, created_at)
  values (p_user, p_study, p_note, p_now)
  returning id into v_id;
  foreach v_group in array v_groups loop
    insert into public.group_posts (group_id, author_id, kind, study_id, body, practice_id, created_at)
    values (v_group, p_user, 'practice', p_study, p_note, v_id, p_now);
  end loop;
  if pg_catalog.cardinality(v_groups) > 0 then
    perform private.call_notify_group_post(pg_catalog.jsonb_build_object('practice_id', v_id));
  end if;
  return query select v_id, private.practice_count(p_user);
end;
$$;

-- Removes one of the person's shares: from the count, and its posts (with their replies) from
-- every group. Returns the new count. Someone else's share, or a missing one, is NOT_FOUND.
create or replace function private.delete_practice(p_user uuid, p_practice uuid, p_now timestamptz)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  perform 1 from public.practice_reports r
   where r.id = p_practice and r.user_id = p_user
     for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  update public.group_posts p set deleted_at = p_now
   where p.parent_id in (select s.id from public.group_posts s where s.practice_id = p_practice)
     and p.deleted_at is null;
  update public.group_posts p set deleted_at = coalesce(p.deleted_at, p_now)
   where p.practice_id = p_practice;
  delete from public.practice_reports r where r.id = p_practice;
  return private.practice_count(p_user);
end;
$$;

-- As in 20261201225046_group_admins.sql, plus: the author deleting a 'practice' post deletes the
-- whole share (every group and the count).
create or replace function private.delete_group_post(p_user uuid, p_post uuid, p_now timestamptz)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_post public.group_posts%rowtype;
begin
  perform private.assert_caller(p_user);
  select * into v_post from public.group_posts p where p.id = p_post for update;
  if not found
     or not (v_post.author_id = p_user
             or private.is_group_manager(v_post.group_id, p_user)
             or private.user_is_moderator(p_user)) then
    raise exception 'NOT_ALLOWED';
  end if;
  if v_post.author_id = p_user then
    if v_post.practice_id is not null then
      perform private.delete_practice(p_user, v_post.practice_id, p_now);
      return;
    end if;
    update public.group_posts p set deleted_at = coalesce(p.deleted_at, p_now) where p.id = p_post;
    -- Its replies go with it (only top-level posts have replies).
    update public.group_posts p set deleted_at = p_now
     where p.parent_id = p_post and p.deleted_at is null;
    return;
  end if;
  if v_post.deleted_at is not null or v_post.removed_at is not null then
    return;
  end if;
  insert into public.group_post_removals (post_id, body, study_id, removed_by, removed_at)
  values (p_post, v_post.body, v_post.study_id, p_user, p_now);
  update public.group_posts p
     set body = '', study_id = null, removed_at = p_now, removed_by = p_user
   where p.id = p_post;
end;
$$;

-- As in 20261201225046_group_admins.sql, plus: a 'practice' post's note is 1–1,000 characters,
-- and editing it edits the share's note and its posts in every group (those not deleted, hidden
-- or removed), so they all say the same.
create or replace function private.edit_group_post(
  p_user uuid,
  p_post uuid,
  p_body text,
  p_now timestamptz
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_created timestamptz;
  v_practice uuid;
begin
  perform private.assert_caller(p_user);
  select p.created_at, p.practice_id into v_created, v_practice
    from public.group_posts p
   where p.id = p_post and p.author_id = p_user
     and p.deleted_at is null and p.hidden_at is null and p.removed_at is null
     for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if p_now > v_created + interval '15 minutes' then
    raise exception 'EDIT_WINDOW_CLOSED';
  end if;
  if not private.valid_post_body(p_body)
     or (v_practice is not null and not private.valid_practice_note(p_body)) then
    raise exception 'INVALID_INPUT';
  end if;
  if v_practice is null then
    update public.group_posts p set body = p_body, edited_at = p_now where p.id = p_post;
    return;
  end if;
  update public.practice_reports r set note = p_body where r.id = v_practice;
  update public.group_posts p set body = p_body, edited_at = p_now
   where p.practice_id = v_practice
     and p.deleted_at is null and p.hidden_at is null and p.removed_at is null;
end;
$$;

revoke execute on function private.practice_count(uuid) from public, anon, authenticated;
revoke execute on function private.record_practice(uuid, uuid, text, uuid[], timestamptz)
  from public, anon, authenticated;
revoke execute on function private.delete_practice(uuid, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function private.practice_count(uuid) to authenticated;
grant execute on function private.record_practice(uuid, uuid, text, uuid[], timestamptz)
  to authenticated;
grant execute on function private.delete_practice(uuid, uuid, timestamptz) to authenticated;

create or replace function public.practice_count()
returns integer
language sql stable security invoker set search_path = ''
as $$ select private.practice_count((select auth.uid())); $$;

create or replace function public.record_practice(p_study_id uuid, p_note text, p_group_ids uuid[])
returns table (practice_id uuid, practice_count integer)
language sql volatile security invoker set search_path = ''
as $$
  select * from private.record_practice(
    (select auth.uid()), p_study_id, p_note, p_group_ids, pg_catalog.now());
$$;

create or replace function public.delete_practice(p_practice_id uuid)
returns integer
language sql volatile security invoker set search_path = ''
as $$ select private.delete_practice((select auth.uid()), p_practice_id, pg_catalog.now()); $$;

revoke execute on function public.practice_count() from public, anon;
revoke execute on function public.record_practice(uuid, text, uuid[]) from public, anon;
revoke execute on function public.delete_practice(uuid) from public, anon;
grant execute on function public.practice_count() to authenticated;
grant execute on function public.record_practice(uuid, text, uuid[]) to authenticated;
grant execute on function public.delete_practice(uuid) to authenticated;

-- 4. The push switches -----------------------------------------------------------------------------
alter table public.notification_prefs
  add column group_practice boolean not null default true;
grant insert (group_practice), update (group_practice)
  on table public.notification_prefs to authenticated;

alter table public.group_members
  add column notify_practice boolean not null default true;
grant update (notify_practice) on table public.group_members to authenticated;

-- 5. One push call per share -------------------------------------------------------------------------
-- As in 20261130235752_group_push.sql, plus: 'practice' posts are announced by record_practice,
-- once for the whole share.
create or replace function private.notify_new_group_post()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.deleted_at is null and new.hidden_at is null and new.kind <> 'practice' then
    perform private.call_notify_group_post(pg_catalog.jsonb_build_object('post_id', new.id));
  end if;
  return null;
end;
$$;
revoke execute on function private.notify_new_group_post() from public, anon, authenticated;
