-- Schema-wide guarantees that every future migration must keep (SPEC §5, CLAUDE.md hard rules).
-- These run against whatever tables and functions exist, so new objects are checked
-- automatically.
--
-- Objects that belong to extensions are left out (pg_depend deptype 'e'): they are not ours,
-- and the CLI installs pgTAP into public while the tests run.
begin;
select plan(10);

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

-- The private schema is invisible to client roles.
select ok(
  not has_schema_privilege('anon', 'private', 'USAGE')
    and not has_schema_privilege('authenticated', 'private', 'USAGE'),
  'anon and authenticated have no access to the private schema'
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
