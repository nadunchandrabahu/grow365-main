-- "Did it" with no words (the human's request, 2026-12-15; SPEC R13): the note is optional.
-- record_practice saves a missing, empty or blank note as '' (the journal and every group it's
-- shared with get the same empty body); a written note keeps the 1,000-character limit. Only a
-- practice post may have an empty body; an edit still needs words. Rolled back at the end.
begin;
select plan(15);

delete from vault.secrets where name in ('notify_group_post_url', 'notify_group_post_secret');

select tests.create_grow365_user('olive', 'Olive', 'UTC');
select tests.create_grow365_user('mia', 'Mia', 'UTC');
select tests.create_grow365_user('nate', 'Nate', 'UTC');

delete from public.studies;
insert into public.studies (study_date, title, express_url) values
  ('2026-11-18', 'Today', 'https://new.express.adobe.com/webpage/o18');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create temp table st as select id, title from public.studies;
create function pg_temp.study(p_title text) returns uuid language sql stable as $$
  select id from st where title = p_title;
$$;
create temp table g (name text primary key, id uuid);
create temp table s (name text primary key, id uuid);
create function pg_temp.gid(p_name text) returns uuid language sql stable as $$ select id from g where name = p_name $$;
create function pg_temp.sid(p_name text) returns uuid language sql stable as $$ select id from s where name = p_name $$;

insert into g values ('psalms', private.create_group(pg_temp.u('olive'), 'Psalms Group', '', null, '2026-11-18 08:00Z'));
select private.join_group(pg_temp.u('mia'), pg_temp.gid('psalms'), null, '2026-11-18 08:01Z');
select private.join_group(pg_temp.u('nate'), pg_temp.gid('psalms'), null, '2026-11-18 08:02Z');

-- Saving with no words --------------------------------------------------------------------------
select lives_ok($$ insert into s select 'olive', practice_id from private.record_practice(pg_temp.u('olive'),
    pg_temp.study('Today'), null, array[pg_temp.gid('psalms')], '2026-11-18 13:30Z') $$,
  'a share with no note (null) is saved');
select is((select note from public.practice_reports where id = pg_temp.sid('olive')), '',
  '... with an empty note');
select results_eq(
  $$ select body from public.group_posts where practice_id = pg_temp.sid('olive') $$,
  $$ values (''::text) $$,
  '... and its group post has an empty body');
select is(private.practice_count(pg_temp.u('olive')), 1, 'a share with no words counts');

select lives_ok($$ insert into s select 'mia', practice_id from private.record_practice(pg_temp.u('mia'),
    pg_temp.study('Today'), E'  \n ', '{}', '2026-11-18 13:31Z') $$,
  'a blank note (only spaces) is saved too');
select is((select note from public.practice_reports where id = pg_temp.sid('mia')), '',
  '... as an empty note');
select lives_ok($$ insert into s select 'nate', practice_id from private.record_practice(pg_temp.u('nate'),
    pg_temp.study('Today'), '', '{}', '2026-11-18 13:32Z') $$,
  'an empty note is saved');

-- Written notes keep their rules ----------------------------------------------------------------
select throws_ok($$ select * from private.record_practice(pg_temp.u('olive'), pg_temp.study('Today'),
    repeat('x', 1001), '{}', '2026-11-19 13:33Z') $$,
  'P0001', 'INVALID_INPUT', 'a note over 1,000 characters is still refused');

-- The tables: only "nothing" or real words -----------------------------------------------------
select throws_ok($$ update public.practice_reports set note = '   ' where id = pg_temp.sid('olive') $$,
  '23514', null, 'a share''s note can''t be only spaces');
select throws_ok($$ insert into public.group_posts (group_id, author_id, kind, body)
    values (pg_temp.gid('psalms'), pg_temp.u('olive'), 'message', '') $$,
  '23514', null, 'a message still can''t be empty');
select throws_ok($$ update public.group_posts set body = '   ' where practice_id = pg_temp.sid('olive') $$,
  '23514', null, 'a practice post can be empty, not only spaces');

-- Adding words later --------------------------------------------------------------------------
select lives_ok($$ select private.edit_group_post(pg_temp.u('olive'),
    (select id from public.group_posts where practice_id = pg_temp.sid('olive')),
    'I called my sister.', '2026-11-18 13:35Z') $$,
  'words can be added to it within the edit window');
select is((select note from public.practice_reports where id = pg_temp.sid('olive')), 'I called my sister.',
  '... and the journal gets them too');
select throws_ok($$ select private.edit_group_post(pg_temp.u('olive'),
    (select id from public.group_posts where practice_id = pg_temp.sid('olive')),
    '', '2026-11-18 13:36Z') $$,
  'P0001', 'INVALID_INPUT', 'an edit still needs words (delete it instead)');

-- The journal -----------------------------------------------------------------------------------
select results_eq(
  $$ select kind, body from private.journal_feed(pg_temp.u('mia'), null, null, null, null, 30) $$,
  $$ values ('practice'::text, ''::text) $$,
  'the journal lists a share with no words, with an empty body');

select * from finish();
rollback;
