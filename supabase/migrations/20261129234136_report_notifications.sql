-- Task 4.4: moderators hear about new reports by email (R6; decided with the human 2026-11-30:
-- Brevo, the provider already sending the dev project's auth emails).
--
-- A new open report makes the database call the notify-report Edge Function with only the
-- report's id; the function looks up the moderators and emails them (SPEC §6). The call goes
-- through pg_net, which sends it after the transaction commits and never blocks or fails the
-- insert. Where the function lives and the shared secret it checks are kept in Supabase Vault
-- (names below), never in a migration: each project sets its own, and a project without them
-- simply sends nothing (pgTAP covers both).
--   notify_report_url     e.g. https://<project>.supabase.co/functions/v1/notify-report
--   notify_report_secret  the same value as the function secret NOTIFY_REPORT_SECRET

create extension if not exists pg_net with schema extensions;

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
    timeout_milliseconds := 5000
  );
  return null;
end;
$$;

revoke execute on function private.notify_new_report() from public, anon, authenticated;

create trigger reports_notify_moderators
  after insert on public.reports
  for each row execute function private.notify_new_report();
