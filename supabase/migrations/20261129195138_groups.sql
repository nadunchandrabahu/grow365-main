-- Task 4.1: groups, discussion and moderation (SPEC R5, R6, §4, §5, §6, §10.4).
--
-- Decisions (human, 2026-11-30, plan approved):
-- - Reads: every signed-in user reads `groups` (Discover). Members read `group_members` and
--   `group_posts` under RLS; Realtime uses the same policy. Writes go only through allowlisted
--   RPC bodies, so the limits, the 15-minute edit window, the study check and the join rate
--   limit all run on the server clock (as the journal does, task 3.1).
-- - join_group returns WRONG_PASSWORD and RATE_LIMITED as results instead of raising them:
--   an exception would roll back the failed attempt it has to record.
-- - Two policy helpers, private.is_group_member(group) and private.is_moderator(), answer only
--   about the caller (auth.uid()). RLS on group_members can't query itself without recursing.
-- - Account deletion hands owned groups over in a trigger on auth.users (next migration,
--   group_interactions), so it also works when a user is deleted from the dashboard.
-- - Passwords: bcrypt hashes in group_secrets, which no client role (and not the service role)
--   can read or write. Only the SECURITY DEFINER bodies below touch it.

create extension if not exists pg_cron with schema pg_catalog;

-- 1. Tables ---------------------------------------------------------------------------------
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null
    check (char_length(name) between 3 and 50 and name = btrim(name) and name !~ '[[:cntrl:]]'),
  description text not null default '' check (char_length(description) <= 500),
  -- Handed to the longest-standing member before the owner's account goes (group_interactions);
  -- the cascade only ever meets groups that trigger already emptied.
  owner_id uuid not null references auth.users (id) on delete cascade,
  has_password boolean not null default false,
  member_count integer not null default 0 check (member_count between 0 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index groups_owner_id_idx on public.groups (owner_id);
alter table public.groups enable row level security;
revoke all on table public.groups from anon, authenticated;
grant select on table public.groups to authenticated;
grant all on table public.groups to service_role;
-- Discover: every group's name, description, member count and lock are public to signed-in
-- users (R5). Nothing user-specific lives in this table.
create policy "groups: signed-in users read every group"
  on public.groups for select to authenticated
  using (true);
create trigger groups_set_updated_at
  before update on public.groups
  for each row execute function private.set_updated_at();

create table public.group_secrets (
  group_id uuid primary key references public.groups (id) on delete cascade,
  password_hash text not null
);
alter table public.group_secrets enable row level security;
-- No policies and no grants: only the RPC bodies (table owner) read or write hashes.
revoke all on table public.group_secrets from anon, authenticated, service_role;

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  muted boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create unique index group_members_one_owner_idx on public.group_members (group_id) where role = 'owner';
create index group_members_user_id_idx on public.group_members (user_id);
alter table public.group_members enable row level security;
revoke all on table public.group_members from anon, authenticated;
grant select, update (muted) on table public.group_members to authenticated;
grant all on table public.group_members to service_role;

create table public.group_posts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('message', 'question')),
  study_id uuid references public.studies (id) on delete set null,
  -- Replies go one level deep (checked in create_group_post). Replies go with their parent.
  parent_id uuid references public.group_posts (id) on delete cascade,
  body text not null check (char_length(body) <= 2000 and body ~ '\S'),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  -- Hidden by a moderator. hidden_at decides; hidden_by is who (cleared if their account goes).
  hidden_by uuid references auth.users (id) on delete set null,
  hidden_at timestamptz
);
create index group_posts_group_created_idx on public.group_posts (group_id, created_at desc);
create index group_posts_author_id_idx on public.group_posts (author_id);
create index group_posts_study_id_idx on public.group_posts (study_id) where study_id is not null;
create index group_posts_parent_id_idx on public.group_posts (parent_id) where parent_id is not null;
create index group_posts_hidden_by_idx on public.group_posts (hidden_by) where hidden_by is not null;
alter table public.group_posts enable row level security;
revoke all on table public.group_posts from anon, authenticated;
grant select on table public.group_posts to authenticated;
grant all on table public.group_posts to service_role;

create table public.group_join_attempts (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  succeeded boolean not null,
  created_at timestamptz not null default now()
);
create index group_join_attempts_user_group_idx
  on public.group_join_attempts (user_id, group_id, created_at desc);
create index group_join_attempts_group_id_idx on public.group_join_attempts (group_id);
create index group_join_attempts_created_at_idx on public.group_join_attempts (created_at);
alter table public.group_join_attempts enable row level security;
revoke all on table public.group_join_attempts from anon, authenticated;
grant all on table public.group_join_attempts to service_role;

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  target_type text not null check (target_type in ('post', 'user', 'group')),
  target_id uuid not null,
  reason text not null check (char_length(reason) between 1 and 500 and reason ~ '\S'),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_by uuid references auth.users (id) on delete set null,
  resolved_at timestamptz,
  check ((status = 'open') = (resolved_at is null))
);
-- Reporting the same thing again while it's open returns the open report.
create unique index reports_one_open_idx
  on public.reports (reporter_id, target_type, target_id) where status = 'open';
create index reports_open_created_idx on public.reports (created_at) where status = 'open';
create index reports_target_idx on public.reports (target_type, target_id);
create index reports_resolved_by_idx on public.reports (resolved_by) where resolved_by is not null;
alter table public.reports enable row level security;
revoke all on table public.reports from anon, authenticated;
grant select on table public.reports to authenticated;
grant all on table public.reports to service_role;

create table public.user_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index user_blocks_blocked_id_idx on public.user_blocks (blocked_id);
alter table public.user_blocks enable row level security;
revoke all on table public.user_blocks from anon, authenticated;
grant select, insert (blocker_id, blocked_id), delete on table public.user_blocks to authenticated;
grant all on table public.user_blocks to service_role;
create policy "user_blocks: users read their own"
  on public.user_blocks for select to authenticated
  using (blocker_id = (select auth.uid()));
create policy "user_blocks: users add their own"
  on public.user_blocks for insert to authenticated
  with check (blocker_id = (select auth.uid()));
create policy "user_blocks: users remove their own"
  on public.user_blocks for delete to authenticated
  using (blocker_id = (select auth.uid()));

-- Managed by moderators in the dashboard. Lower-case, trimmed; matched as whole words.
create table public.blocked_terms (
  term text primary key check (term = lower(btrim(term)) and char_length(term) between 1 and 100)
);
alter table public.blocked_terms enable row level security;
revoke all on table public.blocked_terms from anon, authenticated;
grant all on table public.blocked_terms to service_role;

-- 2. Policy helpers (signed-in users execute them; they answer only about the caller) -------
create or replace function private.is_group_member(p_group uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.group_members m
                  where m.group_id = p_group and m.user_id = (select auth.uid()));
$$;

create or replace function private.is_moderator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_moderator from public.profiles p where p.id = (select auth.uid())), false);
$$;

revoke execute on function private.is_group_member(uuid) from public, anon;
revoke execute on function private.is_moderator() from public, anon;
grant execute on function private.is_group_member(uuid) to authenticated;
grant execute on function private.is_moderator() to authenticated;

create policy "group_members: members read their group's members"
  on public.group_members for select to authenticated
  using (private.is_group_member(group_id));
create policy "group_members: members change their own muted flag"
  on public.group_members for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Members read their group's posts, except deleted or hidden ones and those by people they
-- blocked (R6). user_blocks' own RLS limits the subquery to the caller's blocks.
create policy "group_posts: members read visible posts"
  on public.group_posts for select to authenticated
  using (
    deleted_at is null
    and hidden_at is null
    and private.is_group_member(group_id)
    and not exists (select 1 from public.user_blocks b
                     where b.blocker_id = (select auth.uid()) and b.blocked_id = author_id)
  );

create policy "reports: reporters read their own, moderators read all"
  on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()) or private.is_moderator());

-- 3. Server-only helpers --------------------------------------------------------------------
create or replace function private.group_role(p_group uuid, p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role from public.group_members m where m.group_id = p_group and m.user_id = p_user;
$$;

create or replace function private.user_is_moderator(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_moderator from public.profiles p where p.id = p_user), false);
$$;

-- Name 3–50 characters without control characters; description up to 500 (both trimmed).
create or replace function private.valid_group_fields(p_name text, p_description text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(char_length(p_name) between 3 and 50 and p_name !~ '[[:cntrl:]]'
                  and char_length(p_description) <= 500, false);
$$;

-- At least 6 characters; bcrypt ignores anything after 72 bytes, so longer is refused.
create or replace function private.valid_group_password(p_password text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(char_length(p_password) between 6 and 72 and octet_length(p_password) <= 72, false);
$$;

create or replace function private.valid_post_body(p_body text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(char_length(p_body) <= 2000 and p_body ~ '\S', false);
$$;

-- R6: a term from blocked_terms as a whole word, ignoring case. Regex characters in a term are
-- escaped, so "c.s" matches only "c.s".
create or replace function private.contains_blocked_term(p_text text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocked_terms t
     where p_text ~* ('\m' || regexp_replace(t.term, '([^[:alnum:][:space:]_])', '\\\1', 'g') || '\M'));
$$;

-- R5: five failed attempts on one group within 15 minutes block that user for 15 minutes from
-- the fifth. Only failures since the user's last successful join count.
create or replace function private.join_rate_limited(p_user uuid, p_group uuid, p_now timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) = 5
         and max(r.created_at) - min(r.created_at) <= interval '15 minutes'
         and p_now < max(r.created_at) + interval '15 minutes'
    from (select a.created_at
            from public.group_join_attempts a
           where a.user_id = p_user and a.group_id = p_group and not a.succeeded
             and a.created_at <= p_now
             and a.created_at > coalesce(
                   (select max(s.created_at) from public.group_join_attempts s
                     where s.user_id = p_user and s.group_id = p_group and s.succeeded),
                   '-infinity'::timestamptz)
           order by a.created_at desc
           limit 5) r;
$$;

-- pg_cron (below) removes attempts older than 7 days.
create or replace function private.purge_group_join_attempts(p_now timestamptz)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from public.group_join_attempts a where a.created_at < p_now - interval '7 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke execute on function private.group_role(uuid, uuid) from public, anon, authenticated;
revoke execute on function private.user_is_moderator(uuid) from public, anon, authenticated;
revoke execute on function private.valid_group_fields(text, text) from public, anon, authenticated;
revoke execute on function private.valid_group_password(text) from public, anon, authenticated;
revoke execute on function private.valid_post_body(text) from public, anon, authenticated;
revoke execute on function private.contains_blocked_term(text) from public, anon, authenticated;
revoke execute on function private.join_rate_limited(uuid, uuid, timestamptz) from public, anon, authenticated;
revoke execute on function private.purge_group_join_attempts(timestamptz) from public, anon, authenticated;

-- 4. Triggers -------------------------------------------------------------------------------
create or replace function private.group_members_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.groups g set member_count = g.member_count + 1 where g.id = new.group_id;
  else
    update public.groups g set member_count = g.member_count - 1 where g.id = old.group_id;
  end if;
  return null;
end;
$$;
revoke execute on function private.group_members_count() from public, anon, authenticated;
create trigger group_members_count
  after insert or delete on public.group_members
  for each row execute function private.group_members_count();

create or replace function private.group_posts_check_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.contains_blocked_term(new.body) then
    raise exception 'BLOCKED_CONTENT';
  end if;
  return new;
end;
$$;
revoke execute on function private.group_posts_check_terms() from public, anon, authenticated;
create trigger group_posts_blocked_terms
  before insert or update of body on public.group_posts
  for each row execute function private.group_posts_check_terms();

-- 5. RPC bodies (private, allowlisted) ------------------------------------------------------
create or replace function private.create_group(
  p_user uuid,
  p_name text,
  p_description text,
  p_password text,
  p_now timestamptz
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(p_name);
  v_description text := coalesce(btrim(p_description), '');
  v_id uuid;
begin
  perform private.assert_caller(p_user);
  if not private.valid_group_fields(v_name, v_description)
     or (p_password is not null and not private.valid_group_password(p_password)) then
    raise exception 'INVALID_INPUT';
  end if;
  -- One create at a time per user, so two quick ones can't both pass the limit.
  perform 1 from public.profiles p where p.id = p_user for update;
  if (select count(*) from public.groups g where g.owner_id = p_user) >= 10 then
    raise exception 'GROUP_LIMIT';
  end if;
  insert into public.groups (name, description, owner_id, has_password, created_at, updated_at)
  values (v_name, v_description, p_user, p_password is not null, p_now, p_now)
  returning id into v_id;
  if p_password is not null then
    insert into public.group_secrets (group_id, password_hash)
    values (v_id, extensions.crypt(p_password, extensions.gen_salt('bf', 10)));
  end if;
  insert into public.group_members (group_id, user_id, role, joined_at)
  values (v_id, p_user, 'owner', p_now);
  return v_id;
end;
$$;

-- Missing groups are NOT_OWNER too, so the codes don't tell ids apart.
create or replace function private.update_group(
  p_user uuid,
  p_group uuid,
  p_name text,
  p_description text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(p_name);
  v_description text := coalesce(btrim(p_description), '');
begin
  perform private.assert_caller(p_user);
  perform 1 from public.groups g where g.id = p_group and g.owner_id = p_user for update;
  if not found then
    raise exception 'NOT_OWNER';
  end if;
  if not private.valid_group_fields(v_name, v_description) then
    raise exception 'INVALID_INPUT';
  end if;
  update public.groups g set name = v_name, description = v_description where g.id = p_group;
end;
$$;

-- Sets, changes or (null) removes the password. Existing members stay (R5).
create or replace function private.set_group_password(p_user uuid, p_group uuid, p_password text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  perform 1 from public.groups g where g.id = p_group and g.owner_id = p_user for update;
  if not found then
    raise exception 'NOT_OWNER';
  end if;
  if p_password is null then
    delete from public.group_secrets s where s.group_id = p_group;
    update public.groups g set has_password = false where g.id = p_group;
    return;
  end if;
  if not private.valid_group_password(p_password) then
    raise exception 'INVALID_INPUT';
  end if;
  insert into public.group_secrets (group_id, password_hash)
  values (p_group, extensions.crypt(p_password, extensions.gen_salt('bf', 10)))
  on conflict (group_id) do update set password_hash = excluded.password_hash;
  update public.groups g set has_password = true where g.id = p_group;
end;
$$;

create or replace function private.delete_group(p_user uuid, p_group uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  delete from public.groups g where g.id = p_group and g.owner_id = p_user;
  if not found then
    raise exception 'NOT_OWNER';
  end if;
end;
$$;

-- Returns JOINED, WRONG_PASSWORD or RATE_LIMITED (results, so the failed attempt is kept).
create or replace function private.join_group(
  p_user uuid,
  p_group uuid,
  p_password text,
  p_now timestamptz
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_has_password boolean;
  v_member_count integer;
  v_hash text;
begin
  perform private.assert_caller(p_user);
  -- The row lock keeps the 200-member limit exact when people join at the same moment.
  select g.has_password, g.member_count into v_has_password, v_member_count
    from public.groups g where g.id = p_group for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if private.group_role(p_group, p_user) is not null then
    raise exception 'ALREADY_MEMBER';
  end if;
  if v_has_password then
    if private.join_rate_limited(p_user, p_group, p_now) then
      return 'RATE_LIMITED';
    end if;
    select s.password_hash into v_hash from public.group_secrets s where s.group_id = p_group;
    if p_password is null or v_hash is null or extensions.crypt(p_password, v_hash) <> v_hash then
      insert into public.group_join_attempts (group_id, user_id, succeeded, created_at)
      values (p_group, p_user, false, p_now);
      return 'WRONG_PASSWORD';
    end if;
  end if;
  if v_member_count >= 200 then
    raise exception 'GROUP_FULL';
  end if;
  insert into public.group_members (group_id, user_id, role, joined_at)
  values (p_group, p_user, 'member', p_now);
  if v_has_password then
    insert into public.group_join_attempts (group_id, user_id, succeeded, created_at)
    values (p_group, p_user, true, p_now);
  end if;
  return 'JOINED';
end;
$$;

-- The owner must hand over first unless they are the last member; then the group goes (R5).
create or replace function private.leave_group(p_user uuid, p_group uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_role text;
begin
  perform private.assert_caller(p_user);
  perform 1 from public.groups g where g.id = p_group for update;
  v_role := private.group_role(p_group, p_user);
  if v_role is null then
    raise exception 'NOT_MEMBER';
  end if;
  if v_role = 'owner' then
    if exists (select 1 from public.group_members m
                where m.group_id = p_group and m.user_id <> p_user) then
      raise exception 'OWNER_MUST_TRANSFER';
    end if;
    delete from public.groups g where g.id = p_group;
  else
    delete from public.group_members m where m.group_id = p_group and m.user_id = p_user;
  end if;
end;
$$;

create or replace function private.transfer_group_ownership(
  p_user uuid,
  p_group uuid,
  p_new_owner uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  perform 1 from public.groups g where g.id = p_group and g.owner_id = p_user for update;
  if not found then
    raise exception 'NOT_OWNER';
  end if;
  if p_new_owner is null or p_new_owner = p_user then
    raise exception 'INVALID_INPUT';
  end if;
  if private.group_role(p_group, p_new_owner) is null then
    raise exception 'NOT_MEMBER';
  end if;
  -- One owner per group (unique index): step down first.
  update public.group_members m set role = 'member' where m.group_id = p_group and m.user_id = p_user;
  update public.group_members m set role = 'owner' where m.group_id = p_group and m.user_id = p_new_owner;
  update public.groups g set owner_id = p_new_owner where g.id = p_group;
end;
$$;

create or replace function private.remove_group_member(p_user uuid, p_group uuid, p_member uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  perform 1 from public.groups g where g.id = p_group and g.owner_id = p_user for update;
  if not found then
    raise exception 'NOT_OWNER';
  end if;
  if p_member is null or p_member = p_user then
    raise exception 'INVALID_INPUT';
  end if;
  delete from public.group_members m where m.group_id = p_group and m.user_id = p_member;
  if not found then
    raise exception 'NOT_MEMBER';
  end if;
end;
$$;

-- Members' names and avatars: other users see them only through group RPCs (R8).
-- avatar_path is a path in the avatars bucket; the app builds the URL.
create or replace function private.group_members(p_user uuid, p_group uuid)
returns table (
  user_id uuid,
  display_name text,
  avatar_path text,
  role text,
  joined_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  if private.group_role(p_group, p_user) is null then
    raise exception 'NOT_MEMBER';
  end if;
  return query
    select m.user_id, p.display_name, p.avatar_path, m.role, m.joined_at
      from public.group_members m
      join public.profiles p on p.id = m.user_id
     where m.group_id = p_group
     order by (m.role = 'owner') desc, m.joined_at, m.user_id;
end;
$$;

-- "Today in this group" (R5): the caller's today's study, and the members who completed the
-- study for their own local today. SPEC §12 Q3 may cut this back to the count.
create or replace function private.group_today(p_user uuid, p_group uuid, p_now timestamptz)
returns table (
  study_id uuid,
  title text,
  member_count integer,
  completed_count integer,
  completed_user_ids uuid[]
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
  if private.group_role(p_group, p_user) is null then
    raise exception 'NOT_MEMBER';
  end if;
  v_today := private.local_date(p_user, p_now);
  return query
    with done as (
      select m.user_id, m.joined_at
        from public.group_members m
       where m.group_id = p_group
         and exists (
           select 1
             from public.study_views v
             join public.studies s on s.id = v.study_id
            where v.user_id = m.user_id
              and v.completed
              and s.is_published
              and s.study_date = private.local_date(m.user_id, p_now))
    )
    select (select s.id from public.studies s where s.study_date = v_today and s.is_published),
           (select s.title from public.studies s where s.study_date = v_today and s.is_published),
           (select g.member_count from public.groups g where g.id = p_group),
           (select count(*)::integer from done),
           coalesce((select array_agg(d.user_id order by d.joined_at, d.user_id) from done d),
                    '{}'::uuid[]);
end;
$$;

-- A message or question (R6), optionally linked to a study the poster can access now, or a
-- reply to a top-level post in the same group. Blocked terms are refused by the trigger.
create or replace function private.create_group_post(
  p_user uuid,
  p_group uuid,
  p_kind text,
  p_body text,
  p_study uuid,
  p_parent uuid,
  p_now timestamptz
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_parent_parent uuid;
  v_id uuid;
begin
  perform private.assert_caller(p_user);
  if private.group_role(p_group, p_user) is null then
    raise exception 'NOT_MEMBER';
  end if;
  if coalesce(p_kind not in ('message', 'question'), true) or not private.valid_post_body(p_body) then
    raise exception 'INVALID_INPUT';
  end if;
  if p_parent is not null then
    select pp.parent_id into v_parent_parent
      from public.group_posts pp
     where pp.id = p_parent and pp.group_id = p_group
       and pp.deleted_at is null and pp.hidden_at is null;
    if not found then
      raise exception 'NOT_FOUND';
    end if;
    if v_parent_parent is not null then
      raise exception 'INVALID_INPUT';
    end if;
  end if;
  if p_study is not null and not private.can_access_study(p_user, p_study, p_now) then
    raise exception 'STUDY_NOT_ACCESSIBLE';
  end if;
  insert into public.group_posts (group_id, author_id, kind, study_id, parent_id, body, created_at)
  values (p_group, p_user, p_kind, p_study, p_parent, p_body, p_now)
  returning id into v_id;
  return v_id;
end;
$$;

-- Authors edit the text for 15 minutes (R6). Anyone else's post, or a deleted or hidden one,
-- is NOT_FOUND.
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
begin
  perform private.assert_caller(p_user);
  select p.created_at into v_created
    from public.group_posts p
   where p.id = p_post and p.author_id = p_user and p.deleted_at is null and p.hidden_at is null
     for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if p_now > v_created + interval '15 minutes' then
    raise exception 'EDIT_WINDOW_CLOSED';
  end if;
  if not private.valid_post_body(p_body) then
    raise exception 'INVALID_INPUT';
  end if;
  update public.group_posts p set body = p_body, edited_at = p_now where p.id = p_post;
end;
$$;

-- Soft delete by the author, the group's owner or a moderator. Anything else, including a
-- missing post, is NOT_ALLOWED.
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
end;
$$;

-- Report a post (in a group the reporter belongs to), a person or a group, with a reason (R6).
-- Reporting it again while the report is open returns the open one.
create or replace function private.report_content(
  p_user uuid,
  p_target_type text,
  p_target_id uuid,
  p_reason text,
  p_now timestamptz
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(p_reason);
  v_id uuid;
begin
  perform private.assert_caller(p_user);
  if coalesce(p_target_type not in ('post', 'user', 'group'), true)
     or p_target_id is null
     or coalesce(char_length(v_reason) not between 1 and 500, true) then
    raise exception 'INVALID_INPUT';
  end if;
  if p_target_type = 'post' then
    if not exists (select 1 from public.group_posts p
                    where p.id = p_target_id and p.deleted_at is null
                      and private.group_role(p.group_id, p_user) is not null) then
      raise exception 'NOT_FOUND';
    end if;
  elsif p_target_type = 'user' then
    if p_target_id = p_user then
      raise exception 'INVALID_INPUT';
    end if;
    if not exists (select 1 from public.profiles p where p.id = p_target_id) then
      raise exception 'NOT_FOUND';
    end if;
  elsif not exists (select 1 from public.groups g where g.id = p_target_id) then
    raise exception 'NOT_FOUND';
  end if;
  select r.id into v_id
    from public.reports r
   where r.reporter_id = p_user and r.target_type = p_target_type
     and r.target_id = p_target_id and r.status = 'open';
  if found then
    return v_id;
  end if;
  insert into public.reports (reporter_id, target_type, target_id, reason, created_at)
  values (p_user, p_target_type, p_target_id, v_reason, p_now)
  returning id into v_id;
  return v_id;
end;
$$;

-- Moderators only (profiles.is_moderator, set by the ministry in the dashboard) ---------------
create or replace function private.list_open_reports(p_user uuid)
returns table (
  id uuid,
  reporter_id uuid,
  target_type text,
  target_id uuid,
  target_text text,
  reason text,
  created_at timestamptz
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
    select r.id, r.reporter_id, r.target_type, r.target_id,
           case r.target_type
             when 'post' then (select p.body from public.group_posts p where p.id = r.target_id)
             when 'user' then (select pr.display_name from public.profiles pr where pr.id = r.target_id)
             else (select g.name from public.groups g where g.id = r.target_id)
           end,
           r.reason, r.created_at
      from public.reports r
     where r.status = 'open'
     order by r.created_at, r.id;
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
  -- Hiding the post settles every open report about it.
  update public.reports r
     set status = 'actioned', resolved_by = p_user, resolved_at = p_now
   where r.target_type = 'post' and r.target_id = p_post and r.status = 'open';
end;
$$;

-- p_action: 'dismiss', 'hide_post' (post reports only), or 'actioned' (handled another way).
create or replace function private.resolve_report(
  p_user uuid,
  p_report uuid,
  p_action text,
  p_now timestamptz
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_type text;
  v_target uuid;
begin
  perform private.assert_caller(p_user);
  if not private.user_is_moderator(p_user) then
    raise exception 'NOT_ALLOWED';
  end if;
  if coalesce(p_action not in ('dismiss', 'hide_post', 'actioned'), true) then
    raise exception 'INVALID_INPUT';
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
    perform private.hide_post(p_user, v_target, p_now);
    return;
  end if;
  update public.reports r
     set status = case p_action when 'dismiss' then 'dismissed' else 'actioned' end,
         resolved_by = p_user,
         resolved_at = p_now
   where r.id = p_report;
end;
$$;

revoke execute on function private.create_group(uuid, text, text, text, timestamptz) from public, anon;
revoke execute on function private.update_group(uuid, uuid, text, text) from public, anon;
revoke execute on function private.set_group_password(uuid, uuid, text) from public, anon;
revoke execute on function private.delete_group(uuid, uuid) from public, anon;
revoke execute on function private.join_group(uuid, uuid, text, timestamptz) from public, anon;
revoke execute on function private.leave_group(uuid, uuid) from public, anon;
revoke execute on function private.transfer_group_ownership(uuid, uuid, uuid) from public, anon;
revoke execute on function private.remove_group_member(uuid, uuid, uuid) from public, anon;
revoke execute on function private.group_members(uuid, uuid) from public, anon;
revoke execute on function private.group_today(uuid, uuid, timestamptz) from public, anon;
revoke execute on function private.create_group_post(uuid, uuid, text, text, uuid, uuid, timestamptz) from public, anon;
revoke execute on function private.edit_group_post(uuid, uuid, text, timestamptz) from public, anon;
revoke execute on function private.delete_group_post(uuid, uuid, timestamptz) from public, anon;
revoke execute on function private.report_content(uuid, text, uuid, text, timestamptz) from public, anon;
revoke execute on function private.list_open_reports(uuid) from public, anon;
revoke execute on function private.hide_post(uuid, uuid, timestamptz) from public, anon;
revoke execute on function private.resolve_report(uuid, uuid, text, timestamptz) from public, anon;
grant execute on function private.create_group(uuid, text, text, text, timestamptz) to authenticated;
grant execute on function private.update_group(uuid, uuid, text, text) to authenticated;
grant execute on function private.set_group_password(uuid, uuid, text) to authenticated;
grant execute on function private.delete_group(uuid, uuid) to authenticated;
grant execute on function private.join_group(uuid, uuid, text, timestamptz) to authenticated;
grant execute on function private.leave_group(uuid, uuid) to authenticated;
grant execute on function private.transfer_group_ownership(uuid, uuid, uuid) to authenticated;
grant execute on function private.remove_group_member(uuid, uuid, uuid) to authenticated;
grant execute on function private.group_members(uuid, uuid) to authenticated;
grant execute on function private.group_today(uuid, uuid, timestamptz) to authenticated;
grant execute on function private.create_group_post(uuid, uuid, text, text, uuid, uuid, timestamptz) to authenticated;
grant execute on function private.edit_group_post(uuid, uuid, text, timestamptz) to authenticated;
grant execute on function private.delete_group_post(uuid, uuid, timestamptz) to authenticated;
grant execute on function private.report_content(uuid, text, uuid, text, timestamptz) to authenticated;
grant execute on function private.list_open_reports(uuid) to authenticated;
grant execute on function private.hide_post(uuid, uuid, timestamptz) to authenticated;
grant execute on function private.resolve_report(uuid, uuid, text, timestamptz) to authenticated;

-- 6. Public wrappers (SECURITY INVOKER): the caller and the server's clock --------------------
create or replace function public.create_group(
  p_name text,
  p_description text default '',
  p_password text default null
)
returns uuid
language sql volatile security invoker set search_path = ''
as $$ select private.create_group((select auth.uid()), p_name, p_description, p_password, pg_catalog.now()); $$;

create or replace function public.update_group(p_group_id uuid, p_name text, p_description text)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.update_group((select auth.uid()), p_group_id, p_name, p_description); $$;

create or replace function public.set_group_password(p_group_id uuid, p_password text)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.set_group_password((select auth.uid()), p_group_id, p_password); $$;

create or replace function public.delete_group(p_group_id uuid)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.delete_group((select auth.uid()), p_group_id); $$;

create or replace function public.join_group(p_group_id uuid, p_password text default null)
returns text
language sql volatile security invoker set search_path = ''
as $$ select private.join_group((select auth.uid()), p_group_id, p_password, pg_catalog.now()); $$;

create or replace function public.leave_group(p_group_id uuid)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.leave_group((select auth.uid()), p_group_id); $$;

create or replace function public.transfer_group_ownership(p_group_id uuid, p_new_owner uuid)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.transfer_group_ownership((select auth.uid()), p_group_id, p_new_owner); $$;

create or replace function public.remove_group_member(p_group_id uuid, p_user_id uuid)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.remove_group_member((select auth.uid()), p_group_id, p_user_id); $$;

create or replace function public.group_members(p_group_id uuid)
returns table (user_id uuid, display_name text, avatar_path text, role text, joined_at timestamptz)
language sql stable security invoker set search_path = ''
as $$ select * from private.group_members((select auth.uid()), p_group_id); $$;

create or replace function public.group_today(p_group_id uuid)
returns table (
  study_id uuid,
  title text,
  member_count integer,
  completed_count integer,
  completed_user_ids uuid[]
)
language sql stable security invoker set search_path = ''
as $$ select * from private.group_today((select auth.uid()), p_group_id, pg_catalog.now()); $$;

create or replace function public.create_group_post(
  p_group_id uuid,
  p_kind text,
  p_body text,
  p_study_id uuid default null,
  p_parent_id uuid default null
)
returns uuid
language sql volatile security invoker set search_path = ''
as $$
  select private.create_group_post((select auth.uid()), p_group_id, p_kind, p_body, p_study_id,
                                   p_parent_id, pg_catalog.now());
$$;

create or replace function public.edit_group_post(p_post_id uuid, p_body text)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.edit_group_post((select auth.uid()), p_post_id, p_body, pg_catalog.now()); $$;

create or replace function public.delete_group_post(p_post_id uuid)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.delete_group_post((select auth.uid()), p_post_id, pg_catalog.now()); $$;

create or replace function public.report_content(p_target_type text, p_target_id uuid, p_reason text)
returns uuid
language sql volatile security invoker set search_path = ''
as $$
  select private.report_content((select auth.uid()), p_target_type, p_target_id, p_reason, pg_catalog.now());
$$;

create or replace function public.list_open_reports()
returns table (
  id uuid,
  reporter_id uuid,
  target_type text,
  target_id uuid,
  target_text text,
  reason text,
  created_at timestamptz
)
language sql stable security invoker set search_path = ''
as $$ select * from private.list_open_reports((select auth.uid())); $$;

create or replace function public.resolve_report(p_report_id uuid, p_action text)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.resolve_report((select auth.uid()), p_report_id, p_action, pg_catalog.now()); $$;

create or replace function public.hide_post(p_post_id uuid)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.hide_post((select auth.uid()), p_post_id, pg_catalog.now()); $$;

revoke execute on function public.create_group(text, text, text) from public, anon;
revoke execute on function public.update_group(uuid, text, text) from public, anon;
revoke execute on function public.set_group_password(uuid, text) from public, anon;
revoke execute on function public.delete_group(uuid) from public, anon;
revoke execute on function public.join_group(uuid, text) from public, anon;
revoke execute on function public.leave_group(uuid) from public, anon;
revoke execute on function public.transfer_group_ownership(uuid, uuid) from public, anon;
revoke execute on function public.remove_group_member(uuid, uuid) from public, anon;
revoke execute on function public.group_members(uuid) from public, anon;
revoke execute on function public.group_today(uuid) from public, anon;
revoke execute on function public.create_group_post(uuid, text, text, uuid, uuid) from public, anon;
revoke execute on function public.edit_group_post(uuid, text) from public, anon;
revoke execute on function public.delete_group_post(uuid) from public, anon;
revoke execute on function public.report_content(text, uuid, text) from public, anon;
revoke execute on function public.list_open_reports() from public, anon;
revoke execute on function public.resolve_report(uuid, text) from public, anon;
revoke execute on function public.hide_post(uuid) from public, anon;
grant execute on function public.create_group(text, text, text) to authenticated;
grant execute on function public.update_group(uuid, text, text) to authenticated;
grant execute on function public.set_group_password(uuid, text) to authenticated;
grant execute on function public.delete_group(uuid) to authenticated;
grant execute on function public.join_group(uuid, text) to authenticated;
grant execute on function public.leave_group(uuid) to authenticated;
grant execute on function public.transfer_group_ownership(uuid, uuid) to authenticated;
grant execute on function public.remove_group_member(uuid, uuid) to authenticated;
grant execute on function public.group_members(uuid) to authenticated;
grant execute on function public.group_today(uuid) to authenticated;
grant execute on function public.create_group_post(uuid, text, text, uuid, uuid) to authenticated;
grant execute on function public.edit_group_post(uuid, text) to authenticated;
grant execute on function public.delete_group_post(uuid) to authenticated;
grant execute on function public.report_content(text, uuid, text) to authenticated;
grant execute on function public.list_open_reports() to authenticated;
grant execute on function public.resolve_report(uuid, text) to authenticated;
grant execute on function public.hide_post(uuid) to authenticated;

-- 7. Realtime and housekeeping --------------------------------------------------------------
-- Realtime sends each change only to subscribers whose select policy allows the row.
alter publication supabase_realtime add table public.group_posts;

select cron.schedule(
  'purge-group-join-attempts',
  '17 3 * * *',
  $$ select private.purge_group_join_attempts(pg_catalog.now()) $$
);
