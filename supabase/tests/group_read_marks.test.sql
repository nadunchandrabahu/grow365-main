-- The seam's dot is orange only for new posts (6.1y, the human's request, 2026-12-16; SPEC §8,
-- R15, §6): group_read_marks gives a member their own read mark for each tab of one group, or
-- their joining time on a tab they've never looked at. Nobody else's marks, nobody outside the
-- group, nothing signed out. Fixed times on 2026-11-18. Rolled back at the end.
begin;
select plan(14);

delete from vault.secrets where name in ('notify_group_post_url', 'notify_group_post_secret');

select tests.create_grow365_user('amy', 'Amy', 'UTC');
select tests.create_grow365_user('ben', 'Ben', 'UTC');
select tests.create_grow365_user('dan', 'Dan', 'UTC');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
grant execute on function pg_temp.u(text) to authenticated;
create temp table g (name text primary key, id uuid);
grant select on g to authenticated, anon;
create function pg_temp.gid(p_name text) returns uuid language sql stable as $$ select id from g where name = p_name $$;
grant execute on function pg_temp.gid(text) to authenticated, anon;

insert into g values ('g1', private.create_group(pg_temp.u('amy'), 'Marks Group', '', null, '2026-11-18 08:00Z'));
select private.join_group(pg_temp.u('ben'), pg_temp.gid('g1'), null, '2026-11-18 08:01Z');
-- The joining times as the server keeps them (create_group and join_group set them), noted here
-- so the checks signed in as Ben can read them.
create temp table j (name text primary key, at timestamptz);
insert into j select n, m.joined_at from unnest(array['amy', 'ben']) n
  join public.group_members m on m.group_id = pg_temp.gid('g1') and m.user_id = pg_temp.u(n);
grant select on j to authenticated;
create function pg_temp.joined(p_name text) returns timestamptz language sql stable as $$
  select at from j where name = p_name;
$$;
grant execute on function pg_temp.joined(text) to authenticated;

-- A member's own marks ----------------------------------------------------------------------------
select results_eq(
  $$ select tab, read_at from private.group_read_marks(pg_temp.u('ben'), pg_temp.gid('g1')) order by tab $$,
  $$ values ('discussion'::text, pg_temp.joined('ben')), ('prayer', pg_temp.joined('ben')), ('questions', pg_temp.joined('ben')) $$,
  'never looked: every tab reads from the joining time');
select private.mark_group_read(pg_temp.u('ben'), pg_temp.gid('g1'), 'discussion', '2026-11-18 10:00Z');
select results_eq(
  $$ select tab, read_at from private.group_read_marks(pg_temp.u('ben'), pg_temp.gid('g1')) order by tab $$,
  $$ values ('discussion'::text, '2026-11-18 10:00Z'::timestamptz), ('prayer', pg_temp.joined('ben')), ('questions', pg_temp.joined('ben')) $$,
  'looking at a tab moves its mark; the other tabs keep the joining time');
select private.mark_group_read(pg_temp.u('ben'), pg_temp.gid('g1'), 'discussion', '2026-11-18 11:30Z');
select is(
  (select read_at from private.group_read_marks(pg_temp.u('ben'), pg_temp.gid('g1')) where tab = 'discussion'),
  '2026-11-18 11:30Z'::timestamptz,
  'the latest look is the mark');
select results_eq(
  $$ select tab, read_at from private.group_read_marks(pg_temp.u('amy'), pg_temp.gid('g1')) order by tab $$,
  $$ values ('discussion'::text, pg_temp.joined('amy')), ('prayer', pg_temp.joined('amy')), ('questions', pg_temp.joined('amy')) $$,
  'another member''s marks are their own: Ben looking doesn''t move Amy''s');

-- Who may ask ---------------------------------------------------------------------------------------
select throws_ok($$ select * from private.group_read_marks(pg_temp.u('dan'), pg_temp.gid('g1')) $$,
  'P0001', 'NOT_MEMBER', 'someone not in the group is NOT_MEMBER');
select throws_ok($$ select * from private.group_read_marks(pg_temp.u('ben'), gen_random_uuid()) $$,
  'P0001', 'NOT_MEMBER', 'a missing group is NOT_MEMBER');

-- Through the app (public wrapper) ----------------------------------------------------------------
select tests.authenticate_as('ben');
select results_eq(
  $$ select tab, read_at from public.group_read_marks(pg_temp.gid('g1')) order by tab $$,
  $$ values ('discussion'::text, '2026-11-18 11:30Z'::timestamptz), ('prayer', pg_temp.joined('ben')), ('questions', pg_temp.joined('ben')) $$,
  'group_read_marks(): the caller''s own marks, one row per tab');
select throws_ok($$ select * from private.group_read_marks(pg_temp.u('amy'), pg_temp.gid('g1')) $$,
  'P0001', 'NOT_ALLOWED', 'nobody can read someone else''s marks');
select throws_ok($$ select * from public.group_reads $$, '42501', null,
  'the marks table itself stays closed');
select tests.clear_authentication();

select tests.authenticate_as('dan');
select throws_ok($$ select * from public.group_read_marks(pg_temp.gid('g1')) $$, 'P0001', 'NOT_MEMBER',
  'group_read_marks(): someone not in the group is refused');
select tests.clear_authentication();

set local role anon;
select throws_ok($$ select * from public.group_read_marks(pg_temp.gid('g1')) $$, '42501', null,
  'signed out: group_read_marks() is refused');
reset role;

-- Privileges -------------------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'private.group_read_marks(uuid, uuid)', 'execute'),
  'signed-out callers can''t run the private body');
select ok(has_function_privilege('authenticated', 'public.group_read_marks(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.group_read_marks(uuid)', 'execute'),
  'the wrapper is for signed-in callers only');
select is(
  (select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'group_read_marks'),
  false,
  'the wrapper is SECURITY INVOKER');

select * from finish();
rollback;
