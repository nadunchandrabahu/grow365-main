-- Task 3.2: the Journal tab's list. Users can't read studies (RPC only), so the list of their own
-- entries comes with each linked study's title and date from here. Newest first, keyset paging
-- on (created_at, id) so entries written at the same instant are never skipped; p_entry returns
-- one entry for the editor. No clock: nothing here depends on the date.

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
    select j.id, j.body, j.study_id, s.title, s.study_date, j.created_at, j.updated_at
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

revoke execute on function private.list_journal_entries(uuid, uuid, timestamptz, uuid, integer) from public, anon;
grant execute on function private.list_journal_entries(uuid, uuid, timestamptz, uuid, integer) to authenticated;

create or replace function public.list_journal_entries(
  p_entry_id uuid default null,
  p_before_created_at timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 30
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
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.list_journal_entries(
    (select auth.uid()), p_entry_id, p_before_created_at, p_before_id, p_limit);
$$;

revoke execute on function public.list_journal_entries(uuid, timestamptz, uuid, integer) from public, anon;
grant execute on function public.list_journal_entries(uuid, timestamptz, uuid, integer) to authenticated;
