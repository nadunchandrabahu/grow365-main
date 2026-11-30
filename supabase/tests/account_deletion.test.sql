-- Account deletion (SPEC R10, task 1.5). The Edge Function `delete-account` deletes the auth user;
-- every row that belongs to them must go with it. These checks read the catalog, so tables added
-- by later migrations are covered automatically:
-- - every foreign key to auth.users must cascade (or set null), otherwise deleting the user
--   either fails or leaves rows behind;
-- - after deleting a user, no row in public or private still points at them.
-- Groups (4.1): before the auth user is deleted, a trigger hands each group they own to its
-- longest-standing member, or deletes it if nobody else is in it (R10). Checked below.
-- Columns that hold a user id without a foreign key (reports.target_id) are not caught here.
begin;
select plan(21);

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
-- R10 names notification settings (task 5.3): erin has turned her reminder on.
insert into public.notification_prefs (user_id, daily_reminder_enabled, daily_reminder_time)
  values ((select id from deleted_user), true, '06:30');
select is((select count(*) from public.notification_prefs where user_id = (select id from deleted_user)), 1::bigint,
  'erin has notification settings before deletion');

select is((select count(*) from public.profiles where id = (select id from deleted_user)), 1::bigint,
  'erin has a profile before deletion');
-- R10 groups (task 4.1): erin owns "Handover" (hal joined before frank) and "Alone" (nobody
-- else), is a member of frank's "Frank's", and posted there; frank replied to her post.
select tests.create_grow365_user('hal', 'Hal', 'UTC');
create temp table grp (name text primary key, id uuid);
insert into grp values
  ('handover', private.create_group((select id from deleted_user), 'Handover', '', 'pass-word', '2026-11-18 08:00Z')),
  ('alone', private.create_group((select id from deleted_user), 'Alone', '', null, '2026-11-18 08:00Z')),
  ('franks', private.create_group(tests.get_supabase_uid('frank'), 'Frank''s', '', null, '2026-11-18 08:00Z'));
select private.join_group(tests.get_supabase_uid('frank'), (select id from grp where name = 'handover'), 'pass-word', '2026-11-18 09:00Z');
select private.join_group(tests.get_supabase_uid('hal'), (select id from grp where name = 'handover'), 'pass-word', '2026-11-18 08:30Z');
select private.join_group((select id from deleted_user), (select id from grp where name = 'franks'), null, '2026-11-18 08:05Z');
insert into grp values ('erin-post', private.create_group_post((select id from deleted_user), (select id from grp where name = 'franks'),
  'question', 'Erin asks', null, null, '2026-11-18 10:00Z'));
insert into grp values ('frank-reply', private.create_group_post(tests.get_supabase_uid('frank'), (select id from grp where name = 'franks'),
  'message', 'Frank answers', null, (select id from grp where name = 'erin-post'), '2026-11-18 10:05Z'));
insert into grp values ('frank-post', private.create_group_post(tests.get_supabase_uid('frank'), (select id from grp where name = 'franks'),
  'message', 'Frank''s own', null, null, '2026-11-18 10:10Z'));
select is((select count(*)::int from public.groups where owner_id = (select id from deleted_user)), 2,
  'erin owns two groups before deletion');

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
select is((select count(*) from public.notification_prefs where user_id = (select id from deleted_user)), 0::bigint,
  'erin''s notification settings are gone (R10)');
select is((select count(*) from public.profiles where id = tests.get_supabase_uid('frank')),
  1::bigint, 'other users are untouched');
select results_eq(
  $$ select g.owner_id, m.role, g.member_count, g.has_password
       from public.groups g join public.group_members m on m.group_id = g.id and m.user_id = g.owner_id
      where g.id = (select id from grp where name = 'handover') $$,
  $$ values (tests.get_supabase_uid('hal'), 'owner'::text, 2, true) $$,
  'R10 an owned group passes to its longest-standing member (hal), who is owner in both places');
select is((select count(*)::int from public.group_members where group_id = (select id from grp where name = 'handover')
             and role = 'owner'), 1, 'the handed-over group has exactly one owner');
select is((select count(*)::int from public.groups where id = (select id from grp where name = 'alone')), 0,
  'R10 an owned group with no other members is deleted');
select is((select member_count from public.groups where id = (select id from grp where name = 'franks')), 1,
  'R10 her membership elsewhere goes, and member_count follows');
select results_eq(
  $$ select id from public.group_posts where group_id = (select id from grp where name = 'franks') $$,
  $$ values ((select id from grp where name = 'frank-post')) $$,
  'R10 her posts go, with the replies to them; other posts stay');


select * from finish();
rollback;
