-- "Did it" with no words (the human's request, 2026-12-15; SPEC R13). The note on a share becomes
-- optional: record_practice saves a missing, empty or blank note as '' (the journal and every
-- group post of the share get the same empty body). A written note keeps the 1,000-character
-- limit. Only a practice post may have an empty body; editing a post (adding words later) still
-- needs words, through valid_practice_note as before.

-- 1. The share's note: empty, or real words ----------------------------------------------------
alter table public.practice_reports drop constraint practice_reports_note_check;
alter table public.practice_reports
  add constraint practice_reports_note_check
  check (note = '' or (char_length(note) <= 1000 and note ~ '\S'));

-- 2. A practice post may be empty; every other post keeps the R6 rule -------------------------
alter table public.group_posts drop constraint group_posts_body_check;
alter table public.group_posts
  add constraint group_posts_body_check check (
    (removed_at is null and char_length(body) <= 2000 and body ~ '\S')
    or (removed_at is null and kind = 'practice' and body = '')
    or (removed_at is not null and body = '')
  );

-- 3. Saving a share: the note is optional ------------------------------------------------------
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
  v_note text;
begin
  perform private.assert_caller(p_user);
  -- No words (null, empty or only spaces) is saved as ''; words keep the note rules.
  v_note := case when p_note is null or p_note !~ '\S' then '' else p_note end;
  if p_study is null or (v_note <> '' and not private.valid_practice_note(v_note))
     or p_groups is null or pg_catalog.array_position(p_groups, null) is not null then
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
  values (p_user, p_study, v_note, p_now)
  returning id into v_id;
  foreach v_group in array v_groups loop
    insert into public.group_posts (group_id, author_id, kind, study_id, body, practice_id, created_at)
    values (v_group, p_user, 'practice', p_study, v_note, v_id, p_now);
  end loop;
  if pg_catalog.cardinality(v_groups) > 0 then
    perform private.call_notify_group_post(pg_catalog.jsonb_build_object('practice_id', v_id));
  end if;
  return query select v_id, private.practice_count(p_user);
end;
$$;

revoke execute on function private.record_practice(uuid, uuid, text, uuid[], timestamptz)
  from public, anon, authenticated;
grant execute on function private.record_practice(uuid, uuid, text, uuid[], timestamptz)
  to authenticated;
