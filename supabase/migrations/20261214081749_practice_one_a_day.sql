-- 6.1h "I did it": one a day (the human's request and decisions, 2026-12-14; SPEC R13).
--
-- 1. record_practice refuses a second share on the person's local day (their profile's time zone,
--    private.local_date, as R1) with I_DID_IT_TODAY. Deleting that day's share frees the day (a
--    deleted share is gone from practice_reports). Shares made before this stay counted, several on
--    one day included. The 10-an-hour limit stays: since deleting frees the day, it still stops
--    delete-and-share-again from flooding a group with pushes.
-- 2. practice_status: the count, and whether today's is done, so the app can show "Done today" on
--    every "I did it" button.
--
-- The 20 seconds in the Practice section are in the app only (the server can't see the screen).

-- Whether the person kept a share on their local day at p_now. Shares are looked up from two
-- days back (no zone is more than a day from UTC), then compared on the local date.
create or replace function private.practice_done_today(p_user uuid, p_now timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.practice_reports r
     where r.user_id = p_user
       and r.created_at > p_now - interval '2 days'
       and r.created_at <= p_now + interval '2 days'
       and private.local_date(p_user, r.created_at) = private.local_date(p_user, p_now)
  );
$$;
revoke execute on function private.practice_done_today(uuid, timestamptz)
  from public, anon, authenticated;

-- As in 20261213060902_i_did_it.sql, plus I_DID_IT_TODAY. Errors: INVALID_INPUT (no study, a bad
-- note, no group list or too many), STUDY_NOT_ACCESSIBLE, NOT_MEMBER (any group they aren't in),
-- I_DID_IT_TODAY (a share kept on their local day), I_DID_IT_LIMIT (10 in the last hour, deleted
-- ones included), BLOCKED_CONTENT (the note).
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
  -- One share at a time per person, so two at once can't both pass the checks below.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('practice:' || p_user::text, 0));
  if private.practice_done_today(p_user, p_now) then
    raise exception 'I_DID_IT_TODAY';
  end if;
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

-- The person's count, and whether they have a share on their local day.
create or replace function private.practice_status(p_user uuid, p_now timestamptz)
returns table (practice_count integer, done_today boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  return query select private.practice_count(p_user), private.practice_done_today(p_user, p_now);
end;
$$;
revoke execute on function private.practice_status(uuid, timestamptz) from public, anon, authenticated;
grant execute on function private.practice_status(uuid, timestamptz) to authenticated;

create or replace function public.practice_status()
returns table (practice_count integer, done_today boolean)
language sql stable security invoker set search_path = ''
as $$ select * from private.practice_status((select auth.uid()), pg_catalog.now()); $$;
revoke execute on function public.practice_status() from public, anon;
grant execute on function public.practice_status() to authenticated;
