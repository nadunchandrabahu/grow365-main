-- Direct tests for the private helpers and trigger functions (task 6.2: every function covered by
-- pgTAP). The RPCs that use them are tested in the area files; these pin each helper's own
-- contract, so a change to one fails here by name. Runs as the server unless a step says otherwise.
-- Fixed instants around T = 2026-11-18 12:00 UTC.
begin;
select plan(104);

select tests.create_grow365_user('hal', 'Hal', 'UTC');
select tests.create_grow365_user('ivy', 'Ivy', 'UTC');
select tests.create_grow365_user('joe', 'Joe', 'UTC');
select tests.create_grow365_user('kim', 'Kim', 'Not/AZone');
select tests.create_grow365_user('lou', 'Lou', 'UTC');
select tests.create_grow365_user('max', 'Max', 'UTC');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create temp table g (name text primary key, id uuid);
create function pg_temp.gid(p_name text) returns uuid language sql stable as $$
  select id from g where name = p_name;
$$;

-- Trigger wiring: each trigger calls the function the helpers below are tested as ----------------
select trigger_is('public', 'app_config', 'app_config_set_updated_at', 'private', 'set_updated_at',
  'app_config_set_updated_at calls private.set_updated_at');
select trigger_is('public', 'groups', 'groups_set_updated_at', 'private', 'set_updated_at',
  'groups_set_updated_at calls private.set_updated_at');
select trigger_is('public', 'notification_prefs', 'notification_prefs_set_updated_at', 'private', 'set_updated_at',
  'notification_prefs_set_updated_at calls private.set_updated_at');
select trigger_is('public', 'studies', 'studies_set_updated_at', 'private', 'set_updated_at',
  'studies_set_updated_at calls private.set_updated_at');
select trigger_is('auth', 'users', 'on_auth_user_created', 'private', 'handle_new_user',
  'on_auth_user_created calls private.handle_new_user');
select trigger_is('auth', 'users', 'on_auth_user_deleted_hand_over_groups', 'private', 'handle_deleted_user',
  'on_auth_user_deleted_hand_over_groups calls private.handle_deleted_user');
select trigger_is('public', 'group_members', 'group_members_count', 'private', 'group_members_count',
  'group_members_count calls private.group_members_count');
select trigger_is('public', 'group_posts', 'group_posts_blocked_terms', 'private', 'group_posts_check_terms',
  'group_posts_blocked_terms calls private.group_posts_check_terms');
select trigger_is('public', 'group_posts', 'group_posts_notify_members', 'private', 'notify_new_group_post',
  'group_posts_notify_members calls private.notify_new_group_post');
select trigger_is('public', 'profiles', 'profiles_guard', 'private', 'profiles_guard',
  'profiles_guard calls private.profiles_guard');
-- 6.1ad (2026-12-17): new reports no longer email moderators one by one (report_notifications).
select hasnt_trigger('public', 'reports', 'reports_notify_moderators',
  'reports no longer has the per-report moderator email trigger');

-- assert_caller ------------------------------------------------------------------------------------
select lives_ok($$ select private.assert_caller(pg_temp.u('hal')) $$,
  'assert_caller: the server (no auth.uid()) may act for any user');
select throws_ok($$ select private.assert_caller(null) $$, 'P0001', 'NOT_ALLOWED',
  'assert_caller: a null user is refused');
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u('hal'), 'role', 'authenticated')::text, true);
select lives_ok($$ select private.assert_caller(pg_temp.u('hal')) $$,
  'assert_caller: a signed-in user may act for themselves');
select throws_ok($$ select private.assert_caller(pg_temp.u('ivy')) $$, 'P0001', 'NOT_ALLOWED',
  'assert_caller: a signed-in user may not act for someone else');
select throws_ok($$ select private.assert_caller(null) $$, 'P0001', 'NOT_ALLOWED',
  'assert_caller: a signed-in user with a null p_user is refused');
select set_config('request.jwt.claims', '', true);

-- normalise_display_name -----------------------------------------------------------------------------
select is(private.normalise_display_name(E'  Ada \t  Lovelace \n'), 'Ada Lovelace',
  'normalise_display_name trims and collapses whitespace');
select is(char_length(private.normalise_display_name(repeat('a', 40))), 40,
  'normalise_display_name keeps 40 characters');
select throws_ok($$ select private.normalise_display_name(repeat('a', 41)) $$, 'P0001', 'INVALID_DISPLAY_NAME',
  'normalise_display_name refuses 41 characters');
select throws_ok($$ select private.normalise_display_name('   ') $$, 'P0001', 'INVALID_DISPLAY_NAME',
  'normalise_display_name refuses a blank name');
select throws_ok($$ select private.normalise_display_name('Ada' || chr(7)) $$, 'P0001', 'INVALID_DISPLAY_NAME',
  'normalise_display_name refuses control characters');
select throws_ok($$ select private.normalise_display_name(null) $$, 'P0001', 'INVALID_DISPLAY_NAME',
  'normalise_display_name refuses null');

-- social_display_name -------------------------------------------------------------------------------
select is(private.social_display_name('{"full_name": " Grace Hopper ", "name": "G"}'), 'Grace Hopper',
  'social_display_name prefers full_name');
select is(private.social_display_name('{"full_name": "  ", "name": "Grace"}'), 'Grace',
  'social_display_name falls back to name');
select is(private.social_display_name('{}'), 'Friend', 'social_display_name falls back to Friend');
select is(char_length(private.social_display_name(jsonb_build_object('full_name', repeat('b', 60)))), 40,
  'social_display_name cuts a long name to 40 characters');
select is(private.social_display_name(jsonb_build_object('full_name', chr(7))), 'Friend',
  'social_display_name uses Friend when the name is invalid');

-- is_social_provider ---------------------------------------------------------------------------------
select ok(private.is_social_provider('google') and private.is_social_provider('apple')
          and private.is_social_provider('facebook'), 'is_social_provider: google, apple and facebook');
select is(private.is_social_provider('email'), false, 'is_social_provider: email is not social');
select is(private.is_social_provider(null), false, 'is_social_provider: null is not social');

-- is_valid_timezone ----------------------------------------------------------------------------------
select ok(private.is_valid_timezone('Pacific/Kiritimati') and private.is_valid_timezone('Pacific/Honolulu'),
  'is_valid_timezone accepts UTC+14 and UTC-10 zones');
select is(private.is_valid_timezone('Mars/Olympus'), false, 'is_valid_timezone refuses an unknown zone');
select is(private.is_valid_timezone(null), false, 'is_valid_timezone refuses null');

-- valid_group_fields ---------------------------------------------------------------------------------
select is(private.valid_group_fields('abc', ''), true, 'valid_group_fields: 3-character name');
select is(private.valid_group_fields(repeat('n', 50), repeat('d', 500)), true,
  'valid_group_fields: 50-character name, 500-character description');
select is(private.valid_group_fields('ab', ''), false, 'valid_group_fields: 2-character name refused');
select is(private.valid_group_fields(repeat('n', 51), ''), false, 'valid_group_fields: 51-character name refused');
select is(private.valid_group_fields('abc', repeat('d', 501)), false, 'valid_group_fields: 501-character description refused');
select is(private.valid_group_fields('Bad' || chr(9) || 'name', ''), false, 'valid_group_fields: control character refused');
select is(private.valid_group_fields(null, ''), false, 'valid_group_fields: null name refused');

-- valid_group_password -------------------------------------------------------------------------------
select is(private.valid_group_password('secret'), true, 'valid_group_password: 6 characters');
select is(private.valid_group_password(repeat('a', 72)), true, 'valid_group_password: 72 bytes');
select is(private.valid_group_password('12345'), false, 'valid_group_password: 5 characters refused');
select is(private.valid_group_password(repeat('a', 73)), false, 'valid_group_password: 73 characters refused');
select is(private.valid_group_password(repeat('é', 37)), false,
  'valid_group_password: 37 characters but 74 bytes refused (bcrypt reads 72 bytes)');
select is(private.valid_group_password(null), false, 'valid_group_password: null refused');

-- valid_journal_body ---------------------------------------------------------------------------------
select is(private.valid_journal_body('x'), true, 'valid_journal_body: one character');
select is(private.valid_journal_body(repeat('j', 10000)), true, 'valid_journal_body: 10000 characters');
select is(private.valid_journal_body(repeat('j', 10001)), false, 'valid_journal_body: 10001 characters refused');
select is(private.valid_journal_body(E'  \n\t '), false, 'valid_journal_body: whitespace only refused');
select is(private.valid_journal_body(null), false, 'valid_journal_body: null refused');

-- valid_post_body ------------------------------------------------------------------------------------
select is(private.valid_post_body('hi'), true, 'valid_post_body: short text');
select is(private.valid_post_body(repeat('p', 2000)), true, 'valid_post_body: 2000 characters');
select is(private.valid_post_body(repeat('p', 2001)), false, 'valid_post_body: 2001 characters refused');
select is(private.valid_post_body(' '), false, 'valid_post_body: whitespace only refused');
select is(private.valid_post_body(null), false, 'valid_post_body: null refused');

-- contains_blocked_term and the group_posts trigger --------------------------------------------------
delete from public.blocked_terms;
insert into public.blocked_terms (term) values ('darn'), ('c.s');
select is(private.contains_blocked_term('Well DARN it'), true, 'contains_blocked_term: whole word, any case');
select is(private.contains_blocked_term('darned'), false, 'contains_blocked_term: not inside a longer word');
select is(private.contains_blocked_term('see c.s now'), true, 'contains_blocked_term: term with punctuation');
select is(private.contains_blocked_term('see cas now'), false, 'contains_blocked_term: punctuation is literal, not a pattern');

insert into g values ('main', private.create_group(pg_temp.u('hal'), 'Helper Group', '', null, '2026-11-18 08:00Z'));
select throws_ok(
  $$ insert into public.group_posts (group_id, author_id, kind, body) values (pg_temp.gid('main'), pg_temp.u('hal'), 'message', 'oh darn') $$,
  'P0001', 'BLOCKED_CONTENT', 'group_posts_check_terms refuses a new post with a blocked term');
insert into public.group_posts (group_id, author_id, kind, body) values (pg_temp.gid('main'), pg_temp.u('hal'), 'message', 'clean');
select throws_ok(
  $$ update public.group_posts set body = 'darn' where group_id = pg_temp.gid('main') and body = 'clean' $$,
  'P0001', 'BLOCKED_CONTENT', 'group_posts_check_terms refuses an edit to a blocked term');

-- group_members_count --------------------------------------------------------------------------------
select is((select member_count from public.groups where id = pg_temp.gid('main')), 1,
  'group_members_count: a new group counts its owner');
insert into public.group_members (group_id, user_id, role) values (pg_temp.gid('main'), pg_temp.u('joe'), 'member');
select is((select member_count from public.groups where id = pg_temp.gid('main')), 2,
  'group_members_count: a join adds one');
insert into public.group_members (group_id, user_id, role) values (pg_temp.gid('main'), pg_temp.u('ivy'), 'member');
delete from public.group_members where group_id = pg_temp.gid('main') and user_id = pg_temp.u('ivy');
select is((select member_count from public.groups where id = pg_temp.gid('main')), 2,
  'group_members_count: a leave takes one away');

-- group_role and is_group_manager --------------------------------------------------------------------
insert into public.group_members (group_id, user_id, role) values (pg_temp.gid('main'), pg_temp.u('ivy'), 'admin');
select is(private.group_role(pg_temp.gid('main'), pg_temp.u('hal')), 'owner', 'group_role: owner');
select is(private.group_role(pg_temp.gid('main'), pg_temp.u('ivy')), 'admin', 'group_role: admin');
select is(private.group_role(pg_temp.gid('main'), pg_temp.u('joe')), 'member', 'group_role: member');
select is(private.group_role(pg_temp.gid('main'), pg_temp.u('lou')), null, 'group_role: null for a non-member');
select ok(private.is_group_manager(pg_temp.gid('main'), pg_temp.u('hal'))
          and private.is_group_manager(pg_temp.gid('main'), pg_temp.u('ivy')),
  'is_group_manager: owner and admin manage');
select is(private.is_group_manager(pg_temp.gid('main'), pg_temp.u('joe')), false, 'is_group_manager: a member does not');
select is(private.is_group_manager(pg_temp.gid('main'), pg_temp.u('lou')), false, 'is_group_manager: a non-member does not');

-- user_is_moderator ----------------------------------------------------------------------------------
select is(private.user_is_moderator(pg_temp.u('lou')), false, 'user_is_moderator: false by default');
update public.profiles set is_moderator = true where id = pg_temp.u('lou');
select is(private.user_is_moderator(pg_temp.u('lou')), true, 'user_is_moderator: true when flagged');
select is(private.user_is_moderator(gen_random_uuid()), false, 'user_is_moderator: false for an unknown user');

-- visible_prayer_request -----------------------------------------------------------------------------
create temp table p (name text primary key, id uuid);
create function pg_temp.pid(p_name text) returns uuid language sql stable as $$
  select id from p where name = p_name;
$$;
with ins as (
  insert into public.group_posts (group_id, author_id, kind, body)
  values (pg_temp.gid('main'), pg_temp.u('joe'), 'prayer', 'Please pray for my exams') returning id)
insert into p select 'prayer', id from ins;
with ins as (
  insert into public.group_posts (group_id, author_id, kind, body)
  values (pg_temp.gid('main'), pg_temp.u('joe'), 'message', 'Hello') returning id)
insert into p select 'message', id from ins;
with ins as (
  insert into public.group_posts (group_id, author_id, kind, body, parent_id)
  values (pg_temp.gid('main'), pg_temp.u('ivy'), 'prayer', 'Praying', pg_temp.pid('prayer')) returning id)
insert into p select 'reply', id from ins;
select is(private.visible_prayer_request(pg_temp.u('hal'), pg_temp.pid('prayer')), true,
  'visible_prayer_request: a member sees a prayer request');
select is(private.visible_prayer_request(pg_temp.u('max'), pg_temp.pid('prayer')), false,
  'visible_prayer_request: a non-member does not');
select is(private.visible_prayer_request(pg_temp.u('hal'), pg_temp.pid('message')), false,
  'visible_prayer_request: a message is not a prayer request');
select is(private.visible_prayer_request(pg_temp.u('hal'), pg_temp.pid('reply')), false,
  'visible_prayer_request: a reply is not a prayer request');
insert into public.user_blocks (blocker_id, blocked_id) values (pg_temp.u('hal'), pg_temp.u('joe'));
select is(private.visible_prayer_request(pg_temp.u('hal'), pg_temp.pid('prayer')), false,
  'visible_prayer_request: hidden from someone who blocked the author');
delete from public.user_blocks where blocker_id = pg_temp.u('hal');
update public.group_posts set hidden_at = '2026-11-18 09:00Z', hidden_by = pg_temp.u('lou') where id = pg_temp.pid('prayer');
select is(private.visible_prayer_request(pg_temp.u('hal'), pg_temp.pid('prayer')), false,
  'visible_prayer_request: a hidden request is not visible');

-- join_rate_limited ----------------------------------------------------------------------------------
insert into public.group_join_attempts (group_id, user_id, succeeded, created_at)
select pg_temp.gid('main'), pg_temp.u('max'), false, ts
  from unnest(array['2026-11-18 11:50Z', '2026-11-18 11:52Z', '2026-11-18 11:54Z', '2026-11-18 11:56Z']::timestamptz[]) ts;
select is(private.join_rate_limited(pg_temp.u('max'), pg_temp.gid('main'), '2026-11-18 12:00Z'), false,
  'join_rate_limited: four failures are allowed');
insert into public.group_join_attempts (group_id, user_id, succeeded, created_at)
values (pg_temp.gid('main'), pg_temp.u('max'), false, '2026-11-18 11:58Z');
select is(private.join_rate_limited(pg_temp.u('max'), pg_temp.gid('main'), '2026-11-18 12:00Z'), true,
  'join_rate_limited: five failures within 15 minutes lock');
select is(private.join_rate_limited(pg_temp.u('max'), pg_temp.gid('main'), '2026-11-18 12:13Z'), false,
  'join_rate_limited: the lock ends 15 minutes after the last failure');
select is(private.join_rate_limited(pg_temp.u('lou'), pg_temp.gid('main'), '2026-11-18 12:00Z'), false,
  'join_rate_limited: another user is not locked');
insert into public.group_join_attempts (group_id, user_id, succeeded, created_at)
values (pg_temp.gid('main'), pg_temp.u('max'), true, '2026-11-18 11:59Z');
select is(private.join_rate_limited(pg_temp.u('max'), pg_temp.gid('main'), '2026-11-18 12:00Z'), false,
  'join_rate_limited: a success clears earlier failures');

-- streak ---------------------------------------------------------------------------------------------
delete from public.studies;
insert into public.studies (study_date, title, express_url) values
  ('2026-11-16', 'Mon', 'https://new.express.adobe.com/webpage/h16'),
  ('2026-11-17', 'Tue', 'https://new.express.adobe.com/webpage/h17'),
  ('2026-11-18', 'Wed', 'https://new.express.adobe.com/webpage/h18');
insert into public.study_views (user_id, study_id, read_on, completed, completed_at)
select pg_temp.u('ivy'), s.id, s.study_date, true, '2026-11-18 10:00Z' from public.studies s where s.study_date in ('2026-11-17', '2026-11-18');
select results_eq($$ select * from private.streak(pg_temp.u('ivy'), '2026-11-18 12:00Z') $$,
  $$ values (2, 2, true) $$, 'streak: yesterday and today done → current 2, longest 2, today done');
select results_eq($$ select * from private.streak(pg_temp.u('ivy'), '2026-11-19 12:00Z') $$,
  $$ values (2, 2, false) $$, 'streak: the next day before reading keeps the streak');
select results_eq($$ select * from private.streak(pg_temp.u('max'), '2026-11-18 12:00Z') $$,
  $$ values (0, 0, false) $$, 'streak: nothing read → 0, 0, not done');

-- set_updated_at -------------------------------------------------------------------------------------
update public.studies set updated_at = '2000-01-01Z', title = 'Wednesday' where study_date = '2026-11-18';
select is((select updated_at from public.studies where study_date = '2026-11-18'), now(),
  'set_updated_at stamps the update time, whatever the client sends');
update public.groups set updated_at = '2000-01-01Z' where id = pg_temp.gid('main');
select is((select updated_at from public.groups where id = pg_temp.gid('main')), now(),
  'set_updated_at on groups');

-- handle_new_user ------------------------------------------------------------------------------------
select is((select display_name from public.profiles where id = pg_temp.u('hal')), 'Hal',
  'handle_new_user creates the profile from the sign-up metadata');
select isnt((select terms_accepted_at from public.profiles where id = pg_temp.u('hal')), null,
  'handle_new_user records when Terms were accepted');
select throws_ok(
  $$ select tests.create_supabase_user('nox', 'nox@pgtap.local', null, '{"display_name": "Nox"}'::jsonb) $$,
  'P0001', 'TERMS_NOT_ACCEPTED', 'handle_new_user refuses an email sign-up without Terms accepted');

-- profiles_guard -------------------------------------------------------------------------------------
select is((select timezone from public.profiles where id = pg_temp.u('kim')), 'UTC',
  'profiles_guard: an unknown time zone at sign-up becomes UTC');
update public.profiles set display_name = '  Kim   Lee ' where id = pg_temp.u('kim');
select is((select display_name from public.profiles where id = pg_temp.u('kim')), 'Kim Lee',
  'profiles_guard normalises the display name on update');
select throws_ok($$ update public.profiles set timezone = 'Mars/Olympus' where id = pg_temp.u('kim') $$,
  'P0001', 'INVALID_TIMEZONE', 'profiles_guard refuses an unknown time zone');
update public.profiles set timezone = 'Pacific/Kiritimati' where id = pg_temp.u('kim');
select is((select timezone_changed_at from public.profiles where id = pg_temp.u('kim')), now(),
  'profiles_guard stamps a time zone change');
select throws_ok($$ update public.profiles set timezone = 'Pacific/Honolulu' where id = pg_temp.u('kim') $$,
  'P0001', 'TIMEZONE_CHANGE_LIMIT', 'profiles_guard allows one time zone change a day');

-- hand_over_groups and handle_deleted_user -----------------------------------------------------------
-- In main, joe joined before ivy, but ivy is an admin, so ivy takes over. A group with no one else
-- is deleted.
insert into g values ('alone', private.create_group(pg_temp.u('hal'), 'Only Hal', '', null, '2026-11-18 08:00Z'));
select private.hand_over_groups(pg_temp.u('hal'));
select is((select owner_id from public.groups where id = pg_temp.gid('main')), pg_temp.u('ivy'),
  'hand_over_groups: an admin takes over before earlier members');
select is(private.group_role(pg_temp.gid('main'), pg_temp.u('hal')), 'member',
  'hand_over_groups: the old owner steps down to member');
select is((select count(*)::int from public.groups where id = pg_temp.gid('alone')), 0,
  'hand_over_groups: a group with no other member is deleted');

insert into g values ('ivys', private.create_group(pg_temp.u('ivy'), 'Ivy Group', '', null, '2026-11-18 08:00Z'));
insert into public.group_members (group_id, user_id, role) values (pg_temp.gid('ivys'), pg_temp.u('max'), 'member');
update public.group_members set joined_at = case user_id when pg_temp.u('hal') then '2026-11-18 08:00Z'::timestamptz
                                                     else '2026-11-18 09:00Z'::timestamptz end
 where group_id = pg_temp.gid('main') and user_id in (pg_temp.u('hal'), pg_temp.u('joe'));
delete from auth.users where email = 'ivy@pgtap.local';
select is((select owner_id from public.groups where id = pg_temp.gid('ivys')), pg_temp.u('max'),
  'handle_deleted_user hands the group over when the account is deleted');
select is((select owner_id from public.groups where id = pg_temp.gid('main')), pg_temp.u('hal'),
  'handle_deleted_user hands over every group the account owned, to the longest-standing member');

select * from finish();
rollback;
