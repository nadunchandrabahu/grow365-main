-- Moderators hear about open reports in a summary twice a day (SPEC R6, §6; task 4.4, changed by
-- 6.1ad on 2026-12-17): at 08:00 and 18:00 in each moderator's own timezone, within the first
-- hour, at most once per slot, only when something reported is still open. One call to
-- notify-report through pg_net carries counts only, with the shared secret, to the address in
-- Vault. Without both Vault values nothing is queued or marked. Rolled back at the end.
begin;
select plan(42);

delete from public.reports;
delete from private.report_digests;
update public.profiles set is_moderator = false where is_moderator;
delete from vault.secrets where name in ('notify_report_url', 'notify_report_secret');

select tests.create_grow365_user('mo', 'Mo', 'UTC');
select tests.create_grow365_user('kiri', 'Kiri', 'Pacific/Kiritimati');
select tests.create_grow365_user('hana', 'Hana', 'Pacific/Honolulu');
select tests.create_grow365_user('gone', 'Gone', 'UTC');
select tests.create_grow365_user('nia', 'Nia', 'UTC');
select tests.create_grow365_user('ole', 'Ole', 'UTC');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create function pg_temp.queued() returns bigint language sql stable as $$
  select count(*) from net.http_request_queue;
$$;
create function pg_temp.due(p_now timestamptz) returns setof uuid language sql stable as $$
  select moderator_id from private.report_digests_due(p_now) order by moderator_id;
$$;
create function pg_temp.report(p_by text, p_type text, p_target uuid, p_at timestamptz)
returns void language sql as $$
  insert into public.reports (reporter_id, target_type, target_id, reason, created_at)
  values (pg_temp.u(p_by), p_type, p_target, 'Testing the summary', p_at);
$$;

update public.profiles set is_moderator = true
 where id in (pg_temp.u('mo'), pg_temp.u('kiri'), pg_temp.u('hana'), pg_temp.u('gone'));
update public.profiles set closed_at = '2026-12-10 09:00Z', delete_after = '2027-01-09 09:00Z'
 where id = pg_temp.u('gone');

-- The per-report email is gone ------------------------------------------------------------------
select hasnt_trigger('public', 'reports', 'reports_notify_moderators',
  'a new report no longer emails the moderators straight away');
select hasnt_function('private', 'notify_new_report', 'the per-report email function is gone');

-- Server only -------------------------------------------------------------------------------------
select tests.rls_enabled('private', 'report_digests');
select ok(
  not has_table_privilege('authenticated', 'private.report_digests', 'SELECT')
  and not has_table_privilege('anon', 'private.report_digests', 'SELECT')
  and not has_table_privilege('authenticated', 'private.report_digests', 'INSERT'),
  'client roles cannot read or write report_digests');
select ok(
  not has_function_privilege('authenticated', 'private.report_digest_slot(text, timestamptz)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.report_digest_slot(text, timestamptz)', 'EXECUTE'),
  'client roles cannot call report_digest_slot');
select ok(
  not has_function_privilege('authenticated', 'private.report_digests_due(timestamptz)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.report_digests_due(timestamptz)', 'EXECUTE'),
  'client roles cannot call report_digests_due');
select ok(
  not has_function_privilege('authenticated', 'private.send_report_digests(timestamptz)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.send_report_digests(timestamptz)', 'EXECUTE'),
  'client roles cannot call send_report_digests');
select is(
  (select prosecdef from pg_proc where oid = 'private.send_report_digests(timestamptz)'::regprocedure),
  true, 'send_report_digests is SECURITY DEFINER (it reads Vault)');
select is(
  (select schedule from cron.job where jobname = 'report-digests'), '*/15 * * * *',
  'the summary job runs every 15 minutes (half- and quarter-hour timezones too)');
select is(
  (select count(*)::int from cron.job
    where jobname = 'report-digests' and command like '%private.send_report_digests(now())%'), 1,
  'the job sends the summaries due now');

-- Slots: the latest local 08:00 or 18:00 ---------------------------------------------------------
select is(private.report_digest_slot('UTC', '2026-12-17 07:59Z'), '2026-12-16 18:00Z'::timestamptz,
  'UTC, 07:59: the slot is yesterday 18:00');
select is(private.report_digest_slot('UTC', '2026-12-17 08:00Z'), '2026-12-17 08:00Z'::timestamptz,
  'UTC, 08:00: the morning slot starts');
select is(private.report_digest_slot('UTC', '2026-12-17 18:30Z'), '2026-12-17 18:00Z'::timestamptz,
  'UTC, 18:30: the evening slot');
select is(private.report_digest_slot('Pacific/Kiritimati', '2026-12-16 18:30Z'),
  '2026-12-16 18:00Z'::timestamptz, 'UTC+14: 08:30 on the 17th local is the morning slot (18:00Z the day before)');
select is(private.report_digest_slot('Pacific/Honolulu', '2026-12-17 04:15Z'),
  '2026-12-17 04:00Z'::timestamptz, 'UTC-10: 18:15 on the 16th local is the evening slot (04:00Z the 17th)');
select is(private.report_digest_slot('America/New_York', '2026-03-08 12:05Z'),
  '2026-03-08 12:00Z'::timestamptz, 'DST change: 08:00 EDT on the day clocks go forward is 12:00Z');
select is(private.report_digest_slot('America/New_York', '2026-03-07 13:05Z'),
  '2026-03-07 13:00Z'::timestamptz, 'the day before, 08:00 EST is 13:00Z');
select is(private.report_digest_slot('Not/AZone', '2026-12-17 08:20Z'), '2026-12-17 08:00Z'::timestamptz,
  'an unknown timezone counts as UTC');

-- Quiet: no open reports, nobody is due ---------------------------------------------------------
select is((select count(*)::int from private.report_digests_due('2026-12-17 08:10Z')), 0,
  'no open reports: no summary for anyone');

-- One open report (a post, reported by two people: one thing) ----------------------------------
select pg_temp.report('nia', 'post', '00000000-0000-4000-8000-00000000f001', '2026-12-17 02:00Z');
select pg_temp.report('ole', 'post', '00000000-0000-4000-8000-00000000f001', '2026-12-17 03:00Z');

select results_eq($$ select pg_temp.due('2026-12-17 08:10Z') $$, $$ values (pg_temp.u('mo')) $$,
  'at 08:10Z only Mo (UTC) is due: not Kiri or Hana (not their slot), not the closed account, not a member');
select results_eq(
  $$ select timezone, open_things, new_things, oldest_open_at from private.report_digests_due('2026-12-17 08:10Z') $$,
  $$ values ('UTC'::text, 1, 1, '2026-12-17 02:00Z'::timestamptz) $$,
  'two people reporting the same post count as one thing, new, with its first report time');
select is((select count(*)::int from private.report_digests_due('2026-12-17 09:00Z')), 0,
  'after the first hour of the slot nothing is sent (the next slot takes over)');
select is((select count(*)::int from private.report_digests_due('2026-12-17 07:50Z')), 0,
  'before 08:00 nothing is sent');
select set_eq($$ select pg_temp.due('2026-12-17 18:10Z') $$,
  $$ values (pg_temp.u('mo')), (pg_temp.u('kiri')), (pg_temp.u('hana')) $$,
  'at 18:10Z: Mo''s evening, and the morning for Kiri (UTC+14, 08:10 on the 18th) and Hana (UTC-10, 08:10 on the 17th)');
select is((select count(*)::int from private.report_digests_due('2026-12-16 18:10Z')), 0,
  'reports made after the moment are not counted: nothing was open at 18:10Z the day before');

-- No Vault values: nothing queued, nothing marked ----------------------------------------------
create temp table q (n bigint);
insert into q select pg_temp.queued();
select is(private.send_report_digests('2026-12-17 08:10Z'), 0, 'without Vault values nothing is sent');
select is(pg_temp.queued(), (select n from q), 'without Vault values nothing is queued');
select is((select count(*)::int from private.report_digests), 0, 'without Vault values nobody is marked');

select vault.create_secret('http://notify.test/functions/v1/notify-report', 'notify_report_url');
select is(private.send_report_digests('2026-12-17 08:10Z'), 0, 'without the secret nothing is sent');

-- Both set: one call for everyone due, then marked ----------------------------------------------
select vault.create_secret('test-webhook-secret', 'notify_report_secret');
select is(private.send_report_digests('2026-12-17 08:10Z'), 1, 'one moderator is included');
select is(pg_temp.queued(), (select n from q) + 1, 'one call is queued');
select results_eq(
  $$ select method::text, url, timeout_milliseconds
       from net.http_request_queue order by id desc limit 1 $$,
  $$ values ('POST'::text, 'http://notify.test/functions/v1/notify-report'::text, 30000) $$,
  'the call is a POST to the address in Vault, waiting up to 30 s (cold starts)');
select is(
  (select convert_from(body, 'utf8')::jsonb from net.http_request_queue order by id desc limit 1),
  pg_catalog.jsonb_build_object('digests', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
    'moderator_id', pg_temp.u('mo'), 'timezone', 'UTC', 'open_things', 1, 'new_things', 1,
    'oldest_open_at', '2026-12-17T02:00:00+00:00'))),
  'the body carries counts only: no reason, text, names or addresses');
select is(
  (select headers ->> 'x-grow365-webhook-secret' from net.http_request_queue order by id desc limit 1),
  'test-webhook-secret', 'the call carries the shared secret header');
select is((select last_sent_at from private.report_digests where moderator_id = pg_temp.u('mo')),
  '2026-12-17 08:10Z'::timestamptz, 'Mo is marked as sent');

insert into q select pg_temp.queued();
select is(private.send_report_digests('2026-12-17 08:25Z'), 0, 'a second run in the same slot sends nothing');
select is(pg_temp.queued(), (select max(n) from q), 'and queues nothing');

-- The evening: one more thing reported; the first is still open ---------------------------------
select pg_temp.report('nia', 'user', pg_temp.u('ole'), '2026-12-17 12:00Z');
select results_eq(
  $$ select open_things, new_things, oldest_open_at from private.report_digests_due('2026-12-17 18:05Z')
      where moderator_id = pg_temp.u('mo') $$,
  $$ values (2, 1, '2026-12-17 02:00Z'::timestamptz) $$,
  'at 18:05 Mo hears of two open things, one new since the morning');
select is(private.send_report_digests('2026-12-17 18:05Z'), 3,
  'one call covers Mo''s evening summary and Kiri''s and Hana''s morning ones');

-- A new report on a thing already open counts it as new again -----------------------------------
select pg_temp.report('mo', 'post', '00000000-0000-4000-8000-00000000f001', '2026-12-18 05:00Z');
select results_eq(
  $$ select open_things, new_things from private.report_digests_due('2026-12-18 08:05Z')
      where moderator_id = pg_temp.u('mo') $$,
  $$ values (2, 1) $$,
  'a post reported again since the last summary is new again; the other one is not');

-- Everything decided: a quiet slot sends nothing ------------------------------------------------
delete from public.reports;
insert into q select pg_temp.queued();
select is(private.send_report_digests('2026-12-18 08:05Z'), 0, 'nothing open: no summary');
select is(pg_temp.queued(), (select max(n) from q), 'nothing open: nothing queued');

select * from finish();
rollback;
