-- Task 5.4: push notifications for new group messages and questions (R9; plan approved by the
-- human 2026-12-01).
--   - push_tokens: one row per phone (Expo push token). A user reads and deletes only their own
--     rows (RLS). Registering goes through register_push_token, because a phone that changes
--     hands must move its token from the previous account to the new one, which RLS can't allow.
--   - A new group post makes the database call the notify-group-post Edge Function with only the
--     post's id (pg_net, after commit, never blocking the insert), like notify-report (4.4). The
--     function picks the recipients and sends through the Expo Push API.
--   - push_receipts_pending: the Expo tickets still to be checked. Every 30 minutes pg_cron asks
--     the function to read their receipts, so tokens of uninstalled apps are removed.
-- Where the function lives and its shared secret are in Vault, never here; without them nothing
-- is sent (pgTAP covers both):
--   notify_group_post_url     e.g. https://<project>.supabase.co/functions/v1/notify-group-post
--   notify_group_post_secret  the same value as the function secret NOTIFY_GROUP_POST_SECRET

-- 1. push_tokens -------------------------------------------------------------------------------
create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  expo_token text not null unique
    check (expo_token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,128}\]$'),
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index push_tokens_user_id_idx on public.push_tokens (user_id);

comment on table public.push_tokens is
  'Expo push tokens, one per phone (R9). Own rows only; registered through register_push_token.';

alter table public.push_tokens enable row level security;

revoke all on table public.push_tokens from anon, authenticated;
grant select, delete on table public.push_tokens to authenticated;
grant all on table public.push_tokens to service_role;

create policy "push_tokens: users read their own"
  on public.push_tokens
  for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Sign-out removes this phone's token, so the next person on it isn't sent the last one's pushes.
create policy "push_tokens: users delete their own"
  on public.push_tokens
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- A phone keeps at most this many tokens per account; older ones are dropped on registering.
create or replace function private.register_push_token(
  p_user uuid,
  p_token text,
  p_platform text,
  p_now timestamptz
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  if p_token is null
     or p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,128}\]$'
     or p_platform is null
     or p_platform not in ('ios', 'android') then
    raise exception 'INVALID_INPUT';
  end if;
  -- A token is one phone: if another account had it, the phone now belongs to this one.
  insert into public.push_tokens (user_id, expo_token, platform, created_at, last_seen_at)
  values (p_user, p_token, p_platform, p_now, p_now)
  on conflict (expo_token) do update
    set user_id = excluded.user_id,
        platform = excluded.platform,
        last_seen_at = excluded.last_seen_at;
  -- Keep the 10 most recently seen phones per account (old installs that never signed out).
  delete from public.push_tokens t
   where t.user_id = p_user
     and t.id not in (
       select k.id from public.push_tokens k
        where k.user_id = p_user
        order by k.last_seen_at desc, k.id
        limit 10
     );
end;
$$;
revoke execute on function private.register_push_token(uuid, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function private.register_push_token(uuid, text, text, timestamptz)
  to authenticated;

create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  select private.register_push_token((select auth.uid()), p_token, p_platform, pg_catalog.now());
$$;
revoke execute on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;

-- 2. Pending receipts (server only) -------------------------------------------------------------
-- Clients never read it: RLS on, no policies, no client grants (SPEC §5).
create table public.push_receipts_pending (
  ticket_id text primary key,
  expo_token text not null,
  created_at timestamptz not null default now()
);
create index push_receipts_pending_created_idx on public.push_receipts_pending (created_at);
alter table public.push_receipts_pending enable row level security;
revoke all on table public.push_receipts_pending from anon, authenticated;
grant all on table public.push_receipts_pending to service_role;

-- 3. The call to notify-group-post -----------------------------------------------------------
create or replace function private.call_notify_group_post(p_body jsonb)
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
    from vault.decrypted_secrets s where s.name = 'notify_group_post_url';
  select s.decrypted_secret into v_secret
    from vault.decrypted_secrets s where s.name = 'notify_group_post_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    body := p_body,
    headers := pg_catalog.jsonb_build_object(
      'Content-Type', 'application/json',
      'x-grow365-webhook-secret', v_secret
    ),
    timeout_milliseconds := 5000
  );
end;
$$;
revoke execute on function private.call_notify_group_post(jsonb) from public, anon, authenticated;

-- Only the id travels: the function reads the post with the service role, so no text goes
-- through the request queue. Hidden or deleted posts are skipped there too.
create or replace function private.notify_new_group_post()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.deleted_at is null and new.hidden_at is null then
    perform private.call_notify_group_post(pg_catalog.jsonb_build_object('post_id', new.id));
  end if;
  return null;
end;
$$;
revoke execute on function private.notify_new_group_post() from public, anon, authenticated;

create trigger group_posts_notify_members
  after insert on public.group_posts
  for each row execute function private.notify_new_group_post();

-- Every 30 minutes: read the receipts of tickets older than 15 minutes (Expo's advice).
select cron.schedule(
  'check-push-receipts',
  '*/30 * * * *',
  $$ select private.call_notify_group_post('{"check_receipts": true}'::jsonb) $$
);
