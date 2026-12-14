-- Special studies (6.1g, SPEC R14): extra studies for Christmas, Easter and other events. The
-- Form's "Special" answer arrives as studies.special_label (null for a daily study). A special
-- is open to everyone signed in from special_window_days (14) before its date to the same number
-- of days after, in their own local day. Outside that, R2 applies as for any study. Specials stay
-- out of the daily rules: Home's three days, the streak (R4) and the groups' today (R5).

-- 1. The column and its uniques ---------------------------------------------------------------
alter table public.studies
  add column special_label text
    check (special_label is null
           or (special_label = btrim(special_label)
               and char_length(special_label) between 1 and 30));

-- One daily study per date, as before; one special per date and label, so the Christmas special
-- and the daily study can share 25 December. ingest-study finds the row itself (it used the old
-- constraint for its upsert), so this ships with the matching ingest-study.
alter table public.studies drop constraint studies_study_date_key;
create unique index studies_daily_date on public.studies (study_date)
  where special_label is null;
create unique index studies_special_date_label on public.studies (study_date, lower(special_label))
  where special_label is not null;

-- 2. The window ----------------------------------------------------------------------------------
insert into public.app_config (key, value) values ('special_window_days', '14')
  on conflict (key) do nothing;

-- Days a special stays open either side of its date: app_config, kept between 0 and 60.
create or replace function private.special_window_days()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select least(greatest(coalesce(
    (select case when jsonb_typeof(c.value) = 'number' then (c.value #>> '{}')::numeric end
       from public.app_config c where c.key = 'special_window_days'),
    14)::integer, 0), 60);
$$;
revoke execute on function private.special_window_days() from public, anon, authenticated;

-- Is a study open by date to someone whose local today is p_today? Daily: R1's three days.
-- Special: R14's window around its date.
create or replace function private.study_in_window(p_date date, p_special text, p_today date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_date is null or p_today is null then false
    when p_special is null then p_date between p_today - 1 and p_today + 1
    else p_today between p_date - private.special_window_days()
                     and p_date + private.special_window_days()
  end;
$$;
revoke execute on function private.study_in_window(date, text, date) from public, anon, authenticated;

-- 3. Access (R1, R2, R14): the one place it's decided ------------------------------------------
create or replace function private.can_access_study(p_user uuid, p_study uuid, p_now timestamptz)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_date date;
  v_special text;
begin
  select s.study_date, s.special_label into v_date, v_special
    from public.studies s
   where s.id = p_study and s.is_published;
  if v_date is null then
    return false;
  end if;
  return private.access_decision(
    private.study_in_window(v_date, v_special, private.local_date(p_user, p_now)),
    private.has_interaction(p_user, p_study),
    private.paywall_enabled(),
    private.has_active_entitlement(p_user, p_now)
  );
end;
$$;
revoke execute on function private.can_access_study(uuid, uuid, timestamptz) from public, anon, authenticated;

-- 4. The daily rules leave specials out --------------------------------------------------------
-- Home's yesterday, today and tomorrow (same signature as 20261201045419; body adds the filter).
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
    select s.id, s.study_date, (s.study_date - v_today)::integer, s.title, s.cover_path,
           s.express_url, s.scripture_ref, s.summary
      from public.studies s
     where s.is_published
       and s.special_label is null
       and s.study_date between v_today - 1 and v_today + 1
     order by s.study_date;
end;
$$;

-- The streak (R4) counts daily studies only (same as 20261128225936, with the filter).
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
  -- Every published daily study date up to today, and whether the user completed its study.
  days as (
    select s.study_date,
           exists (
             select 1 from public.study_views v
              where v.user_id = p_user and v.study_id = s.id and v.completed
           ) as done
      from public.studies s, today t
     where s.is_published and s.special_label is null and s.study_date <= t.d
  ),
  flags as (
    select coalesce((select d.done from days d, today t where d.study_date = t.d), false) as today_done
  ),
  anchor as (
    select case when f.today_done then t.d else t.d - 1 end as a from flags f, today t
  ),
  -- The latest missed date at or before the anchor ends the current run.
  last_miss as (
    select max(d.study_date) as m from days d, anchor a where d.study_date <= a.a and not d.done
  ),
  -- Gaps and islands: consecutive completed dates share a group.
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
revoke execute on function private.streak(uuid, timestamptz) from public, anon, authenticated;

-- A group's today (R5): the daily study only (same as 20261129195138, with the filter).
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
begin
  perform private.assert_caller(p_user);
  if private.group_role(p_group, p_user) is null then
    raise exception 'NOT_MEMBER';
  end if;
  v_today := private.local_date(p_user, p_now);
  return query
    with done as (
      select m.user_id, m.joined_at
        from public.group_members m
       where m.group_id = p_group
         and exists (
           select 1
             from public.study_views v
             join public.studies s on s.id = v.study_id
            where v.user_id = m.user_id
              and v.completed
              and s.is_published
              and s.special_label is null
              and s.study_date = private.local_date(m.user_id, p_now))
    )
    select (select s.id from public.studies s
             where s.study_date = v_today and s.is_published and s.special_label is null),
           (select s.title from public.studies s
             where s.study_date = v_today and s.is_published and s.special_label is null),
           (select g.member_count from public.groups g where g.id = p_group),
           (select count(*)::integer from done),
           coalesce((select array_agg(d.user_id order by d.joined_at, d.user_id) from done d),
                    '{}'::uuid[]);
end;
$$;

-- 5. Home's specials (allowlisted body + wrapper) ---------------------------------------------
-- The specials open to the caller today, nearest date first (is_open), then the next one to
-- open, if any (is_open false), for the empty card's "Next: Easter, from 22 March". No page link:
-- the reader asks get_study, which checks access.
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
      select s.*, s.study_date - v_days as opens, s.study_date + v_days as closes
        from public.studies s
       where s.is_published and s.special_label is not null
    ),
    open_now as (
      select sp.*, true as open_flag
        from specials sp
       where v_today between sp.opens and sp.closes
    ),
    next_one as (
      select sp.*, false as open_flag
        from specials sp
       where sp.opens > v_today
       order by sp.opens, sp.study_date, sp.id
       limit 1
    ),
    both_kinds as (
      select * from open_now
      union all
      select * from next_one
    )
    select b.id, b.study_date, b.special_label, b.title, b.cover_path, b.scripture_ref,
           b.summary, b.opens, b.closes, b.open_flag
      from both_kinds b
     order by b.open_flag desc, abs(b.study_date - v_today), b.study_date, b.id;
end;
$$;
revoke execute on function private.home_specials(uuid, timestamptz) from public, anon, authenticated;
grant execute on function private.home_specials(uuid, timestamptz) to authenticated;

create or replace function public.home_specials()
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
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.home_specials((select auth.uid()), pg_catalog.now());
$$;
revoke execute on function public.home_specials() from public, anon;
grant execute on function public.home_specials() to authenticated;

-- 6. The label where a study is named ----------------------------------------------------------
-- A new result column needs drop + create; bodies, checks and grants are otherwise unchanged.

-- get_study (20261128220607) + special_label, last.
drop function public.get_study(uuid);
drop function private.get_study(uuid, uuid, timestamptz);

create function private.get_study(p_user uuid, p_study uuid, p_now timestamptz)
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
    select s.id, s.study_date, s.title, s.cover_path, s.express_url, s.scripture_ref,
           coalesce(
             (select c.value #>> '{}' from public.app_config c where c.key = 'reader_mode'),
             'page'),
           s.special_label
      from public.studies s
     where s.id = p_study;
end;
$$;
revoke execute on function private.get_study(uuid, uuid, timestamptz) from public, anon;
grant execute on function private.get_study(uuid, uuid, timestamptz) to authenticated;

create function public.get_study(p_study_id uuid)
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
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.get_study((select auth.uid()), p_study_id, pg_catalog.now());
$$;
revoke execute on function public.get_study(uuid) from public, anon;
grant execute on function public.get_study(uuid) to authenticated;

-- my_library (20261129195142) + special_label, last; `accessible` uses the study's own window.
drop function public.my_library();
drop function private.my_library(uuid, timestamptz);

create function private.my_library(p_user uuid, p_now timestamptz)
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
      select b.study_id from public.bookmarks b where b.user_id = p_user
    ),
    journaled as (
      select j.study_id, count(*)::integer as n
        from public.journal_entries j
       where j.user_id = p_user and j.study_id is not null
       group by j.study_id
    ),
    posted as (
      select p.study_id, count(*)::integer as n
        from public.group_posts p
       where p.author_id = p_user and p.study_id is not null
         and p.deleted_at is null and p.hidden_at is null
       group by p.study_id
    )
    select s.id,
           s.study_date,
           s.title,
           s.cover_path,
           exists (select 1 from bookmarked b where b.study_id = s.id),
           coalesce(jd.n, 0),
           coalesce(pd.n, 0),
           private.access_decision(
             private.study_in_window(s.study_date, s.special_label, v_today),
             true,
             v_paywall,
             v_entitled),
           s.special_label
      from public.studies s
      left join journaled jd on jd.study_id = s.id
      left join posted pd on pd.study_id = s.id
     where s.is_published
       and (jd.study_id is not null
            or pd.study_id is not null
            or exists (select 1 from bookmarked b where b.study_id = s.id))
     order by s.study_date desc, s.special_label nulls first;
end;
$$;
revoke execute on function private.my_library(uuid, timestamptz) from public, anon;
grant execute on function private.my_library(uuid, timestamptz) to authenticated;

create function public.my_library()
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
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.my_library((select auth.uid()), pg_catalog.now());
$$;
revoke execute on function public.my_library() from public, anon;
grant execute on function public.my_library() to authenticated;

-- practice_post_studies (20261213114335) + special_label, last.
drop function public.practice_post_studies(uuid[]);
drop function private.practice_post_studies(uuid, uuid[]);

create function private.practice_post_studies(p_user uuid, p_posts uuid[])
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
    select p.id, s.id, s.study_date, s.title, s.special_label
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
revoke execute on function private.practice_post_studies(uuid, uuid[])
  from public, anon, authenticated;
grant execute on function private.practice_post_studies(uuid, uuid[]) to authenticated;

create function public.practice_post_studies(p_post_ids uuid[])
returns table (post_id uuid, study_id uuid, study_date date, title text, special_label text)
language sql stable security invoker set search_path = ''
as $$ select * from private.practice_post_studies((select auth.uid()), p_post_ids); $$;
revoke execute on function public.practice_post_studies(uuid[]) from public, anon;
grant execute on function public.practice_post_studies(uuid[]) to authenticated;
