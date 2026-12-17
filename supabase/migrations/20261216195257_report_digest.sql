-- Moderators get a summary of open reports twice a day instead of an email per report (the
-- human's request and answers, 2026-12-17: "Stop emailing moderators on every report"; twice a
-- day; nothing on a day with no open reports).
--
-- Each moderator gets at most one email per slot: 08:00 and 18:00 in the timezone saved on their
-- account (profiles.timezone, R1), sent in the first hour after the slot starts and only when at
-- least one reported thing is still open. A pg_cron job runs every 15 minutes (so half- and
-- quarter-hour timezones are caught too) and calls notify-report through pg_net with counts only:
-- the moderator's id and timezone, how many reported things are open, how many are new since
-- their last summary, and when the oldest open one was reported. No reported text, reason or
-- name travels through the request queue; the function reads the addresses itself.
-- notify-report's address and shared secret stay in Vault (notify_report_url,
-- notify_report_secret, as since 4.4); without them nothing is sent and nothing is marked.
--
-- "Reported things" are counted as the Moderation queue shows them: one per thing (post, person
-- or group), however many people reported it (6.1ab).

-- The per-report email (4.4) stops.
drop trigger reports_notify_moderators on public.reports;
drop function private.notify_new_report();

-- When each moderator last got a summary. Server only: private schema, RLS on, no policies.
create table private.report_digests (
  moderator_id uuid primary key references public.profiles (id) on delete cascade,
  last_sent_at timestamptz not null
);
alter table private.report_digests enable row level security;
revoke all on table private.report_digests from public, anon, authenticated;

-- The start of the moderator's current slot: the latest local 08:00 or 18:00 at or before p_now,
-- in p_tz (an IANA name; an unknown one counts as UTC).
create function private.report_digest_slot(p_tz text, p_now timestamptz)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare
  v_tz text := p_tz;
  v_local timestamp;
  v_day date;
begin
  begin
    v_local := p_now at time zone v_tz;
  exception when others then
    v_tz := 'UTC';
    v_local := p_now at time zone v_tz;
  end;
  v_day := v_local::date;
  if v_local >= v_day + time '18:00' then
    return (v_day + time '18:00') at time zone v_tz;
  elsif v_local >= v_day + time '08:00' then
    return (v_day + time '08:00') at time zone v_tz;
  end if;
  return ((v_day - 1) + time '18:00') at time zone v_tz;
end;
$$;
revoke execute on function private.report_digest_slot(text, timestamptz)
  from public, anon, authenticated;

-- The moderators due a summary at p_now: an open account, inside the first hour of a slot, not
-- yet sent one in this slot, and at least one reported thing open.
create function private.report_digests_due(p_now timestamptz)
returns table (
  moderator_id uuid,
  timezone text,
  open_things integer,
  new_things integer,
  oldest_open_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with open_things as (
    select r.target_type, r.target_id, min(r.created_at) as first_at, max(r.created_at) as last_at
      from public.reports r
     where r.status = 'open' and r.created_at <= p_now
     group by r.target_type, r.target_id
  ),
  due as (
    select p.id, p.timezone, d.last_sent_at
      from public.profiles p
      left join private.report_digests d on d.moderator_id = p.id
     where p.is_moderator
       and p.closed_at is null
       and p_now < private.report_digest_slot(p.timezone, p_now) + interval '1 hour'
       and (d.last_sent_at is null
            or d.last_sent_at < private.report_digest_slot(p.timezone, p_now))
  )
  select due.id,
         due.timezone,
         (select count(*)::integer from open_things),
         (select count(*)::integer from open_things o
           where due.last_sent_at is null or o.last_at > due.last_sent_at),
         (select min(o.first_at) from open_things o)
    from due
   where exists (select 1 from open_things);
$$;
revoke execute on function private.report_digests_due(timestamptz)
  from public, anon, authenticated;

-- Sends the summaries due at p_now (one call to notify-report for all of them) and marks them
-- sent. Returns how many moderators were included. pg_net sends after the transaction commits
-- and never fails this function; a failed email isn't retried for the same slot (the next slot
-- includes the same open reports).
create function private.send_report_digests(p_now timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_digests jsonb;
  v_count integer;
begin
  select s.decrypted_secret into v_url
    from vault.decrypted_secrets s where s.name = 'notify_report_url';
  select s.decrypted_secret into v_secret
    from vault.decrypted_secrets s where s.name = 'notify_report_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return 0;
  end if;

  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'moderator_id', d.moderator_id,
           'timezone', d.timezone,
           'open_things', d.open_things,
           'new_things', d.new_things,
           'oldest_open_at', d.oldest_open_at) order by d.moderator_id),
         count(*)::integer
    into v_digests, v_count
    from private.report_digests_due(p_now) d;
  if v_count = 0 then
    return 0;
  end if;

  perform net.http_post(
    url := v_url,
    body := pg_catalog.jsonb_build_object('digests', v_digests),
    headers := pg_catalog.jsonb_build_object(
      'Content-Type', 'application/json',
      'x-grow365-webhook-secret', v_secret
    ),
    timeout_milliseconds := 30000
  );

  insert into private.report_digests (moderator_id, last_sent_at)
  select (e ->> 'moderator_id')::uuid, p_now
    from pg_catalog.jsonb_array_elements(v_digests) e
  on conflict (moderator_id) do update set last_sent_at = excluded.last_sent_at;
  return v_count;
end;
$$;
revoke execute on function private.send_report_digests(timestamptz)
  from public, anon, authenticated;

select cron.schedule(
  'report-digests',
  '*/15 * * * *',
  $$ select private.send_report_digests(now()) $$
);
