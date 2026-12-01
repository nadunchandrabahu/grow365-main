-- The database's calls to Edge Functions wait up to 30 s instead of 5 s (task 5.4 follow-up,
-- 2026-12-01). On cloud dev the check-push-receipts calls timed out at 5 s while the function
-- cold-started (pg_net: "Timeout of 5000 ms reached", about 4.9 s in the request). A cold start
-- could cut off a new-post push or a moderator email the same way. pg_net sends after the
-- transaction commits, so a longer wait never slows the insert or the person posting.
-- Same bodies as in 20261129234136_report_notifications.sql and 20261130235752_group_push.sql,
-- with only the timeout changed (those migrations have run on cloud dev, so they aren't edited).

create or replace function private.notify_new_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if new.status <> 'open' then
    return null;
  end if;
  select s.decrypted_secret into v_url
    from vault.decrypted_secrets s where s.name = 'notify_report_url';
  select s.decrypted_secret into v_secret
    from vault.decrypted_secrets s where s.name = 'notify_report_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return null;
  end if;
  -- Only the id: the function reads the rest with the service role, so no reported text or
  -- reason travels through the request queue.
  perform net.http_post(
    url := v_url,
    body := pg_catalog.jsonb_build_object('report_id', new.id),
    headers := pg_catalog.jsonb_build_object(
      'Content-Type', 'application/json',
      'x-grow365-webhook-secret', v_secret
    ),
    timeout_milliseconds := 30000
  );
  return null;
end;
$$;
revoke execute on function private.notify_new_report() from public, anon, authenticated;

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
    timeout_milliseconds := 30000
  );
end;
$$;
revoke execute on function private.call_notify_group_post(jsonb) from public, anon, authenticated;
