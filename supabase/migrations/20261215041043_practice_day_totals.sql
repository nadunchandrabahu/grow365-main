-- "Did its today" on Lou's updates (the human's request, 2026-12-15; SPEC R16, R13): how many
-- "Did it"s everyone has said on a day, kept as a running total that the app reads and watches
-- live (Realtime), so the number moves the moment anyone says "Did it" anywhere.
--
-- A "Did it" belongs to its sayer's own calendar day (private.local_date, the same day the
-- one-a-day rule uses), now stored on the row as practiced_on so the total can be taken back off
-- the right day when it is deleted (the journal's Delete, or the account going), whatever
-- happens to the person's time zone later. The totals are numbers per day only: nobody's name,
-- note or study.

-- 1. The day on each "Did it" -----------------------------------------------------------------
alter table public.practice_reports add column practiced_on date;
update public.practice_reports r
   set practiced_on = private.local_date(r.user_id, r.created_at);
alter table public.practice_reports alter column practiced_on set not null;

create or replace function private.set_practiced_on()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Always the sayer's own day at the moment it was said; a value sent in is ignored.
  new.practiced_on := private.local_date(new.user_id, new.created_at);
  return new;
end;
$$;
revoke execute on function private.set_practiced_on() from public, anon, authenticated;

create trigger practice_reports_set_day
  before insert on public.practice_reports
  for each row execute function private.set_practiced_on();

-- 2. The running totals --------------------------------------------------------------------------
create table public.practice_day_totals (
  day date primary key,
  total integer not null default 0 check (total >= 0),
  updated_at timestamptz not null default now()
);
comment on table public.practice_day_totals is
  'How many "Did it"s were said on each day (each sayer''s own date). Numbers only; kept by a trigger on practice_reports. Lou''s updates shows them (R16).';

alter table public.practice_day_totals enable row level security;
revoke all on public.practice_day_totals from public, anon, authenticated;
grant select on public.practice_day_totals to authenticated;
grant all on public.practice_day_totals to service_role;

-- Totals hold no one's data (a date and a number), so every signed-in account may read them.
create policy "practice_day_totals: signed-in users read them"
  on public.practice_day_totals for select to authenticated using (true);

create or replace function private.count_practice_day()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.practice_day_totals as t (day, total, updated_at)
      values (new.practiced_on, 1, pg_catalog.now())
      on conflict (day) do update
        set total = t.total + 1, updated_at = pg_catalog.now();
    return new;
  end if;
  update public.practice_day_totals t
     set total = greatest(t.total - 1, 0), updated_at = pg_catalog.now()
   where t.day = old.practiced_on;
  return old;
end;
$$;
revoke execute on function private.count_practice_day() from public, anon, authenticated;

create trigger practice_reports_count_day
  after insert or delete on public.practice_reports
  for each row execute function private.count_practice_day();

-- What was said before today's change.
insert into public.practice_day_totals (day, total)
  select r.practiced_on, pg_catalog.count(*)::integer
    from public.practice_reports r
   group by r.practiced_on;

-- Phones watch the totals change (postgres_changes; RLS above lets signed-in accounts see them).
alter publication supabase_realtime add table public.practice_day_totals;

-- 3. The last seven days, ending on the caller's today -----------------------------------------
create or replace function private.practice_totals(p_user uuid, p_now timestamptz)
returns table (day date, total integer, is_today boolean)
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
    select d::date, coalesce(t.total, 0), d::date = v_today
      from pg_catalog.generate_series(v_today - 6, v_today, interval '1 day') as d
      left join public.practice_day_totals t on t.day = d::date
     order by d;
end;
$$;
revoke execute on function private.practice_totals(uuid, timestamptz) from public, anon, authenticated;
grant execute on function private.practice_totals(uuid, timestamptz) to authenticated;

create or replace function public.practice_totals()
returns table (day date, total integer, is_today boolean)
language sql stable security invoker set search_path = ''
as $$ select * from private.practice_totals((select auth.uid()), pg_catalog.now()); $$;
revoke execute on function public.practice_totals() from public, anon;
grant execute on function public.practice_totals() to authenticated;
