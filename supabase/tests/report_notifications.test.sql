-- Moderators hear about new reports (SPEC R6, §6; task 4.4): a new open report queues one call to
-- notify-report through pg_net, carrying only the report's id and the shared secret, to the
-- address kept in Vault. Without both Vault values nothing is queued. Rolled back at the end, so
-- the Vault changes below never last.
begin;
select plan(12);

delete from public.reports;
delete from vault.secrets where name in ('notify_report_url', 'notify_report_secret');

select tests.create_grow365_user('nia', 'Nia', 'UTC');
select tests.create_grow365_user('ole', 'Ole', 'UTC');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create function pg_temp.queued() returns bigint language sql stable as $$
  select count(*) from net.http_request_queue;
$$;
create temp table q (n bigint);
insert into q select pg_temp.queued();

-- The trigger and its function ---------------------------------------------------------------
select has_trigger('public', 'reports', 'reports_notify_moderators',
  'reports has the trigger that tells moderators');
select is(
  (select prosecdef from pg_proc where oid = 'private.notify_new_report()'::regprocedure),
  true, 'notify_new_report is SECURITY DEFINER (it reads Vault)');
select ok(
  not has_function_privilege('authenticated', 'private.notify_new_report()', 'EXECUTE')
  and not has_function_privilege('anon', 'private.notify_new_report()', 'EXECUTE'),
  'client roles cannot call notify_new_report');

-- No Vault values: reports still work, and nothing is sent -----------------------------------
select lives_ok(
  $$ select private.report_content(pg_temp.u('nia'), 'user', pg_temp.u('ole'), 'Rude', now()) $$,
  'a report is saved when notifications are not set up');
select is(pg_temp.queued(), (select n from q), 'without Vault values nothing is queued');

-- Only the address set: still nothing (both are needed) ---------------------------------------
select vault.create_secret('http://notify.test/functions/v1/notify-report', 'notify_report_url');
select private.report_content(pg_temp.u('ole'), 'user', pg_temp.u('nia'), 'Rude back', now());
select is(pg_temp.queued(), (select n from q), 'without the secret nothing is queued');

-- Both set: one call per new open report --------------------------------------------------------
select vault.create_secret('test-webhook-secret', 'notify_report_secret');
create temp table r (id uuid);
insert into r values (
  private.report_content(pg_temp.u('nia'), 'user', pg_temp.u('ole'), 'Rude again later', now()));
-- That report about Ole by Nia was already open, so the same report comes back: no new call.
select is(pg_temp.queued(), (select n from q), 'reporting the same thing again sends nothing new');

delete from public.reports;
insert into r values (
  private.report_content(pg_temp.u('nia'), 'user', pg_temp.u('ole'), 'Rude', now()));
select is(pg_temp.queued(), (select n from q) + 1, 'a new open report queues one call');

select results_eq(
  $$ select method::text, url, timeout_milliseconds
       from net.http_request_queue order by id desc limit 1 $$,
  $$ values ('POST'::text, 'http://notify.test/functions/v1/notify-report'::text, 30000) $$,
  'the call is a POST to the address in Vault, waiting up to 30 s (cold starts)');
select is(
  (select convert_from(body, 'utf8')::jsonb from net.http_request_queue order by id desc limit 1),
  pg_catalog.jsonb_build_object('report_id', (select id from public.reports where reason = 'Rude')),
  'the body carries only the report id (no reason, text or names)');
select is(
  (select headers ->> 'x-grow365-webhook-secret' from net.http_request_queue order by id desc limit 1),
  'test-webhook-secret', 'the call carries the shared secret header');

-- A report saved as already handled (the server only) sends nothing ---------------------------
insert into q values (pg_temp.queued());
insert into public.reports (reporter_id, target_type, target_id, reason, status, resolved_by, resolved_at)
values (pg_temp.u('ole'), 'user', pg_temp.u('nia'), 'Old', 'dismissed', pg_temp.u('nia'), now());
select is(pg_temp.queued(), (select max(n) from q), 'a report that is not open sends nothing');

select * from finish();
rollback;
