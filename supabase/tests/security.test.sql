-- Schema-wide guarantees that every future migration must keep (SPEC §5, CLAUDE.md hard rules).
-- These run against whatever tables and functions exist, so new objects are checked
-- automatically.
--
-- Objects that belong to extensions are left out (pg_depend deptype 'e'): they are not ours,
-- and the CLI installs pgTAP into public while the tests run.
begin;
select plan(14);

-- RLS on every table in public. Views can't have RLS and are left out; they must be
-- security_invoker so the underlying tables' RLS applies (checked when the first view lands).
select is_empty(
  $$ select c.relname::text
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
        and c.relkind in ('r', 'p')
        and not c.relrowsecurity $$,
  'RLS is enabled on every table in public'
);

select ok(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')) >= 1,
  'public has at least one table, so the RLS check above is not vacuous'
);

-- The Basejump helper agrees for the one table so far.
select tests.rls_enabled('public', 'app_config');

-- Anon gets nothing anywhere except health().
select is_empty(
  $$ select c.relname::text
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
        and c.relkind in ('r', 'p', 'v', 'm', 'f')
        and has_table_privilege('anon', c.oid,
              'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') $$,
  'anon has no privileges on any table or view in public'
);

select is_empty(
  $$ select c.relname::text
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
        and case when c.relkind = 'S'
                 then has_sequence_privilege('anon', c.oid, 'USAGE, SELECT, UPDATE')
                 else false end $$,
  'anon has no privileges on any sequence in public'
);

select results_eq(
  $$ select p.proname::text collate "default"
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
        and has_function_privilege('anon', p.oid, 'EXECUTE')
      order by 1 $$,
  $$ values ('health'::text) $$,
  'anon can execute only health() in public'
);

-- RLS doesn't cover TRUNCATE, so signed-in users must never hold it.
select is_empty(
  $$ select c.relname::text
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
        and c.relkind in ('r', 'p')
        and has_table_privilege('authenticated', c.oid, 'TRUNCATE, REFERENCES, TRIGGER') $$,
  'authenticated has no TRUNCATE, REFERENCES or TRIGGER on any table in public'
);

-- The private schema (decided 2026-11-29, task 2.1). It is never exposed by the API. Public RPCs
-- are SECURITY INVOKER wrappers, so signed-in users need USAGE on private and EXECUTE on the
-- bodies the wrappers call, and on nothing else. Each allowlisted body refuses to run for anyone
-- but the caller (p_user must equal auth.uid(); tested in the area files). Anon gets nothing.
select ok(not has_schema_privilege('anon', 'private', 'USAGE'),
  'anon has no access to the private schema');
select is_empty(
  $$ select c.relname::text
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'private'
        and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
        and (has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
          or has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')) $$,
  'client roles have no privileges on any table, view or sequence in private'
);
select results_eq(
  $$ select p.proname::text collate "default"
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'private'
        and has_function_privilege('authenticated', p.oid, 'EXECUTE')
        and p.proname not in ('is_group_member', 'is_moderator', 'manages_group_folder', 'parent_author_blocked', 'post_shown', 'sees_member')
      order by 1 $$,
  $$ values ('accept_terms'::text), ('add_bookmark'), ('can_edit_group_details'), ('check_links'), ('close_account'), ('content_rules'), ('create_group'), ('create_group_post'), ('create_journal_entry'),
            ('delete_group'), ('delete_group_post'), ('delete_practice'), ('edit_group_post'), ('get_my_streak'), ('get_study'),
            ('group_members'), ('group_read_marks'), ('group_today'), ('group_unread_counts'), ('hide_post'), ('home_specials'), ('home_studies'), ('join_group'),
            ('journal_feed'), ('leave_group'), ('list_journal_entries'), ('list_open_reports'), ('mark_group_read'), ('mark_reports_seen'), ('my_blocked_people'), ('my_library'), ('my_longest_streak_days'), ('my_name_change_status'), ('my_reports'), ('my_streak_days'), ('practice_count'), ('practice_post_studies'), ('practice_status'), ('practice_totals'), ('prayer_counts'),
            ('record_practice'), ('record_study_view'), ('register_push_token'), ('remove_group_member'), ('report_content'), ('resolve_report'), ('restore_account'),
            ('set_group_admin'), ('set_group_image'), ('set_group_password'), ('set_prayed'), ('transfer_group_ownership'), ('update_group'), ('update_journal_entry') $$,
  'signed-in users can execute exactly the allowlisted RPC bodies in private'
);
-- Policy helpers (task 4.1): RLS on group_members and group_posts needs "is the caller a member"
-- without the table querying itself, and reports needs "is the caller a moderator". The
-- group-images bucket needs "does the caller run this group" (6.1c). group_members needs "may
-- the caller see this member's row" (6.1l: in Lou's updates only the posters and themselves).
-- They only ever answer about auth.uid() (sees_member's p_member is the row asked about).
-- post_shown (6.1aa) answers whether a post's author (and the author of the post it replies to)
-- has a closed account, which hiding their posts already shows. parent_author_blocked (6.1ab)
-- answers whether the caller blocked the author of the post a reply is under.
select results_eq(
  $$ select p.proname::text collate "default", pg_get_function_identity_arguments(p.oid)::text collate "default"
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'private'
        and has_function_privilege('authenticated', p.oid, 'EXECUTE')
        and p.proname in ('is_group_member', 'is_moderator', 'manages_group_folder', 'parent_author_blocked', 'post_shown', 'sees_member')
      order by 1 $$,
  $$ values ('is_group_member'::text, 'p_group uuid'::text), ('is_moderator', ''),
            ('manages_group_folder', 'p_folder text'), ('parent_author_blocked', 'p_parent uuid'),
            ('post_shown', 'p_author uuid, p_parent uuid'),
            ('sees_member', 'p_group uuid, p_member uuid') $$,
  'the only other private functions signed-in users can execute are the six policy helpers'
);
select is_empty(
  $$ select p.proname::text
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'private' and has_function_privilege('anon', p.oid, 'EXECUTE') $$,
  'anon can execute nothing in private'
);

-- SECURITY DEFINER functions live only in private.
select is_empty(
  $$ select p.proname::text
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
        and p.prosecdef $$,
  'no SECURITY DEFINER functions in public'
);

-- Every function we write in public or private pins an empty search_path.
select is_empty(
  $$ select n.nspname || '.' || p.proname
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private')
        and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
        and not coalesce(p.proconfig @> array['search_path=""'], false) $$,
  'every function in public and private sets search_path = '''''
);

select * from finish();
rollback;
