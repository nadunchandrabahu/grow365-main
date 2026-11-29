-- Account deletion (SPEC R10, task 1.5). The Edge Function `delete-account` deletes the auth user;
-- every row that belongs to them must go with it. These checks read the catalog, so tables added
-- by later migrations are covered automatically:
-- - every foreign key to auth.users must cascade (or set null), otherwise deleting the user
--   either fails or leaves rows behind;
-- - after deleting a user, no row in public or private still points at them.
-- Columns that hold a user id without a foreign key (e.g. groups.owner_id, handed over in 4.1)
-- are not caught here: the task that adds one must extend delete-account and this file.
begin;
select plan(13);

-- Helper for this file only: rows in public/private that reference p_user through a foreign
-- key to auth.users.
create function pg_temp.rows_referencing_user(p_user uuid) returns bigint
language plpgsql as $$
declare
  fk record;
  found bigint;
  total bigint := 0;
begin
  for fk in
    select ns.nspname as schema_name, cl.relname as table_name, att.attname as column_name
      from pg_constraint con
      join pg_class cl on cl.oid = con.conrelid
      join pg_namespace ns on ns.oid = cl.relnamespace
      join pg_attribute att on att.attrelid = con.conrelid and att.attnum = con.conkey[1]
     where con.contype = 'f'
       and con.confrelid = 'auth.users'::regclass
       and ns.nspname in ('public', 'private')
  loop
    execute format('select count(*) from %I.%I where %I = $1',
                   fk.schema_name, fk.table_name, fk.column_name)
      into found using p_user;
    total := total + found;
  end loop;
  return total;
end;
$$;

-- Schema guards -------------------------------------------------------------------------------
select is_empty(
  $$ select format('%s.%s (%s)', ns.nspname, cl.relname, con.conname)
       from pg_constraint con
       join pg_class cl on cl.oid = con.conrelid
       join pg_namespace ns on ns.oid = cl.relnamespace
      where con.contype = 'f'
        and con.confrelid = 'auth.users'::regclass
        and ns.nspname in ('public', 'private')
        and con.confdeltype not in ('c', 'n') $$,
  'every foreign key to auth.users cascades or sets null, so deleting a user always works'
);
select ok(
  (select count(*) from pg_constraint con
     join pg_class cl on cl.oid = con.conrelid
     join pg_namespace ns on ns.oid = cl.relnamespace
    where con.contype = 'f' and con.confrelid = 'auth.users'::regclass
      and ns.nspname in ('public', 'private')) >= 1,
  'at least one table references auth.users, so the checks here are not vacuous'
);

-- Data ----------------------------------------------------------------------------------------
select tests.create_grow365_user('erin', 'Erin', 'Pacific/Kiritimati');
select tests.create_grow365_user('frank', 'Frank', 'Pacific/Honolulu');
create temp table deleted_user as select tests.get_supabase_uid('erin') as id;
grant select on deleted_user to authenticated, anon;

-- R10 names journal entries and bookmarks (task 3.1): give erin one of each. The seed has a study
-- for every date around today, and the real clock keeps it in her window.
select private.add_bookmark((select id from deleted_user),
  (select id from public.studies where study_date = current_date), now());
select private.create_journal_entry((select id from deleted_user), 'Private thoughts', null, now());

select is((select count(*) from public.profiles where id = (select id from deleted_user)), 1::bigint,
  'erin has a profile before deletion');
select is(
  (select count(*) from public.bookmarks where user_id = (select id from deleted_user))
  + (select count(*) from public.journal_entries where user_id = (select id from deleted_user)),
  2::bigint, 'erin has a bookmark and a journal entry before deletion');
select ok(pg_temp.rows_referencing_user((select id from deleted_user)) >= 1,
  'rows reference erin before deletion (the after-check below can fail)');

-- Nobody but the server can delete an account ------------------------------------------------
select tests.authenticate_as('frank');
select throws_ok(
  $$ delete from auth.users where id = (select id from deleted_user) $$,
  '42501', null, 'a signed-in user cannot delete accounts directly'
);
select tests.clear_authentication();
set local role anon;
select throws_ok(
  $$ delete from auth.users where id = (select id from deleted_user) $$,
  '42501', null, 'anon cannot delete accounts directly'
);
reset role;
select is((select count(*) from auth.users where id = (select id from deleted_user)), 1::bigint,
  'erin still exists after the refused attempts');

-- Deleting the auth user (what delete-account does through the Auth admin API) ---------------
select lives_ok(
  $$ delete from auth.users where id = (select id from deleted_user) $$,
  'the server can delete erin'
);
select is(pg_temp.rows_referencing_user((select id from deleted_user)), 0::bigint,
  'no row in public or private references erin after deletion');
select is((select count(*) from public.profiles where id = (select id from deleted_user)), 0::bigint,
  'erin''s profile is gone');
select is(
  (select count(*) from public.bookmarks where user_id = (select id from deleted_user))
  + (select count(*) from public.journal_entries where user_id = (select id from deleted_user)),
  0::bigint, 'erin''s bookmarks and journal entries are gone (R10)');
select is((select count(*) from public.profiles where id = tests.get_supabase_uid('frank')),
  1::bigint, 'other users are untouched');

select * from finish();
rollback;
