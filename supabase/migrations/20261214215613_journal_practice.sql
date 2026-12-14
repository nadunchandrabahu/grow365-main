-- Task 6.1o: "I did it" in the journal (the human's request, 2026-12-15).
-- Every "I did it" the person saves, shared with groups or not, shows in their journal's Entries
-- with the notes they wrote, newest first, styled as its own kind. journal_feed lists both kinds:
-- one list, one cursor (created_at, id), an optional filter by kind, and one item by id (the
-- "I did it" page). An "I did it" also says which groups it's showing in: its posts that weren't
-- deleted, hidden or removed, in groups the person is still in. No new table: practice_reports
-- stays the one record of an "I did it", so the count, the groups and the journal always agree,
-- and deleting it from the journal (delete_practice) takes it off the count and out of every group.

create or replace function private.journal_feed(
  p_user uuid,
  p_id uuid,
  p_kind text,
  p_before_created_at timestamptz,
  p_before_id uuid,
  p_limit integer
)
returns table (
  kind text,
  id uuid,
  body text,
  study_id uuid,
  study_title text,
  study_date date,
  special_label text,
  created_at timestamptz,
  updated_at timestamptz,
  shared_groups jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  if p_kind is not null and p_kind not in ('note', 'practice') then
    raise exception 'INVALID_INPUT';
  end if;
  return query
    with items as (
      select 'note'::text as kind, j.id, j.body, j.study_id, j.created_at, j.updated_at
        from public.journal_entries j
       where j.user_id = p_user
         and (p_kind is null or p_kind = 'note')
         and (p_id is null or j.id = p_id)
      union all
      select 'practice'::text, r.id, r.note, r.study_id, r.created_at, r.created_at
        from public.practice_reports r
       where r.user_id = p_user
         and (p_kind is null or p_kind = 'practice')
         and (p_id is null or r.id = p_id)
    )
    select i.kind, i.id, i.body, i.study_id, s.title,
           -- The date the study was for when it was written or saved, in the person's day.
           case when s.id is null then null
                else coalesce(private.study_date_for(s.id, private.local_date(p_user, i.created_at)),
                              s.study_date)
           end,
           s.special_label,
           i.created_at, i.updated_at,
           case when i.kind = 'practice' then
             coalesce((
               select pg_catalog.jsonb_agg(
                        pg_catalog.jsonb_build_object('id', g.id, 'name', g.name)
                        order by g.name, g.id)
                 from public.group_posts p
                 join public.groups g on g.id = p.group_id
                where p.practice_id = i.id
                  and p.parent_id is null
                  and p.deleted_at is null
                  and p.hidden_at is null
                  and p.removed_at is null
                  and private.group_role(p.group_id, p_user) is not null
             ), '[]'::jsonb)
           end
      from items i
      left join public.studies s on s.id = i.study_id
     where p_before_created_at is null
        or (i.created_at, i.id) < (p_before_created_at,
                                   coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
     order by i.created_at desc, i.id desc
     limit greatest(1, least(coalesce(p_limit, 30), 100));
end;
$$;

revoke execute on function private.journal_feed(uuid, uuid, text, timestamptz, uuid, integer)
  from public, anon;
grant execute on function private.journal_feed(uuid, uuid, text, timestamptz, uuid, integer)
  to authenticated;

create or replace function public.journal_feed(
  p_id uuid default null,
  p_kind text default null,
  p_before_created_at timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 30
)
returns table (
  kind text,
  id uuid,
  body text,
  study_id uuid,
  study_title text,
  study_date date,
  special_label text,
  created_at timestamptz,
  updated_at timestamptz,
  shared_groups jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.journal_feed(
    (select auth.uid()), p_id, p_kind, p_before_created_at, p_before_id, p_limit);
$$;

revoke execute on function public.journal_feed(uuid, text, timestamptz, uuid, integer)
  from public, anon;
grant execute on function public.journal_feed(uuid, text, timestamptz, uuid, integer)
  to authenticated;
