-- Task 3.1: bookmarks and journal entries (SPEC R2, R7, §4, §5, §6).
--
-- Reads and deletes go straight to the tables under owner-only RLS. Adding a bookmark, and
-- creating or re-linking a journal entry, needs "the study is accessible to the caller now" (R2),
-- which only the server decides (private.can_access_study isn't callable by users), so those
-- writes go through allowlisted private bodies with thin public wrappers (decided with the human,
-- 2026-11-29). Both tables are interactions: private.has_interaction now counts them.

-- 1. Tables --------------------------------------------------------------------------------
create table public.bookmarks (
  user_id uuid not null references auth.users (id) on delete cascade,
  study_id uuid not null references public.studies (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, study_id)
);
-- The primary key covers "my bookmarks"; this one serves the study's cascade.
create index bookmarks_study_id_idx on public.bookmarks (study_id);

alter table public.bookmarks enable row level security;
revoke all on table public.bookmarks from anon, authenticated;
grant select, delete on table public.bookmarks to authenticated;
grant all on table public.bookmarks to service_role;

create policy "bookmarks: users read their own"
  on public.bookmarks for select to authenticated
  using (user_id = (select auth.uid()));
create policy "bookmarks: users delete their own"
  on public.bookmarks for delete to authenticated
  using (user_id = (select auth.uid()));

-- R7: private to the author, up to 10,000 characters, never empty. A deleted study leaves the
-- writing in place and only clears the link.
create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  study_id uuid references public.studies (id) on delete set null,
  body text not null check (char_length(body) <= 10000 and body ~ '\S'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index journal_entries_user_created_idx on public.journal_entries (user_id, created_at desc);
-- has_interaction looks up (user, study); also serves the study's cascade.
create index journal_entries_user_study_idx on public.journal_entries (user_id, study_id)
  where study_id is not null;
create index journal_entries_study_id_idx on public.journal_entries (study_id)
  where study_id is not null;

alter table public.journal_entries enable row level security;
revoke all on table public.journal_entries from anon, authenticated;
grant select, delete on table public.journal_entries to authenticated;
grant all on table public.journal_entries to service_role;

create policy "journal_entries: users read their own"
  on public.journal_entries for select to authenticated
  using (user_id = (select auth.uid()));
create policy "journal_entries: users delete their own"
  on public.journal_entries for delete to authenticated
  using (user_id = (select auth.uid()));

-- 2. Interactions (R2): a bookmark or a journal entry linked to the study. 4.1 adds group posts.
create or replace function private.has_interaction(p_user uuid, p_study uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.bookmarks b
                  where b.user_id = p_user and b.study_id = p_study)
      or exists (select 1 from public.journal_entries j
                  where j.user_id = p_user and j.study_id = p_study);
$$;
revoke execute on function private.has_interaction(uuid, uuid) from public, anon, authenticated;

-- 3. RPC bodies (private, allowlisted) ------------------------------------------------------
-- Journal text: present (not just whitespace) and at most 10,000 characters.
create or replace function private.valid_journal_body(p_body text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_body is not null and char_length(p_body) <= 10000 and p_body ~ '\S';
$$;
revoke execute on function private.valid_journal_body(text) from public, anon, authenticated;

-- Bookmark a study the caller can access now. Bookmarking it again changes nothing.
create or replace function private.add_bookmark(p_user uuid, p_study uuid, p_now timestamptz)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  if not private.can_access_study(p_user, p_study, p_now) then
    raise exception 'STUDY_NOT_ACCESSIBLE';
  end if;
  insert into public.bookmarks (user_id, study_id, created_at)
  values (p_user, p_study, p_now)
  on conflict (user_id, study_id) do nothing;
end;
$$;

-- A new entry, optionally linked to a study the caller can access now. Returns its id.
create or replace function private.create_journal_entry(
  p_user uuid,
  p_body text,
  p_study uuid,
  p_now timestamptz
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.assert_caller(p_user);
  if not private.valid_journal_body(p_body) then
    raise exception 'INVALID_INPUT';
  end if;
  if p_study is not null and not private.can_access_study(p_user, p_study, p_now) then
    raise exception 'STUDY_NOT_ACCESSIBLE';
  end if;
  insert into public.journal_entries (user_id, study_id, body, created_at, updated_at)
  values (p_user, p_study, p_body, p_now, p_now)
  returning id into v_id;
  return v_id;
end;
$$;

-- Replace an entry's text and link. R7: entries stay editable at any time, so access is checked
-- only when the link moves to a different study; keeping or removing the link always works.
-- Someone else's entry is NOT_FOUND, so its existence doesn't leak.
create or replace function private.update_journal_entry(
  p_user uuid,
  p_entry uuid,
  p_body text,
  p_study uuid,
  p_now timestamptz
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_current_study uuid;
begin
  perform private.assert_caller(p_user);
  select j.study_id into v_current_study
    from public.journal_entries j
   where j.id = p_entry and j.user_id = p_user
     for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if not private.valid_journal_body(p_body) then
    raise exception 'INVALID_INPUT';
  end if;
  if p_study is not null
     and p_study is distinct from v_current_study
     and not private.can_access_study(p_user, p_study, p_now) then
    raise exception 'STUDY_NOT_ACCESSIBLE';
  end if;
  update public.journal_entries
     set body = p_body, study_id = p_study, updated_at = p_now
   where id = p_entry;
end;
$$;

revoke execute on function private.add_bookmark(uuid, uuid, timestamptz) from public, anon;
revoke execute on function private.create_journal_entry(uuid, text, uuid, timestamptz) from public, anon;
revoke execute on function private.update_journal_entry(uuid, uuid, text, uuid, timestamptz) from public, anon;
grant execute on function private.add_bookmark(uuid, uuid, timestamptz) to authenticated;
grant execute on function private.create_journal_entry(uuid, text, uuid, timestamptz) to authenticated;
grant execute on function private.update_journal_entry(uuid, uuid, text, uuid, timestamptz) to authenticated;

-- 4. Public wrappers (SECURITY INVOKER): the caller and the server's clock --------------------
create or replace function public.add_bookmark(p_study_id uuid)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  select private.add_bookmark((select auth.uid()), p_study_id, pg_catalog.now());
$$;

create or replace function public.create_journal_entry(p_body text, p_study_id uuid default null)
returns uuid
language sql
volatile
security invoker
set search_path = ''
as $$
  select private.create_journal_entry((select auth.uid()), p_body, p_study_id, pg_catalog.now());
$$;

create or replace function public.update_journal_entry(p_entry_id uuid, p_body text, p_study_id uuid)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  select private.update_journal_entry((select auth.uid()), p_entry_id, p_body, p_study_id, pg_catalog.now());
$$;

revoke execute on function public.add_bookmark(uuid) from public, anon;
revoke execute on function public.create_journal_entry(text, uuid) from public, anon;
revoke execute on function public.update_journal_entry(uuid, text, uuid) from public, anon;
grant execute on function public.add_bookmark(uuid) to authenticated;
grant execute on function public.create_journal_entry(text, uuid) to authenticated;
grant execute on function public.update_journal_entry(uuid, text, uuid) to authenticated;
