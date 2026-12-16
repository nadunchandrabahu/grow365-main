-- 6.1aa (the human's request, 2026-12-16; R10): closing an account. Profile → Delete account offers
-- Close my account (deleted 30 days later, restorable until then) besides Delete everything now.
--
-- While an account is closed:
-- - its group memberships (with their read marks and Lou's updates posting rights) are set aside
--   in private.set_aside_memberships, so member lists, member counts, "read today", unread counts
--   and pushes leave the person out without any change of their own;
-- - groups they owned pass on as when an account is deleted, except a group with nobody else in
--   it, which keeps them as owner and, with no members, is hidden (groups policy) and can't be
--   joined (join_group);
-- - their posts and replies, and other people's replies under their posts, are hidden from
--   everyone (group_posts policy through private.post_shown; unread counts and prayer counts too);
-- - their push tokens are removed, and every RPC refuses them with ACCOUNT_CLOSED
--   (private.assert_caller), except restore_account.
-- Restoring (before delete_after) puts every set-aside membership back whose group still exists:
-- as owner of a group that kept them, otherwise as a member, with the original joining time and
-- read marks. A daily job (pg_cron → purge-closed-accounts) deletes accounts whose delete_after
-- has passed, the same way as Delete everything now, and emails the reminders and confirmations.

-- Profiles ------------------------------------------------------------------------------------------
-- Users read their own row (closed_at and delete_after included) but can't change these columns:
-- their update grant names only display_name, avatar_path, theme and timezone.
alter table public.profiles
  add column closed_at timestamptz,
  add column delete_after timestamptz,
  add column deletion_reminded_at timestamptz,
  add constraint profiles_closed_check check (
    (closed_at is null) = (delete_after is null)
    and (deletion_reminded_at is null or closed_at is not null)
    and (delete_after is null or delete_after > closed_at)
  );
create index profiles_delete_after_idx on public.profiles (delete_after)
  where delete_after is not null;

-- Memberships set aside while an account is closed --------------------------------------------------
-- Server-only: no grants, RLS on with no policies. A group deleted meanwhile takes its row along.
create table private.set_aside_memberships (
  user_id uuid not null references auth.users (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  -- The group_members row as it was (role, muted, notify_practice, joined_at…).
  member jsonb not null,
  -- The person's group_reads rows for the group (6.1i), so unread counts carry on.
  reads jsonb not null default '[]'::jsonb,
  -- Their group_posters row (6.1l: may post in Lou's updates), or null.
  poster jsonb,
  set_aside_at timestamptz not null,
  primary key (user_id, group_id)
);
create index set_aside_memberships_group_id_idx on private.set_aside_memberships (group_id);
alter table private.set_aside_memberships enable row level security;
revoke all on table private.set_aside_memberships from public, anon, authenticated;

-- Helpers ---------------------------------------------------------------------------------------------
create function private.account_closed(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = p_user and p.closed_at is not null);
$$;
revoke execute on function private.account_closed(uuid) from public, anon, authenticated;

-- Policy helper for group_posts (it can't query itself): a post is shown only while its author's
-- account is open, and a reply only while the author of the post it answers is too. It says
-- nothing more than the hidden posts already do.
create function private.post_shown(p_author uuid, p_parent uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not private.account_closed(p_author)
     and (p_parent is null
          or not exists (select 1 from public.group_posts t
                          where t.id = p_parent and private.account_closed(t.author_id)));
$$;
revoke execute on function private.post_shown(uuid, uuid) from public, anon;
grant execute on function private.post_shown(uuid, uuid) to authenticated;

-- The identity half of assert_caller: p_user must be the signed-in caller (or a server context).
create function private.assert_same_caller(p_user uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_user is null or ((select auth.uid()) is not null and p_user <> (select auth.uid())) then
    raise exception 'NOT_ALLOWED';
  end if;
end;
$$;
revoke execute on function private.assert_same_caller(uuid) from public, anon, authenticated;

-- Every allowlisted RPC body starts here: a closed account can use none of them (6.1aa). Server
-- contexts (no auth.uid(), such as the purge function and the tests' setup) aren't refused.
create or replace function private.assert_caller(p_user uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  perform private.assert_same_caller(p_user);
  if (select auth.uid()) is not null and private.account_closed(p_user) then
    raise exception 'ACCOUNT_CLOSED';
  end if;
end;
$$;
revoke execute on function private.assert_caller(uuid) from public, anon, authenticated;

-- Close and restore ---------------------------------------------------------------------------------
create function private.close_account(p_user uuid, p_now timestamptz)
returns timestamptz
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_group uuid;
  v_next uuid;
  v_after timestamptz;
begin
  perform private.assert_caller(p_user);
  perform 1 from public.profiles p where p.id = p_user for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if private.account_closed(p_user) then
    raise exception 'ACCOUNT_CLOSED';
  end if;

  -- Groups with someone else in them pass on, as when an account is deleted (R10, 6.1b): the
  -- longest-standing admin, then the longest-standing member. Groups with nobody else keep them.
  for v_group in
    select g.id from public.groups g where g.owner_id = p_user order by g.id for update
  loop
    select m.user_id into v_next
      from public.group_members m
     where m.group_id = v_group and m.user_id <> p_user
     order by (m.role = 'admin') desc, m.joined_at, m.user_id
     limit 1;
    if v_next is not null then
      -- One owner per group (unique index): step down first.
      update public.group_members m set role = 'member'
       where m.group_id = v_group and m.user_id = p_user;
      update public.group_members m set role = 'owner'
       where m.group_id = v_group and m.user_id = v_next;
      update public.groups g set owner_id = v_next where g.id = v_group;
    end if;
  end loop;

  insert into private.set_aside_memberships (user_id, group_id, member, reads, poster, set_aside_at)
  select m.user_id,
         m.group_id,
         pg_catalog.to_jsonb(m),
         coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r))
                     from public.group_reads r
                    where r.group_id = m.group_id and r.user_id = p_user), '[]'::jsonb),
         (select pg_catalog.to_jsonb(gp) from public.group_posters gp
           where gp.group_id = m.group_id and gp.user_id = p_user),
         p_now
    from public.group_members m
   where m.user_id = p_user;
  -- Their read marks and posting rights go with the rows (foreign keys cascade); both are kept above.
  delete from public.group_members m where m.user_id = p_user;
  delete from public.push_tokens t where t.user_id = p_user;

  v_after := p_now + interval '30 days';
  update public.profiles p
     set closed_at = p_now, delete_after = v_after, deletion_reminded_at = null
   where p.id = p_user;
  return v_after;
end;
$$;
revoke execute on function private.close_account(uuid, timestamptz) from public, anon;
grant execute on function private.close_account(uuid, timestamptz) to authenticated;

-- Returns how many groups they're back in. NOT_CLOSED if the account is open; TOO_LATE once
-- delete_after has passed (the deletion is due, whether or not the job has run yet).
create function private.restore_account(p_user uuid, p_now timestamptz)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_closed timestamptz;
  v_after timestamptz;
  v_count integer;
begin
  -- Not assert_caller: that refuses closed accounts, and only a closed account can restore.
  perform private.assert_same_caller(p_user);
  select p.closed_at, p.delete_after into v_closed, v_after
    from public.profiles p where p.id = p_user for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_closed is null then
    raise exception 'NOT_CLOSED';
  end if;
  if p_now >= v_after then
    raise exception 'TOO_LATE';
  end if;

  -- Owner again only of a group that kept them (nobody else was in it); otherwise a member.
  insert into public.group_members
  select (pg_catalog.jsonb_populate_record(
            null::public.group_members,
            s.member || pg_catalog.jsonb_build_object(
              'role', case when g.owner_id = p_user then 'owner' else 'member' end))).*
    from private.set_aside_memberships s
    join public.groups g on g.id = s.group_id
   where s.user_id = p_user
  on conflict do nothing;
  get diagnostics v_count = row_count;

  insert into public.group_reads
  select (pg_catalog.jsonb_populate_record(null::public.group_reads, e.value)).*
    from private.set_aside_memberships s
    cross join lateral pg_catalog.jsonb_array_elements(s.reads) as e(value)
   where s.user_id = p_user
     and exists (select 1 from public.group_members m
                  where m.group_id = s.group_id and m.user_id = p_user)
  on conflict do nothing;

  insert into public.group_posters
  select (pg_catalog.jsonb_populate_record(null::public.group_posters, s.poster)).*
    from private.set_aside_memberships s
   where s.user_id = p_user
     and s.poster is not null
     and exists (select 1 from public.group_members m
                  where m.group_id = s.group_id and m.user_id = p_user)
  on conflict do nothing;

  delete from private.set_aside_memberships s where s.user_id = p_user;
  update public.profiles p
     set closed_at = null, delete_after = null, deletion_reminded_at = null
   where p.id = p_user;
  -- Everyone is in Lou's updates (6.1l), also if it was set up after they closed.
  perform private.join_everyone_group(p_user);
  return v_count;
end;
$$;
revoke execute on function private.restore_account(uuid, timestamptz) from public, anon;
grant execute on function private.restore_account(uuid, timestamptz) to authenticated;

create function public.close_account()
returns timestamptz
language sql
volatile
security invoker
set search_path = ''
as $$
  select private.close_account((select auth.uid()), pg_catalog.now());
$$;
revoke execute on function public.close_account() from public, anon;
grant execute on function public.close_account() to authenticated;

create function public.restore_account()
returns integer
language sql
volatile
security invoker
set search_path = ''
as $$
  select private.restore_account((select auth.uid()), pg_catalog.now());
$$;
revoke execute on function public.restore_account() from public, anon;
grant execute on function public.restore_account() to authenticated;

-- What others see -----------------------------------------------------------------------------------
drop policy "group_posts: members read visible posts" on public.group_posts;
create policy "group_posts: members read visible posts"
  on public.group_posts for select to authenticated
  using (
    deleted_at is null
    and hidden_at is null
    and private.is_group_member(group_id)
    and not exists (select 1 from public.user_blocks b
                     where b.blocker_id = (select auth.uid()) and b.blocked_id = author_id)
    and private.post_shown(author_id, parent_id)
  );

-- A group with no members is one kept for a closed account: nobody sees it until they're back.
drop policy "groups: signed-in users read every group" on public.groups;
create policy "groups: signed-in users read groups with members"
  on public.groups for select to authenticated
  using (member_count > 0);

create or replace function private.unread_in_tab(
  p_user uuid,
  p_group uuid,
  p_tab text,
  p_since timestamptz,
  p_now timestamptz
)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from (
    select 1
      from public.group_posts p
      left join public.group_posts t on t.id = p.parent_id
     where p.group_id = p_group
       and p.created_at > p_since
       and p.created_at <= p_now
       and p.author_id <> p_user
       and p.deleted_at is null
       and p.hidden_at is null
       and p.removed_at is null
       and (t.id is null or (t.deleted_at is null and t.hidden_at is null))
       and private.group_tab(coalesce(t.kind, p.kind)) = p_tab
       and not exists (select 1 from public.user_blocks b
                        where b.blocker_id = p_user
                          and b.blocked_id in (p.author_id, coalesce(t.author_id, p.author_id)))
       -- 6.1aa: nothing from a closed account, nor replies under its posts.
       and not private.account_closed(p.author_id)
       and (t.id is null or not private.account_closed(t.author_id))
     limit 100
  ) as unread;
$$;

create or replace function private.visible_prayer_request(p_user uuid, p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_posts p
     where p.id = p_post
       and p.kind = 'prayer'
       and p.parent_id is null
       and p.deleted_at is null
       and p.hidden_at is null
       and p.removed_at is null
       and private.group_role(p.group_id, p_user) is not null
       and not exists (select 1 from public.user_blocks b
                        where b.blocker_id = p_user and b.blocked_id = p.author_id)
       and not private.account_closed(p.author_id)
  );
$$;

-- 6.1aa: prayers from closed accounts aren't counted (they come back with the account).
create or replace function private.prayer_counts(p_user uuid, p_posts uuid[])
returns table (post_id uuid, prayed_count integer, prayed_by_me boolean)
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
    select ids.id,
           (select count(*)::integer from public.prayer_marks m
             where m.post_id = ids.id and not private.account_closed(m.user_id)),
           exists (select 1 from public.prayer_marks m
                    where m.post_id = ids.id and m.user_id = p_user)
      from (select distinct u.id from pg_catalog.unnest(p_posts) as u(id)) ids
     where private.visible_prayer_request(p_user, ids.id);
end;
$$;

-- A group kept for a closed account (no members) can't be joined: it isn't there for anyone else.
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
  if not found or v_member_count = 0 then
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

-- The daily job -------------------------------------------------------------------------------------
-- Calls purge-closed-accounts (verify_jwt off; it checks the shared secret) with the function's
-- address and secret from Vault, as for the moderator emails (D16). A project without them does
-- nothing, so no account is deleted by a half-configured project.
create function private.call_purge_closed_accounts()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select s.decrypted_secret into v_url
    from vault.decrypted_secrets s where s.name = 'purge_closed_accounts_url';
  select s.decrypted_secret into v_secret
    from vault.decrypted_secrets s where s.name = 'purge_closed_accounts_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := pg_catalog.jsonb_build_object(
      'Content-Type', 'application/json',
      'x-grow365-webhook-secret', v_secret
    ),
    timeout_milliseconds := 120000
  );
end;
$$;
revoke execute on function private.call_purge_closed_accounts() from public, anon, authenticated;

select cron.schedule(
  'purge-closed-accounts',
  '41 3 * * *',
  $$ select private.call_purge_closed_accounts() $$
);
