-- Task 5.3: notification settings (SPEC §4 notification_prefs, R9).
--   - One row per user, written by the app as the person changes Profile → Notifications. No row
--     means the defaults: reminder off at 07:00, group messages and questions on.
--   - The daily reminder itself is a local notification on the phone; the row is what a second
--     phone (and, from task 5.4, the push sender) reads.
--   - RLS (SPEC §5): a user reads, creates and changes only their own row; nobody deletes rows
--     (account deletion removes them through the auth.users cascade, R10).

create table public.notification_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  daily_reminder_enabled boolean not null default false,
  -- Whole minutes in the phone's local time (the reminder follows the phone, not profiles.timezone).
  daily_reminder_time time not null default '07:00'
    check (extract(second from daily_reminder_time) = 0),
  group_messages boolean not null default true,
  group_questions boolean not null default true,
  updated_at timestamptz not null default now()
);

comment on table public.notification_prefs is
  'Per-user notification settings (R9). Missing row = defaults. Own row only (RLS).';

create trigger notification_prefs_set_updated_at
  before update on public.notification_prefs
  for each row execute function private.set_updated_at();

alter table public.notification_prefs enable row level security;

-- The app upserts its own row (insert … on conflict do update), so it needs insert and update on
-- the settings columns; updated_at is the trigger's and the default's alone. PostgREST's upsert
-- also sets user_id = excluded.user_id, so user_id needs update too; the update policy's
-- with check keeps the row on the caller (seen on the emulator, 2026-12-01: 42501 without it).
revoke all on table public.notification_prefs from anon, authenticated;
grant select on table public.notification_prefs to authenticated;
grant insert (user_id, daily_reminder_enabled, daily_reminder_time, group_messages, group_questions)
  on table public.notification_prefs to authenticated;
grant update (user_id, daily_reminder_enabled, daily_reminder_time, group_messages, group_questions)
  on table public.notification_prefs to authenticated;
grant all on table public.notification_prefs to service_role;

create policy "notification_prefs: users read their own"
  on public.notification_prefs
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "notification_prefs: users create their own"
  on public.notification_prefs
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "notification_prefs: users change their own"
  on public.notification_prefs
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
