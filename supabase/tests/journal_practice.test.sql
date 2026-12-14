-- "I did it" in the journal (6.1o, SPEC R7, R13, §6; the human's request, 2026-12-15):
-- journal_feed lists the person's notes and "I did it"s together, newest first, with a filter by
-- kind, one item by id and a cursor; an "I did it" names the groups it's showing in (posts not
-- deleted, hidden or removed, in groups the person is still in). Only the caller's own items.
-- RPC bodies run as the server. Rolled back at the end.
begin;
select plan(26);

delete from vault.secrets where name in ('notify_group_post_url', 'notify_group_post_secret');

select tests.create_grow365_user('olive', 'Olive', 'UTC');
select tests.create_grow365_user('mia', 'Mia', 'UTC');
select tests.create_grow365_user('nate', 'Nate', 'UTC');

delete from public.studies;
insert into public.studies (study_date, title, express_url) values
  ('2026-11-18', 'Today', 'https://new.express.adobe.com/webpage/j18'),
  ('2026-11-19', 'Tomorrow', 'https://new.express.adobe.com/webpage/j19');
insert into public.studies (study_date, title, express_url, special_label) values
  ('2026-11-19', 'Thanks', 'https://new.express.adobe.com/webpage/jth', 'Thanksgiving');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create temp table st as select id, title from public.studies;
create function pg_temp.study(p_title text) returns uuid language sql stable as $$
  select id from st where title = p_title;
$$;
create temp table g (name text primary key, id uuid);
create temp table s (name text primary key, id uuid);
grant select on g, s to authenticated, anon;
create function pg_temp.gid(p_name text) returns uuid language sql stable as $$ select id from g where name = p_name $$;
create function pg_temp.sid(p_name text) returns uuid language sql stable as $$ select id from s where name = p_name $$;
grant execute on function pg_temp.gid(text) to authenticated;
grant execute on function pg_temp.sid(text) to authenticated;
create function pg_temp.feed(p_name text, p_kind text default null, p_limit integer default 30)
returns table (kind text, body text) language sql as $$
  select f.kind, f.body from private.journal_feed(pg_temp.u(p_name), null, p_kind, null, null, p_limit) f;
$$;

insert into g values ('psalms', private.create_group(pg_temp.u('olive'), 'Psalms Group', '', null, '2026-11-18 08:00Z'));
insert into g values ('other', private.create_group(pg_temp.u('nate'), 'Other Group', '', null, '2026-11-18 08:00Z'));
insert into g values ('nate', private.create_group(pg_temp.u('nate'), 'Nate Only', '', null, '2026-11-18 08:00Z'));
select private.join_group(pg_temp.u('olive'), pg_temp.gid('other'), null, '2026-11-18 08:01Z');
select private.join_group(pg_temp.u('mia'), pg_temp.gid('psalms'), null, '2026-11-18 08:02Z');

-- Olive: a note, an "I did it" shared with two groups, a private "I did it" the next day (on a
-- special), and a note with no study. Mia: one shared with Psalms Group.
insert into s values ('note-1', private.create_journal_entry(pg_temp.u('olive'), 'A first note.', pg_temp.study('Today'), '2026-11-18 09:00Z'));
insert into s select 'shared', practice_id from private.record_practice(pg_temp.u('olive'), pg_temp.study('Today'),
  'I called my sister and said sorry.', array[pg_temp.gid('psalms'), pg_temp.gid('other')], '2026-11-18 13:30Z');
insert into s select 'private', practice_id from private.record_practice(pg_temp.u('olive'), pg_temp.study('Thanks'),
  'I wrote three thank-you cards.', '{}', '2026-11-19 10:00Z');
insert into s values ('note-2', private.create_journal_entry(pg_temp.u('olive'), 'No study here.', null, '2026-11-19 12:00Z'));
insert into s select 'mia', practice_id from private.record_practice(pg_temp.u('mia'), pg_temp.study('Today'),
  'I listened first.', array[pg_temp.gid('psalms')], '2026-11-18 13:40Z');

-- One list --------------------------------------------------------------------------------------
select has_function('public', 'journal_feed', array['uuid', 'text', 'timestamp with time zone', 'uuid', 'integer'],
  'public.journal_feed exists');
select results_eq($$ select kind, body from pg_temp.feed('olive') $$,
  $$ values ('note'::text, 'No study here.'::text), ('practice', 'I wrote three thank-you cards.'),
            ('practice', 'I called my sister and said sorry.'), ('note', 'A first note.') $$,
  'notes and "I did it"s in one list, newest first');
select results_eq(
  $$ select study_id, study_title, study_date, special_label, created_at, updated_at
       from private.journal_feed(pg_temp.u('olive'), pg_temp.sid('shared'), null, null, null, 30) $$,
  $$ values (pg_temp.study('Today'), 'Today'::text, '2026-11-18'::date, null::text,
             '2026-11-18 13:30Z'::timestamptz, '2026-11-18 13:30Z'::timestamptz) $$,
  'an "I did it" has its study, the day it was for, and when it was saved');
select is(
  (select shared_groups from private.journal_feed(pg_temp.u('olive'), pg_temp.sid('shared'), null, null, null, 30)),
  jsonb_build_array(jsonb_build_object('id', pg_temp.gid('other'), 'name', 'Other Group'),
                    jsonb_build_object('id', pg_temp.gid('psalms'), 'name', 'Psalms Group')),
  'a shared "I did it" names its groups, by name');
select results_eq(
  $$ select study_title, study_date, special_label, shared_groups
       from private.journal_feed(pg_temp.u('olive'), pg_temp.sid('private'), null, null, null, 30) $$,
  $$ values ('Thanks'::text, '2026-11-19'::date, 'Thanksgiving'::text, '[]'::jsonb) $$,
  'a private "I did it" has no groups, and a special keeps its label');
select results_eq(
  $$ select kind, study_title, shared_groups is null
       from private.journal_feed(pg_temp.u('olive'), null, 'note', null, null, 30) $$,
  $$ values ('note'::text, null::text, true), ('note', 'Today', true) $$,
  'notes have no groups; a note with no study has no title');

-- Filters, one item, pages ------------------------------------------------------------------------
select results_eq($$ select body from pg_temp.feed('olive', 'practice') $$,
  $$ values ('I wrote three thank-you cards.'::text), ('I called my sister and said sorry.') $$,
  'the filter "practice" lists only "I did it"s');
select results_eq($$ select body from pg_temp.feed('olive', 'note') $$,
  $$ values ('No study here.'::text), ('A first note.') $$,
  'the filter "note" lists only notes');
select throws_ok($$ select * from pg_temp.feed('olive', 'bookmark') $$,
  'P0001', 'INVALID_INPUT', 'an unknown kind is refused');
select is((select count(*)::integer from private.journal_feed(pg_temp.u('olive'), pg_temp.sid('note-1'), null, null, null, 30)),
  1, 'one note by its id');
select is((select count(*)::integer from private.journal_feed(pg_temp.u('olive'), pg_temp.sid('shared'), 'note', null, null, 30)),
  0, 'an "I did it" id with the filter "note" returns nothing');
select is_empty($$ select * from private.journal_feed(pg_temp.u('olive'), pg_temp.sid('mia'), null, null, null, 30) $$,
  'someone else''s "I did it" id returns nothing');
select results_eq($$ select body from pg_temp.feed('olive', null, 2) $$,
  $$ values ('No study here.'::text), ('I wrote three thank-you cards.') $$,
  'a page of two');
select results_eq(
  $$ select f.body from private.journal_feed(pg_temp.u('olive'), null, null,
       '2026-11-19 10:00Z', pg_temp.sid('private'), 2) f $$,
  $$ values ('I called my sister and said sorry.'::text), ('A first note.') $$,
  'the next page starts after the cursor, across both kinds');
select results_eq($$ select kind, body from pg_temp.feed('mia') $$,
  $$ values ('practice'::text, 'I listened first.'::text) $$,
  'mia sees only her own');

-- Where it's showing --------------------------------------------------------------------------------
-- Olive (Psalms Group's owner) removes mia's share there: it no longer counts as showing.
select private.delete_group_post(pg_temp.u('olive'),
  (select id from public.group_posts where practice_id = pg_temp.sid('mia')), '2026-11-18 14:00Z');
select is((select shared_groups from private.journal_feed(pg_temp.u('mia'), pg_temp.sid('mia'), null, null, null, 30)),
  '[]'::jsonb, 'a share a group removed isn''t listed for that group');
select is(private.practice_count(pg_temp.u('mia')), 1, '... and it still counts (R13)');
-- Olive leaves Other Group: her "I did it" names only the groups she's still in.
select private.leave_group(pg_temp.u('olive'), pg_temp.gid('other'));
select is(
  (select shared_groups from private.journal_feed(pg_temp.u('olive'), pg_temp.sid('shared'), null, null, null, 30)),
  jsonb_build_array(jsonb_build_object('id', pg_temp.gid('psalms'), 'name', 'Psalms Group')),
  'a group the person left isn''t named');
-- Deleting the "I did it" takes it out of the journal too (delete_practice, R13).
select is(private.delete_practice(pg_temp.u('olive'), pg_temp.sid('shared'), '2026-11-19 13:00Z'), 1,
  'deleting an "I did it" takes it off the count');
select results_eq($$ select kind, body from pg_temp.feed('olive') $$,
  $$ values ('note'::text, 'No study here.'::text), ('practice', 'I wrote three thank-you cards.'), ('note', 'A first note.') $$,
  '... and out of the journal');

-- Who may call it -------------------------------------------------------------------------------------
select throws_ok($$ select * from private.journal_feed(null, null, null, null, null, 30) $$,
  'P0001', 'NOT_ALLOWED', 'a null user is refused');
select tests.authenticate_as('olive');
select results_eq($$ select kind, body from public.journal_feed() $$,
  $$ values ('note'::text, 'No study here.'::text), ('practice', 'I wrote three thank-you cards.'), ('note', 'A first note.') $$,
  'public.journal_feed returns the caller''s own notes and "I did it"s');
select is_empty($$ select * from public.journal_feed(pg_temp.sid('mia')) $$,
  'asking for someone else''s "I did it" returns nothing');
select throws_ok($$ select * from private.journal_feed(tests.get_supabase_uid('mia'), null, null, null, null, 30) $$,
  'P0001', 'NOT_ALLOWED', 'olive can''t list mia''s journal through the private body');
select tests.clear_authentication();

set local role anon;
select throws_ok($$ select * from public.journal_feed() $$, '42501', null, 'anon can''t list a journal');
select throws_ok($$ select * from private.journal_feed(gen_random_uuid(), null, null, null, null, 30) $$,
  '42501', null, 'anon can''t call the private body');
reset role;

select * from finish();
rollback;
