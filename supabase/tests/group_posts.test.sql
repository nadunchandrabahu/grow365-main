-- Group posts (SPEC R6, §5, §6, §10.4; task 4.1): writing, replies, blocked terms, the
-- 15-minute edit window, soft delete, and who reads what (members only; blocks; deleted and
-- hidden posts). Posts are read under RLS (Realtime uses the same policy) and written only
-- through RPC bodies, which run as the server at T = 2026-11-18 13:30 UTC.
begin;
select plan(78);

delete from public.studies;
insert into public.studies (study_date, title, express_url) values
  ('2026-11-10', 'Old', 'https://new.express.adobe.com/webpage/p10'),
  ('2026-11-18', 'Today', 'https://new.express.adobe.com/webpage/p18');
create temp table ids as
  select (select id from public.studies where study_date = '2026-11-10') as s10,
         (select id from public.studies where study_date = '2026-11-18') as s18;
grant select on ids to authenticated, anon;

select tests.create_grow365_user('olive', 'Olive', 'UTC');
select tests.create_grow365_user('mia', 'Mia', 'UTC');
select tests.create_grow365_user('vic', 'Vic', 'UTC');
select tests.create_grow365_user('nate', 'Nate', 'UTC');
select tests.create_grow365_user('mod', 'Mod', 'UTC');
update public.profiles set is_moderator = true where id = tests.get_supabase_uid('mod');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create temp table g (name text primary key, id uuid);
create temp table p (name text primary key, id uuid);
grant select, insert on g, p to authenticated, anon;
create function pg_temp.gid(p_name text) returns uuid language sql stable as $$ select id from g where name = p_name $$;
create function pg_temp.pid(p_name text) returns uuid language sql stable as $$ select id from p where name = p_name $$;

insert into g values ('g1', private.create_group(pg_temp.u('olive'), 'Psalms Group', '', null, '2026-11-18 08:00Z'));
insert into g values ('g2', private.create_group(pg_temp.u('nate'), 'Other Group', '', null, '2026-11-18 08:00Z'));
select private.join_group(pg_temp.u('mia'), pg_temp.gid('g1'), null, '2026-11-18 08:01Z');
select private.join_group(pg_temp.u('vic'), pg_temp.gid('g1'), null, '2026-11-18 08:02Z');
insert into public.blocked_terms (term) values ('darn'), ('fiddle sticks'), ('c.s');

-- Writing (10.4) ----------------------------------------------------------------------------
insert into p values ('mia-msg', private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'message',
  'Psalm 1 stood out to me today.', (select s18 from ids), null, '2026-11-18 13:30Z'));
select results_eq(
  $$ select group_id, author_id, kind, study_id, parent_id, body, created_at, edited_at, deleted_at, hidden_at
       from public.group_posts where id = pg_temp.pid('mia-msg') $$,
  $$ values (pg_temp.gid('g1'), pg_temp.u('mia'), 'message'::text, (select s18 from ids), null::uuid,
             'Psalm 1 stood out to me today.'::text, '2026-11-18 13:30Z'::timestamptz, null::timestamptz, null::timestamptz, null::timestamptz) $$,
  '10.4 member posts a message → allowed, linked to today''s study');
insert into p values ('vic-q', private.create_group_post(pg_temp.u('vic'), pg_temp.gid('g1'), 'question',
  'What does "meditate" mean here?', null, null, '2026-11-18 13:31Z'));
insert into p values ('olive-msg', private.create_group_post(pg_temp.u('olive'), pg_temp.gid('g1'), 'message',
  'Welcome, everyone.', null, null, '2026-11-18 13:32Z'));
insert into p values ('vic-msg', private.create_group_post(pg_temp.u('vic'), pg_temp.gid('g1'), 'message',
  'Morning all.', null, null, '2026-11-18 13:33Z'));
insert into p values ('nate-g2', private.create_group_post(pg_temp.u('nate'), pg_temp.gid('g2'), 'message',
  'Hello from g2.', null, null, '2026-11-18 13:33Z'));
select is((select kind from public.group_posts where id = pg_temp.pid('vic-q')), 'question', 'a member asks a question');

select throws_ok($$ select private.create_group_post(pg_temp.u('nate'), pg_temp.gid('g1'), 'message', 'Let me in', null, null, '2026-11-18 13:34Z') $$,
  'P0001', 'NOT_MEMBER', '10.4 non-member inserts a post → rejected');
select throws_ok($$ select private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'message', 'Well, DARN it.', null, null, '2026-11-18 13:34Z') $$,
  'P0001', 'BLOCKED_CONTENT', '10.4 post containing a blocked term → BLOCKED_CONTENT (any case, next to punctuation)');
select throws_ok($$ select private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'message', 'oh Fiddle Sticks!', null, null, '2026-11-18 13:34Z') $$,
  'P0001', 'BLOCKED_CONTENT', 'a blocked phrase is matched as a whole');
select lives_ok($$ insert into p values ('mia-darning', private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'message', 'Darning socks while I read.', null, null, '2026-11-18 13:35Z')) $$,
  'a blocked term inside a longer word is allowed (whole words only)');
select lives_ok($$ select private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'message', 'Grandarn is a made-up place.', null, null, '2026-11-18 13:35Z') $$,
  'a blocked term at the end of a longer word is allowed too');
select lives_ok($$ insert into p values ('mia-cxs', private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'message', 'cxs is not c-dot-s', null, null, '2026-11-18 13:35Z')) $$,
  'regex characters in a term are literal ("c.s" doesn''t match "cxs")');
select throws_ok($$ select private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'message', 'I read C.S. Lewis', null, null, '2026-11-18 13:35Z') $$,
  'P0001', 'BLOCKED_CONTENT', 'and match themselves ("c.s")');
select throws_ok($$ select private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'message', 'Look at this', (select s10 from ids), null, '2026-11-18 13:35Z') $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', '10.4 member links a post to an inaccessible study → rejected');
select throws_ok($$ select private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'message', 'Missing study', gen_random_uuid(), null, '2026-11-18 13:35Z') $$,
  'P0001', 'STUDY_NOT_ACCESSIBLE', 'a link to a missing study is rejected');
select throws_ok($$ select private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'poll', 'Vote', null, null, '2026-11-18 13:35Z') $$,
  'P0001', 'INVALID_INPUT', 'only messages and questions');
select throws_ok($$ select private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), null, 'No kind', null, null, '2026-11-18 13:35Z') $$,
  'P0001', 'INVALID_INPUT', 'a missing kind is refused');
select throws_ok($$ select private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'message', E'  \n ', null, null, '2026-11-18 13:35Z') $$,
  'P0001', 'INVALID_INPUT', 'a blank post is refused');
select throws_ok($$ select private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'message', null, null, null, '2026-11-18 13:35Z') $$,
  'P0001', 'INVALID_INPUT', 'a missing body is refused');
select throws_ok($$ select private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'message', repeat('w', 2001), null, null, '2026-11-18 13:35Z') $$,
  'P0001', 'INVALID_INPUT', 'a 2,001-character post is refused');
select lives_ok($$ select private.create_group_post(pg_temp.u('mia'), pg_temp.gid('g1'), 'message', repeat('w', 2000), null, null, '2026-11-18 13:35Z') $$,
  'a 2,000-character post is fine');
select throws_ok($$ select private.create_group_post(null, pg_temp.gid('g1'), 'message', 'Who?', null, null, '2026-11-18 13:35Z') $$,
  'P0001', 'NOT_ALLOWED', 'a null user is refused');

-- Replies: one level deep, same group
insert into p values ('olive-reply', private.create_group_post(pg_temp.u('olive'), pg_temp.gid('g1'), 'message',
  'It means to think it over.', null, pg_temp.pid('vic-q'), '2026-11-18 13:36Z'));
select is((select parent_id from public.group_posts where id = pg_temp.pid('olive-reply')), pg_temp.pid('vic-q'),
  'a member replies to a question');
select throws_ok($$ select private.create_group_post(pg_temp.u('vic'), pg_temp.gid('g1'), 'message', 'Thanks!', null, pg_temp.pid('olive-reply'), '2026-11-18 13:37Z') $$,
  'P0001', 'INVALID_INPUT', 'a reply to a reply is refused (one level deep)');
select throws_ok($$ select private.create_group_post(pg_temp.u('nate'), pg_temp.gid('g2'), 'message', 'Cross-post', null, pg_temp.pid('vic-q'), '2026-11-18 13:37Z') $$,
  'P0001', 'NOT_FOUND', 'a reply to a post in another group is refused');
select throws_ok($$ select private.create_group_post(pg_temp.u('vic'), pg_temp.gid('g1'), 'message', 'Hello?', null, gen_random_uuid(), '2026-11-18 13:37Z') $$,
  'P0001', 'NOT_FOUND', 'a reply to a missing post is refused');

-- Clients: no direct writes, the wrappers, anon ---------------------------------------------
select tests.authenticate_as('mia');
select throws_ok($$ insert into public.group_posts (group_id, author_id, kind, body) values ((select id from g where name = 'g1'), (select auth.uid()), 'message', 'Direct') $$,
  '42501', null, 'a post can''t be inserted directly');
select throws_ok($$ update public.group_posts set body = 'Changed' where id = (select id from p where name = 'mia-msg') $$,
  '42501', null, 'a post can''t be updated directly');
select throws_ok($$ delete from public.group_posts where id = (select id from p where name = 'mia-msg') $$,
  '42501', null, 'a post can''t be deleted directly');
select throws_ok($$ select private.create_group_post(tests.get_supabase_uid('vic'), (select id from g where name = 'g1'), 'message', 'As Vic', null, null, now()) $$,
  'P0001', 'NOT_ALLOWED', 'she can''t post as someone else');
select lives_ok($$ insert into p select 'mia-wrapper', public.create_group_post((select id from g where name = 'g1'), 'question', 'Through the wrapper?') $$,
  'the public wrapper posts for the caller');
select tests.clear_authentication();
reset role;
select results_eq($$ select author_id, kind from public.group_posts where id = pg_temp.pid('mia-wrapper') $$,
  $$ values (pg_temp.u('mia'), 'question'::text) $$, 'the wrapper''s post is hers');

set local role anon;
select throws_ok($$ select count(*) from public.group_posts $$, '42501', null, 'anon can''t read posts');
select throws_ok($$ select public.create_group_post((select id from g where name = 'g1'), 'message', 'Anon') $$,
  '42501', null, 'anon can''t post');
reset role;

-- Reading (10.4) ----------------------------------------------------------------------------
-- g1 has: mia-msg, vic-q, olive-msg, vic-msg, mia-darning, Grandarn, mia-cxs, the
-- 2,000-character post, olive-reply, mia-wrapper = 10 visible posts.
select tests.authenticate_as('mia');
select is((select count(*)::int from public.group_posts where group_id = (select id from g where name = 'g1')), 10,
  'a member reads her group''s posts');
select is((select count(*)::int from public.group_posts), 10, 'and no other group''s');
select tests.clear_authentication();
reset role;

select tests.authenticate_as('nate');
select is((select count(*)::int from public.group_posts where group_id = (select id from g where name = 'g1')), 0,
  '10.4 non-member selects the group''s posts → 0 rows');
select tests.clear_authentication();
reset role;

select tests.authenticate_as('mod');
select is((select count(*)::int from public.group_posts where group_id = (select id from g where name = 'g1')), 0,
  'a moderator who isn''t a member reads no posts directly (reports show the text)');
select tests.clear_authentication();
reset role;

-- Blocks (R6): U blocks V → V's posts hidden for U only
select tests.authenticate_as('mia');
select lives_ok($$ insert into public.user_blocks (blocker_id, blocked_id) values ((select auth.uid()), tests.get_supabase_uid('vic')) $$,
  'mia blocks vic');
-- 6.1ab: 7, not 8 as before: olive-reply (Olive's reply under vic-q) goes with vic-q.
select is((select count(*)::int from public.group_posts where group_id = (select id from g where name = 'g1')), 7,
  '10.4 U blocks V, then reads the feed → V''s posts, and the replies under them, hidden for U');
select is((select count(*)::int from public.group_posts where author_id = tests.get_supabase_uid('vic')), 0,
  'none of vic''s posts reach her');
select is((select count(*)::int from public.group_posts where body = 'It means to think it over.'), 0,
  '10.4 6.1ab: a reply someone else wrote under V''s post → hidden for U');
select is((select count(*)::int from public.user_blocks), 1, 'she reads her block');
select throws_ok($$ insert into public.user_blocks (blocker_id, blocked_id) values (tests.get_supabase_uid('olive'), tests.get_supabase_uid('vic')) $$,
  '42501', null, 'she can''t add a block for someone else');
select throws_ok($$ insert into public.user_blocks (blocker_id, blocked_id) values ((select auth.uid()), (select auth.uid())) $$,
  '23514', null, 'she can''t block herself');
select tests.clear_authentication();
reset role;

select tests.authenticate_as('olive');
select is((select count(*)::int from public.group_posts where group_id = (select id from g where name = 'g1')), 10,
  '10.4 … for U only: olive still reads vic''s posts');
select is((select count(*)::int from public.user_blocks), 0, 'she can''t read mia''s block');
select is_empty($$ delete from public.user_blocks returning blocker_id $$, 'and can''t remove it');
select tests.clear_authentication();
reset role;

select tests.authenticate_as('mia');
select isnt_empty($$ delete from public.user_blocks where blocked_id = tests.get_supabase_uid('vic') returning blocked_id $$,
  'mia unblocks vic');
select is((select count(*)::int from public.group_posts where group_id = (select id from g where name = 'g1')), 10,
  'his posts are back for her');
select tests.clear_authentication();
reset role;

-- Editing: author only, 15 minutes (R6) -----------------------------------------------------
select lives_ok($$ select private.edit_group_post(pg_temp.u('mia'), pg_temp.pid('mia-msg'), 'Psalm 1:2 stood out to me.', '2026-11-18 13:44:59Z') $$,
  'the author edits within 15 minutes');
select results_eq($$ select body, edited_at, study_id from public.group_posts where id = pg_temp.pid('mia-msg') $$,
  $$ values ('Psalm 1:2 stood out to me.'::text, '2026-11-18 13:44:59Z'::timestamptz, (select s18 from ids)) $$,
  'the text changes, edited_at is set, the study link stays');
select lives_ok($$ select private.edit_group_post(pg_temp.u('mia'), pg_temp.pid('mia-msg'), 'At the minute.', '2026-11-18 13:45Z') $$,
  'exactly 15 minutes is still allowed');
select throws_ok($$ select private.edit_group_post(pg_temp.u('mia'), pg_temp.pid('mia-msg'), 'Too late', '2026-11-18 13:45:01Z') $$,
  'P0001', 'EDIT_WINDOW_CLOSED', 'after 15 minutes the post can''t be edited');
select throws_ok($$ select private.edit_group_post(pg_temp.u('olive'), pg_temp.pid('vic-msg'), 'Owner edit', '2026-11-18 13:34Z') $$,
  'P0001', 'NOT_FOUND', 'even the owner can''t edit someone else''s post');
select throws_ok($$ select private.edit_group_post(pg_temp.u('mod'), pg_temp.pid('vic-msg'), 'Mod edit', '2026-11-18 13:34Z') $$,
  'P0001', 'NOT_FOUND', 'nor can a moderator');
select throws_ok($$ select private.edit_group_post(pg_temp.u('vic'), pg_temp.pid('vic-msg'), 'darn', '2026-11-18 13:34Z') $$,
  'P0001', 'BLOCKED_CONTENT', 'an edit can''t add a blocked term');
select throws_ok($$ select private.edit_group_post(pg_temp.u('vic'), pg_temp.pid('vic-msg'), '   ', '2026-11-18 13:34Z') $$,
  'P0001', 'INVALID_INPUT', 'an edit can''t blank the post');
select is((select body from public.group_posts where id = pg_temp.pid('vic-msg')), 'Morning all.', 'refused edits change nothing');
select tests.authenticate_as('vic');
select throws_ok($$ select public.edit_group_post((select id from p where name = 'vic-msg'), 'Edited late') $$,
  'P0001', 'EDIT_WINDOW_CLOSED', 'the public wrapper uses the server''s clock (the post is from 18 Nov)');
select tests.clear_authentication();
reset role;
select tests.authenticate_as('mia');
select lives_ok($$ select public.edit_group_post((select id from p where name = 'mia-wrapper'), 'Through the wrapper, edited') $$,
  'the public wrapper edits a post written just now');
select tests.clear_authentication();
reset role;

-- Deleting (10.4) ----------------------------------------------------------------------------
select lives_ok($$ select private.delete_group_post(pg_temp.u('mia'), pg_temp.pid('mia-darning'), '2026-11-18 14:00Z') $$,
  'the author deletes her own post');
select is((select deleted_at from public.group_posts where id = pg_temp.pid('mia-darning')), '2026-11-18 14:00Z'::timestamptz,
  '10.4 author deletes own post → soft-deleted (the row stays, marked)');
select tests.authenticate_as('olive');
select is((select count(*)::int from public.group_posts where id = (select id from p where name = 'mia-darning')), 0,
  '10.4 author deletes own post → hidden from everyone (olive)');
select tests.clear_authentication();
reset role;
select tests.authenticate_as('mia');
select is((select count(*)::int from public.group_posts where id = (select id from p where name = 'mia-darning')), 0,
  '… and from the author');
select tests.clear_authentication();
reset role;
select throws_ok($$ select private.edit_group_post(pg_temp.u('mia'), pg_temp.pid('mia-darning'), 'Undelete?', '2026-11-18 13:40Z') $$,
  'P0001', 'NOT_FOUND', 'a deleted post can''t be edited');
select lives_ok($$ select private.delete_group_post(pg_temp.u('mia'), pg_temp.pid('mia-darning'), '2026-11-18 15:00Z') $$,
  'deleting it again is fine');
select is((select deleted_at from public.group_posts where id = pg_temp.pid('mia-darning')), '2026-11-18 14:00Z'::timestamptz,
  'and keeps the first deletion time');

select lives_ok($$ select private.delete_group_post(pg_temp.u('olive'), pg_temp.pid('vic-msg'), '2026-11-18 14:01Z') $$,
  '10.4 owner deletes another member''s post → allowed');
select throws_ok($$ select private.delete_group_post(pg_temp.u('mia'), pg_temp.pid('vic-q'), '2026-11-18 14:02Z') $$,
  'P0001', 'NOT_ALLOWED', '10.4 member deletes another member''s post → NOT_ALLOWED');
select throws_ok($$ select private.delete_group_post(pg_temp.u('nate'), pg_temp.pid('vic-q'), '2026-11-18 14:02Z') $$,
  'P0001', 'NOT_ALLOWED', 'a non-member can''t delete it either');
select throws_ok($$ select private.delete_group_post(pg_temp.u('nate'), pg_temp.pid('olive-msg'), '2026-11-18 14:02Z') $$,
  'P0001', 'NOT_ALLOWED', 'owning another group gives no rights here');
select throws_ok($$ select private.delete_group_post(pg_temp.u('mia'), gen_random_uuid(), '2026-11-18 14:02Z') $$,
  'P0001', 'NOT_ALLOWED', 'a missing post → NOT_ALLOWED');
select is((select deleted_at from public.group_posts where id = pg_temp.pid('vic-q')), null::timestamptz,
  'refused deletes change nothing');
select lives_ok($$ select private.delete_group_post(pg_temp.u('mod'), pg_temp.pid('olive-msg'), '2026-11-18 14:03Z') $$,
  'a moderator deletes any post');
select ok((select deleted_at is null and removed_at is not null and body = '' from public.group_posts where id = pg_temp.pid('olive-msg')),
  'someone else''s post deleted by a moderator stays as an empty placeholder (6.1b)');
select tests.authenticate_as('mia');
select lives_ok($$ select public.delete_group_post((select id from p where name = 'mia-wrapper')) $$,
  'the public wrapper deletes the caller''s post');
select throws_ok($$ select private.delete_group_post(tests.get_supabase_uid('olive'), (select id from p where name = 'vic-q'), now()) $$,
  'P0001', 'NOT_ALLOWED', 'she can''t delete as the owner');
-- Left: mia-msg, vic-q, Grandarn, mia-cxs, the 2,000-character post, olive-reply, plus vic-msg and
-- olive-msg as placeholders (removed by the owner and a moderator, 6.1b).
select is((select count(*)::int from public.group_posts), 8,
  'the feed shows the posts that weren''t deleted, and removed ones as placeholders');
select is((select count(*)::int from public.group_posts where removed_at is not null and body = ''), 2,
  'the placeholders carry no text');
select tests.clear_authentication();
reset role;

-- Leaving the group: posts stay, but the leaver no longer reads them
select private.leave_group(pg_temp.u('vic'), pg_temp.gid('g1'));
select tests.authenticate_as('vic');
select is((select count(*)::int from public.group_posts), 0, 'after leaving, vic reads none of the group''s posts');
select tests.clear_authentication();
reset role;
select is((select count(*)::int from public.group_posts where author_id = pg_temp.u('vic') and deleted_at is null and removed_at is null), 1,
  'his question stays for the group');

select * from finish();
rollback;
