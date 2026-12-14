-- Studies repeat every year (6.1m, SPEC R1a; asked for by the human on 2026-12-15).
--
-- The Form still sends a study for a date. The study for a day is the published one for that
-- exact date, else the most recent earlier year's for the same day and month: the 365 studies come
-- back every year, and one sent for a later year replaces the earlier one from that year on.
-- 29 February has only its own study (the human will add one). Specials repeat the same way, with
-- their window round each year's day (a special sent for a later year with the same day, month and
-- label takes over from then).
--
-- A read now counts for the day the study was for (study_views.read_on), so reading a study again
-- a year later is a new read: the streak (R4) and a group's today (R5) count it, and last year's
-- read doesn't make this year's done. Reads made before this count for the study's own date.
--
-- 1. studies.month_day and its index.  2. Helpers: study_on, study_days, study_date_for,
-- study_open (replacing study_in_window).  3. study_views.read_on.  4. Everything that found a
-- study by its date: can_access_study, home_studies, home_specials, get_study, my_library,
-- list_journal_entries, practice_post_studies, group_today, streak, record_study_view.

-- 1. The day and month -----------------------------------------------------------------------------
alter table public.studies
  add column month_day smallint
    generated always as ((extract(month from study_date) * 100 + extract(day from study_date))::smallint)
    stored;
comment on column public.studies.month_day is
  'Month × 100 + day of study_date (1215 for 15 December): the study repeats on that day every year.';

create index studies_daily_month_day on public.studies (month_day, study_date desc)
  where special_label is null and is_published;

-- 2. Helpers (server only) -------------------------------------------------------------------------

-- The daily study for a day: the one published for that date, else the latest earlier year's for
-- the same day and month. Null when there is none (a day with no study).
create or replace function private.study_on(p_day date)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id
    from public.studies s
   where s.is_published
     and s.special_label is null
     and s.month_day = (extract(month from p_day) * 100 + extract(day from p_day))::smallint
     and s.study_date <= p_day
   order by s.study_date desc
   limit 1;
$$;

-- The days from p_from to p_to that a published study is for: its day and month in each year, from
-- its own date on, while no study sent for a later year has taken the day over.
create or replace function private.study_days(p_study uuid, p_from date, p_to date)
returns setof date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_date date;
  v_special text;
  v_md smallint;
  v_month integer;
  v_day integer;
  v_year integer;
  v_on date;
begin
  select s.study_date, s.special_label, s.month_day into v_date, v_special, v_md
    from public.studies s
   where s.id = p_study and s.is_published;
  if v_date is null or p_from is null or p_to is null then
    return;
  end if;
  v_month := v_md / 100;
  v_day := v_md % 100;
  for v_year in greatest(extract(year from p_from)::integer, extract(year from v_date)::integer)
                .. extract(year from p_to)::integer loop
    -- 29 February only in leap years.
    if v_month = 2 and v_day = 29
       and not (v_year % 4 = 0 and (v_year % 100 <> 0 or v_year % 400 = 0)) then
      continue;
    end if;
    v_on := make_date(v_year, v_month, v_day);
    if v_on < p_from or v_on > p_to or v_on < v_date then
      continue;
    end if;
    if v_special is null then
      if private.study_on(v_on) is distinct from p_study then
        continue;
      end if;
    elsif exists (select 1 from public.studies n
                   where n.is_published
                     and n.special_label is not null
                     and lower(n.special_label) = lower(v_special)
                     and n.month_day = v_md
                     and n.study_date > v_date
                     and n.study_date <= v_on) then
      continue;
    end if;
    return next v_on;
  end loop;
end;
$$;

-- The date a study is for, as of a day: its latest day up to tomorrow (a daily study) or up to the
-- window ahead (a special). Null for an unpublished study.
create or replace function private.study_date_for(p_study uuid, p_today date)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_date date;
  v_special text;
  v_reach integer;
begin
  select s.study_date, s.special_label into v_date, v_special
    from public.studies s
   where s.id = p_study and s.is_published;
  if v_date is null or p_today is null then
    return null;
  end if;
  v_reach := case when v_special is null then 1 else private.special_window_days() end;
  return (select max(d) from private.study_days(p_study, v_date, p_today + v_reach) d);
end;
$$;

-- R1 and R14 by the repeating dates: a daily study is open from the day before its day to the day
-- after; a special from special_window_days before to the same after.
create or replace function private.study_open(p_study uuid, p_today date)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_special text;
  v_reach integer;
  v_on date;
begin
  select s.special_label into v_special from public.studies s where s.id = p_study;
  v_reach := case when v_special is null then 1 else private.special_window_days() end;
  v_on := private.study_date_for(p_study, p_today);
  return v_on is not null and v_on >= p_today - v_reach;
end;
$$;

revoke execute on function private.study_on(date) from public, anon, authenticated;
revoke execute on function private.study_days(uuid, date, date) from public, anon, authenticated;
revoke execute on function private.study_date_for(uuid, date) from public, anon, authenticated;
revoke execute on function private.study_open(uuid, date) from public, anon, authenticated;

-- 3. A read per day the study was for ---------------------------------------------------------------
alter table public.study_views add column read_on date;
update public.study_views v
   set read_on = s.study_date
  from public.studies s
 where s.id = v.study_id;
alter table public.study_views alter column read_on set not null;
alter table public.study_views drop constraint study_views_pkey;
alter table public.study_views add primary key (user_id, study_id, read_on);
create index study_views_user_read_on_idx on public.study_views (user_id, read_on)
  where completed;
comment on column public.study_views.read_on is
  'The day the study was for when it was read (6.1m): a study read again a year later is a new row.';

-- 4. Everything that found a study by its date ------------------------------------------------------

create or replace function private.can_access_study(p_user uuid, p_study uuid, p_now timestamptz)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.studies s where s.id = p_study and s.is_published) then
    return false;
  end if;
  return private.access_decision(
    private.study_open(p_study, private.local_date(p_user, p_now)),
    private.has_interaction(p_user, p_study),
    private.paywall_enabled(),
    private.has_active_entitlement(p_user, p_now)
  );
end;
$$;

-- Yesterday's, today's and tomorrow's daily studies, each with the date it's for this time.
create or replace function private.home_studies(p_user uuid, p_now timestamptz)
returns table (
  id uuid,
  study_date date,
  relative_day integer,
  title text,
  cover_path text,
  express_url text,
  scripture_ref text,
  summary text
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
  v_today := private.local_date(p_user, p_now);
  return query
    select s.id, d.day, (d.day - v_today)::integer, s.title, s.cover_path,
           s.express_url, s.scripture_ref, s.summary
      from (select v_today + k as day from generate_series(-1, 1) k) d
      join public.studies s on s.id = private.study_on(d.day)
     order by d.day;
end;
$$;

-- Specials open now and the next one coming, by this year's (or next year's) day.
create or replace function private.home_specials(p_user uuid, p_now timestamptz)
returns table (
  id uuid,
  study_date date,
  special_label text,
  title text,
  cover_path text,
  scripture_ref text,
  summary text,
  opens_on date,
  closes_on date,
  is_open boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_days integer;
begin
  perform private.assert_caller(p_user);
  v_today := private.local_date(p_user, p_now);
  v_days := private.special_window_days();
  return query
    with specials as (
      select s.id as sid
        from public.studies s
       where s.is_published and s.special_label is not null
    ),
    open_now as (
      select sp.sid, o.day, true as open_flag
        from specials sp
       cross join lateral private.study_days(sp.sid, v_today - v_days, v_today + v_days) o(day)
    ),
    -- The next day of each, up to four years ahead (a special on 29 February).
    upcoming as (
      select sp.sid,
             (select min(o.day)
                from private.study_days(sp.sid, v_today + v_days + 1, v_today + v_days + 1462) o(day)) as day
        from specials sp
    ),
    next_one as (
      select u.sid, u.day, false as open_flag
        from upcoming u
       where u.day is not null
       order by u.day, u.sid
       limit 1
    ),
    both_kinds as (
      select * from open_now
      union all
      select * from next_one
    )
    select s.id, b.day, s.special_label, s.title, s.cover_path, s.scripture_ref,
           s.summary, b.day - v_days, b.day + v_days, b.open_flag
      from both_kinds b
      join public.studies s on s.id = b.sid
     order by b.open_flag desc, abs(b.day - v_today), b.day, s.id;
end;
$$;

create or replace function private.get_study(p_user uuid, p_study uuid, p_now timestamptz)
returns table (
  id uuid,
  study_date date,
  title text,
  cover_path text,
  express_url text,
  scripture_ref text,
  reader_mode text,
  special_label text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  if p_study is null or not private.can_access_study(p_user, p_study, p_now) then
    raise exception 'STUDY_NOT_ACCESSIBLE';
  end if;
  return query
    select s.id,
           coalesce(private.study_date_for(s.id, private.local_date(p_user, p_now)), s.study_date),
           s.title, s.cover_path, s.express_url, s.scripture_ref,
           coalesce(
             (select c.value #>> '{}' from public.app_config c where c.key = 'reader_mode'),
             'page'),
           s.special_label
      from public.studies s
     where s.id = p_study;
end;
$$;

create or replace function private.my_library(p_user uuid, p_now timestamptz)
returns table (
  study_id uuid,
  study_date date,
  title text,
  cover_path text,
  bookmarked boolean,
  journal_count integer,
  post_count integer,
  accessible boolean,
  special_label text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_paywall boolean;
  v_entitled boolean;
begin
  perform private.assert_caller(p_user);
  v_today := private.local_date(p_user, p_now);
  v_paywall := private.paywall_enabled();
  v_entitled := private.has_active_entitlement(p_user, p_now);
  return query
    with bookmarked as (
      select b.study_id as sid from public.bookmarks b where b.user_id = p_user
    ),
    journaled as (
      select j.study_id as sid, count(*)::integer as n
        from public.journal_entries j
       where j.user_id = p_user and j.study_id is not null
       group by j.study_id
    ),
    posted as (
      select p.study_id as sid, count(*)::integer as n
        from public.group_posts p
       where p.author_id = p_user and p.study_id is not null
         and p.deleted_at is null and p.hidden_at is null
       group by p.study_id
    ),
    mine as (
      select s.id as sid,
             coalesce(private.study_date_for(s.id, v_today), s.study_date) as day,
             s.title as t,
             s.cover_path as cover,
             s.special_label as label,
             exists (select 1 from bookmarked b where b.sid = s.id) as saved,
             coalesce(jd.n, 0) as journals,
             coalesce(pd.n, 0) as posts
        from public.studies s
        left join journaled jd on jd.sid = s.id
        left join posted pd on pd.sid = s.id
       where s.is_published
         and (jd.sid is not null
              or pd.sid is not null
              or exists (select 1 from bookmarked b where b.sid = s.id))
    )
    select m.sid, m.day, m.t, m.cover, m.saved, m.journals, m.posts,
           private.access_decision(private.study_open(m.sid, v_today), true, v_paywall, v_entitled),
           m.label
      from mine m
     order by m.day desc, m.label nulls first;
end;
$$;

create or replace function private.list_journal_entries(
  p_user uuid,
  p_entry uuid,
  p_before_created_at timestamptz,
  p_before_id uuid,
  p_limit integer
)
returns table (
  id uuid,
  body text,
  study_id uuid,
  study_title text,
  study_date date,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  return query
    select j.id, j.body, j.study_id, s.title,
           -- The date the study was for when the entry was written.
           case when s.id is null then null
                else coalesce(private.study_date_for(s.id, private.local_date(p_user, j.created_at)),
                              s.study_date)
           end,
           j.created_at, j.updated_at
      from public.journal_entries j
      left join public.studies s on s.id = j.study_id
     where j.user_id = p_user
       and (p_entry is null or j.id = p_entry)
       and (p_before_created_at is null
            or (j.created_at, j.id) < (p_before_created_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
     order by j.created_at desc, j.id desc
     limit greatest(1, least(coalesce(p_limit, 30), 100));
end;
$$;

create or replace function private.practice_post_studies(p_user uuid, p_posts uuid[])
returns table (post_id uuid, study_id uuid, study_date date, title text, special_label text)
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
    select p.id, s.id,
           -- The date the study was for when it was shared, in the sharer's day.
           coalesce(private.study_date_for(s.id, private.local_date(p.author_id, p.created_at)),
                    s.study_date),
           s.title, s.special_label
      from public.group_posts p
      join public.studies s on s.id = p.study_id
     where p.id = any (p_posts)
       and p.kind = 'practice'
       and p.parent_id is null
       and p.deleted_at is null
       and p.hidden_at is null
       and p.removed_at is null
       and private.group_role(p.group_id, p_user) is not null
       and not exists (select 1 from public.user_blocks b
                        where b.blocker_id = p_user and b.blocked_id = p.author_id);
end;
$$;

-- R5: today's daily study, and the members who finished the study for their own today.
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
  v_everyone boolean;
  v_study uuid;
begin
  perform private.assert_caller(p_user);
  if private.group_role(p_group, p_user) is null then
    raise exception 'NOT_MEMBER';
  end if;
  v_today := private.local_date(p_user, p_now);
  v_study := private.study_on(v_today);
  select g.everyone into v_everyone from public.groups g where g.id = p_group;
  return query
    with done as (
      select m.user_id, m.joined_at
        from public.group_members m
       where m.group_id = p_group
         and not v_everyone
         and exists (
           select 1
             from public.study_views v
             join public.studies s on s.id = v.study_id
            where v.user_id = m.user_id
              and v.completed
              and s.is_published
              and s.special_label is null
              and v.read_on = private.local_date(m.user_id, p_now))
    )
    select v_study,
           (select s.title from public.studies s where s.id = v_study),
           (select g.member_count from public.groups g where g.id = p_group),
           (select count(*)::integer from done),
           coalesce((select array_agg(d.user_id order by d.joined_at, d.user_id) from done d),
                    '{}'::uuid[]);
end;
$$;

-- R4: every day from the first daily study to today that has a study, and whether the person
-- finished the study for that day (a read with that read_on).
create or replace function private.streak(p_user uuid, p_now timestamptz)
returns table (current integer, longest integer, today_completed boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with today as (
    select private.local_date(p_user, p_now) as d
  ),
  first_day as (
    select min(s.study_date) as f
      from public.studies s
     where s.is_published and s.special_label is null
  ),
  days as (
    select g.day::date as study_date,
           exists (
             select 1 from public.study_views v
              where v.user_id = p_user
                and v.study_id = x.id
                and v.read_on = g.day::date
                and v.completed
           ) as done
      from today t, first_day fd,
           generate_series(fd.f::timestamp, t.d::timestamp, interval '1 day') g(day)
     cross join lateral (select private.study_on(g.day::date) as id) x
     where x.id is not null
  ),
  flags as (
    select coalesce((select d.done from days d, today t where d.study_date = t.d), false) as today_done
  ),
  anchor as (
    select case when f.today_done then t.d else t.d - 1 end as a from flags f, today t
  ),
  -- The latest missed day at or before the anchor ends the current run.
  last_miss as (
    select max(d.study_date) as m from days d, anchor a where d.study_date <= a.a and not d.done
  ),
  -- Gaps and islands: consecutive finished days share a group.
  runs as (
    select d.done,
           row_number() over (order by d.study_date)
             - row_number() over (partition by d.done order by d.study_date) as grp
      from days d
  )
  select
    (select count(*)::integer
       from days d, anchor a, last_miss l
      where d.done and d.study_date <= a.a and (l.m is null or d.study_date > l.m)),
    coalesce((select max(r.n)::integer
                from (select count(*) as n from runs where runs.done group by runs.grp) r), 0),
    f.today_done
  from flags f;
$$;

create or replace function private.record_study_view(
  p_user uuid,
  p_study uuid,
  p_seconds integer,
  p_now timestamptz
)
returns table (completed boolean, current_streak integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_add integer;
  v_min integer;
  v_day date;
  v_completed boolean;
begin
  perform private.assert_caller(p_user);
  if p_seconds is null or p_seconds < 1 then
    raise exception 'INVALID_INPUT';
  end if;
  if not private.can_access_study(p_user, p_study, p_now) then
    raise exception 'STUDY_NOT_ACCESSIBLE';
  end if;
  v_add := least(p_seconds, 60);
  v_min := coalesce(
    (select (c.value)::text::integer from public.app_config c where c.key = 'min_view_seconds'), 20);
  -- The day the study is for now (yesterday's read late still counts for yesterday).
  v_day := coalesce(
    private.study_date_for(p_study, private.local_date(p_user, p_now)),
    (select s.study_date from public.studies s where s.id = p_study));
  insert into public.study_views as v
    (user_id, study_id, read_on, first_viewed_at, last_viewed_at, total_seconds, completed, completed_at)
  values
    (p_user, p_study, v_day, p_now, p_now, v_add, v_add >= v_min,
     case when v_add >= v_min then p_now end)
  on conflict (user_id, study_id, read_on) do update
    set last_viewed_at = p_now,
        total_seconds = least(v.total_seconds + v_add, 7200),
        completed = v.completed or least(v.total_seconds + v_add, 7200) >= v_min,
        completed_at = coalesce(v.completed_at,
          case when least(v.total_seconds + v_add, 7200) >= v_min then p_now end)
  returning v.completed into v_completed;
  return query select v_completed, s.current from private.streak(p_user, p_now) s;
end;
$$;

-- study_open replaces it everywhere above.
drop function private.study_in_window(date, text, date);
