-- Replies go with their parent (SPEC §4 group_posts, R6; Phase 4 gate fix, 2026-11-30):
-- deleting or hiding a top-level post marks its replies the same way, so no client role can read
-- them through RLS (PostgREST or Realtime), and hiding settles open reports about those replies.
-- Bodies run as the server at T = 2026-11-18 13:30 UTC.
begin;
select plan(12);

select tests.create_grow365_user('olive', 'Olive', 'UTC');
select tests.create_grow365_user('mia', 'Mia', 'UTC');
select tests.create_grow365_user('vic', 'Vic', 'UTC');
select tests.create_grow365_user('mod', 'Mod', 'UTC');
update public.profiles set is_moderator = true where id = tests.get_supabase_uid('mod');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create temp table x (name text primary key, id uuid);
grant select on x to authenticated;
create function pg_temp.x(p_name text) returns uuid language sql stable as $$ select id from x where name = p_name $$;

insert into x values ('g', private.create_group(pg_temp.u('olive'), 'Psalms Group', '', null, '2026-11-18 08:00Z'));
select private.join_group(pg_temp.u('mia'), pg_temp.x('g'), null, '2026-11-18 08:01Z');
select private.join_group(pg_temp.u('vic'), pg_temp.x('g'), null, '2026-11-18 08:02Z');

insert into x values ('p', private.create_group_post(pg_temp.u('mia'), pg_temp.x('g'), 'question',
  'How do you pray through a psalm?', null, null, '2026-11-18 09:00Z'));
insert into x values ('p-r1', private.create_group_post(pg_temp.u('vic'), pg_temp.x('g'), 'message',
  'One line at a time.', null, pg_temp.x('p'), '2026-11-18 09:10Z'));
insert into x values ('p-r2', private.create_group_post(pg_temp.u('olive'), pg_temp.x('g'), 'message',
  'Out loud helps me.', null, pg_temp.x('p'), '2026-11-18 09:20Z'));
insert into x values ('q', private.create_group_post(pg_temp.u('mia'), pg_temp.x('g'), 'message',
  'Verse 4 stayed with me.', null, null, '2026-11-18 10:00Z'));
insert into x values ('q-r', private.create_group_post(pg_temp.u('vic'), pg_temp.x('g'), 'message',
  'Something unkind in reply.', null, pg_temp.x('q'), '2026-11-18 10:10Z'));
insert into x values ('rep', private.report_content(pg_temp.u('olive'), 'post', pg_temp.x('q-r'), 'Unkind', '2026-11-18 10:20Z'));

-- A reply deleted on its own keeps its own time when the parent goes later.
select private.delete_group_post(pg_temp.u('olive'), pg_temp.x('p-r2'), '2026-11-18 11:00Z');

-- Deleting a post takes its replies ------------------------------------------------------------
select lives_ok(
  $$ select private.delete_group_post(pg_temp.u('mia'), pg_temp.x('p'), '2026-11-18 13:30Z') $$,
  'the author deletes her question');
select results_eq(
  $$ select name, deleted_at from x join public.group_posts gp using (id)
      where name in ('p', 'p-r1', 'p-r2') order by name $$,
  $$ values ('p'::text, '2026-11-18 13:30Z'::timestamptz),
            ('p-r1', '2026-11-18 13:30Z'),
            ('p-r2', '2026-11-18 11:00Z') $$,
  'its replies are deleted with it; one already deleted keeps its own time');
select is(
  (select deleted_at from public.group_posts where id = pg_temp.x('q')), null,
  'another post and its reply are untouched');

select tests.authenticate_as('vic');
select is(
  (select count(*)::int from public.group_posts where id in (select id from x where name in ('p', 'p-r1', 'p-r2'))),
  0, 'members no longer read the deleted post or any of its replies (RLS, so Realtime too)');
select is(
  (select count(*)::int from public.group_posts where id in (select id from x where name in ('q', 'q-r'))),
  2, 'members still read the other post and its reply');
select tests.clear_authentication();
reset role;

-- Hiding a post hides its replies and settles their reports -----------------------------------
select lives_ok(
  $$ select private.hide_post(pg_temp.u('mod'), pg_temp.x('q'), '2026-11-18 14:00Z') $$,
  'a moderator hides the post');
select results_eq(
  $$ select name, hidden_at, hidden_by from x join public.group_posts gp using (id)
      where name in ('q', 'q-r') order by name $$,
  $$ values ('q'::text, '2026-11-18 14:00Z'::timestamptz, pg_temp.u('mod')),
            ('q-r', '2026-11-18 14:00Z', pg_temp.u('mod')) $$,
  'its reply is hidden with it, by the same moderator');
select results_eq(
  $$ select status, resolved_by from public.reports where id = pg_temp.x('rep') $$,
  $$ values ('actioned'::text, pg_temp.u('mod')) $$,
  'the open report about the reply is settled too');

select tests.authenticate_as('olive');
select is(
  (select count(*)::int from public.group_posts where id in (select id from x where name in ('q', 'q-r'))),
  0, 'members no longer read the hidden post or its reply');
select tests.clear_authentication();
reset role;

-- 6.1ab: its author still reads her own hidden post (the app shows the notice), not the reply.
select tests.authenticate_as('mia');
select results_eq(
  $$ select x.name from x join public.group_posts gp using (id) where x.name in ('q', 'q-r') $$,
  $$ values ('q'::text) $$,
  'the author reads only her own hidden post, not the hidden reply under it');
select tests.clear_authentication();
reset role;

-- A reply can't be added to a removed post --------------------------------------------------------
select throws_ok(
  $$ select private.create_group_post(pg_temp.u('vic'), pg_temp.x('g'), 'message', 'Late reply',
       null, pg_temp.x('q'), '2026-11-18 15:00Z') $$,
  'P0001', 'NOT_FOUND', 'replying to a hidden post is refused');
select throws_ok(
  $$ select private.create_group_post(pg_temp.u('vic'), pg_temp.x('g'), 'message', 'Late reply',
       null, pg_temp.x('p'), '2026-11-18 15:00Z') $$,
  'P0001', 'NOT_FOUND', 'replying to a deleted post is refused');

select * from finish();
rollback;
