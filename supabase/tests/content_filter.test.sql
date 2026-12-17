-- The content filter (SPEC R6, §4, §6, §10.4; task 6.1ac): how text is read (disguised spellings,
-- look-alikes, spaced letters, stretched letters, words scripture and prayer requests need), the
-- link check (disguised dots, subdomains, whole endings, shorteners, numeric addresses), every
-- place it applies (posts, replies, edits, group names and descriptions, display names, "I did it"
-- notes), and the two RPCs the app reads (content_rules, check_links), with their negative cases.
-- `src/lib/__tests__/contentFilter.test.ts` checks the app's copy against the same texts.
begin;
select plan(97);

select tests.create_grow365_user('kai', 'Kai', 'UTC');
select tests.create_grow365_user('lin', 'Lin', 'UTC');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create temp table x (name text primary key, id uuid);
grant select on x to authenticated, anon;
create function pg_temp.x(p_name text) returns uuid language sql stable as $$ select id from x where name = p_name $$;

-- The lists ---------------------------------------------------------------------------------------
select has_table('public', 'blocked_domains', 'blocked_domains exists');
select ok((select relrowsecurity from pg_class where oid = 'public.blocked_domains'::regclass),
  'blocked_domains has RLS on');
select ok(not has_table_privilege('authenticated', 'public.blocked_domains', 'select')
          and not has_table_privilege('anon', 'public.blocked_domains', 'select'),
  'client roles can''t read blocked_domains');
select ok((select count(*) from public.blocked_terms) > 300, 'the starter word list is loaded');
select ok((select count(*) from public.blocked_domains) > 100, 'the starter site list is loaded');
select is((select pattern from public.blocked_terms where term = 'g-spot'), 'g spot',
  'a term''s pattern is its words (g-spot → "g spot")');

-- How text is read ----------------------------------------------------------------------------------
-- Each row: text, expected problem (null = allowed). Same texts as contentFilter.test.ts.
create temp table cases (t text, expected text);
insert into cases values
  ('Hello friends, 1 John 3:16 says God so loved the world', null),
  ('What the FUCK', 'BLOCKED_CONTENT'),
  ('f.u.c.k this', 'BLOCKED_CONTENT'),
  ('f u c k you', 'BLOCKED_CONTENT'),
  ('F*ck', 'BLOCKED_CONTENT'),
  ('fuuuuck', 'BLOCKED_CONTENT'),
  ('sh1t happens', 'BLOCKED_CONTENT'),
  ('this is shit!', 'BLOCKED_CONTENT'),
  ('a$$hole', 'BLOCKED_CONTENT'),
  ('motherfucker', 'BLOCKED_CONTENT'),
  ('ｆｕｃｋ', 'BLOCKED_CONTENT'),
  ('fùck', 'BLOCKED_CONTENT'),
  ('Bitches', 'BLOCKED_CONTENT'),
  ('boooobs', 'BLOCKED_CONTENT'),
  ('kill yourself', 'BLOCKED_CONTENT'),
  ('I will kill you', 'BLOCKED_CONTENT'),
  ('🖕', 'BLOCKED_CONTENT'),
  ('assassin in Scunthorpe', null),
  ('Peter heard the cock crow', null),
  ('the ass spoke to Balaam', null),
  ('Niger and Nigeria', null),
  ('shiitake and shittim wood', null),
  ('I was raped as a child, please pray', null),
  ('this cold will kill you', null),
  ('xx love you xxx', null),
  ('missionary position in Kenya', null),
  ('class assignment', null),
  ('cumulative', null),
  ('see pornhub.com', 'BLOCKED_LINK'),
  ('watch at www.PornHub.com/view', 'BLOCKED_LINK'),
  ('go to pornhub dot com', 'BLOCKED_LINK'),
  ('pornhub[.]com', 'BLOCKED_LINK'),
  ('https://bit.ly/abc', 'BLOCKED_LINK'),
  ('http://192.168.1.1/x', 'BLOCKED_LINK'),
  ('anything.xxx', 'BLOCKED_LINK'),
  ('sub.domain.stake.com', 'BLOCKED_LINK'),
  ('sportsbet.com.au odds', 'BLOCKED_LINK'),
  ('https://youtu.be/abc', null),
  ('https://www.youtube.com/watch?v=x', null),
  ('email me at bob@gmail.com', null),
  ('verse 3.16 and 1.2.3.4', null),
  ('bet on it', null),
  ('the poker game', null),
  ('', null);
select is(private.content_problem(t), expected, format('content_problem(%L)', t)) from cases;

select is(private.filter_hosts('see https://Sub.Example.co.uk/a and www.test.org, x dot com'),
  array['sub.example.co.uk', 'test.org', 'x.com'], 'filter_hosts finds every site, without www.');
select is(private.find_blocked_term('F*ck'), 'fck', 'find_blocked_term names the term it found');
select is(private.filter_fold('ＦùÇK'), 'fuck', 'filter_fold folds width, case and accents');
select is(private.filter_words('  G-Spot! '), 'g spot', 'filter_words gives a term its words');
select ok(private.filter_haystack('f u c k') like '% fuck %', 'filter_haystack joins spaced letters');
select is(private.filter_haystack('Niger'), ' niger ', 'filter_haystack leaves ordinary words alone');
select is(private.blocked_host_reason('cdn.pornhub.com'), 'adult', 'blocked_host_reason checks the sites above a name');
select is(private.blocked_host_reason('www.youtube.com'), null, 'and finds nothing for an ordinary site');
select is(private.blocked_host_reason('10.0.0.1'), 'ip', 'and calls a number address ip');
select trigger_is('public', 'groups', 'groups_check_content', 'private', 'groups_check_content',
  'group names and descriptions call private.groups_check_content');
select trigger_is('public', 'profiles', 'profiles_check_name', 'private', 'profiles_check_name',
  'name changes call private.profiles_check_name');
select trigger_is('public', 'profiles', 'profiles_check_new_name', 'private', 'profiles_check_name',
  'and so do new profiles with the Terms accepted');

-- A moderator adds a term and a site (as the dashboard does) -------------------------------------------
insert into public.blocked_terms (term, match) values ('gobbledy', 'prefix');
insert into public.blocked_domains (domain, reason) values ('example-bad.org', 'scam');
select is(private.content_problem('pure gobbledygook'), 'BLOCKED_CONTENT', 'a prefix term matches a word''s start');
select is(private.content_problem('see cdn.example-bad.org/x'), 'BLOCKED_LINK', 'a new site blocks its subdomains');

-- Where it applies ------------------------------------------------------------------------------------
select throws_ok($$ select private.create_group(pg_temp.u('kai'), 'F.U.C.K group', '', null, '2026-11-18 08:00Z') $$,
  'P0001', 'BLOCKED_CONTENT', 'a group name with a disguised word is refused');
select throws_ok($$ select private.create_group(pg_temp.u('kai'), 'Psalms', 'Join us at pornhub dot com', null, '2026-11-18 08:00Z') $$,
  'P0001', 'BLOCKED_LINK', 'a group description with a blocked link is refused');
insert into x values ('g', private.create_group(pg_temp.u('kai'), 'Psalms Group', 'We read together.', null, '2026-11-18 08:00Z'));
select private.join_group(pg_temp.u('lin'), pg_temp.x('g'), null, '2026-11-18 08:01Z');
select throws_ok($$ select private.update_group(pg_temp.u('kai'), pg_temp.x('g'), 'Sh1t Group', 'We read together.') $$,
  'P0001', 'BLOCKED_CONTENT', 'renaming a group to a blocked word is refused');
select throws_ok($$ select private.update_group(pg_temp.u('kai'), pg_temp.x('g'), 'Psalms Group', 'see bit.ly/x') $$,
  'P0001', 'BLOCKED_LINK', 'a changed description with a shortened link is refused');
select lives_ok($$ select private.update_group(pg_temp.u('kai'), pg_temp.x('g'), 'Psalms Group', 'Peter and the cock crow.') $$,
  'an ordinary description is saved');

select throws_ok($$ select private.create_group_post(pg_temp.u('lin'), pg_temp.x('g'), 'message', 'f u c k', null, null, '2026-11-18 09:00Z') $$,
  'P0001', 'BLOCKED_CONTENT', 'a post with spaced letters is refused');
select throws_ok($$ select private.create_group_post(pg_temp.u('lin'), pg_temp.x('g'), 'message', 'Watch https://www.xvideos.com/v', null, null, '2026-11-18 09:00Z') $$,
  'P0001', 'BLOCKED_LINK', 'a post with a blocked link is refused');
insert into x values ('p', private.create_group_post(pg_temp.u('lin'), pg_temp.x('g'), 'message', 'Watch https://youtu.be/abc', null, null, '2026-11-18 09:01Z'));
select ok(pg_temp.x('p') is not null, 'a post with an ordinary link is saved');
select throws_ok($q$ select private.create_group_post(pg_temp.u('kai'), pg_temp.x('g'), 'message', 'a$$hole', null, pg_temp.x('p'), '2026-11-18 09:02Z') $q$,
  'P0001', 'BLOCKED_CONTENT', 'a reply with look-alikes is refused');
select throws_ok($$ select private.edit_group_post(pg_temp.u('lin'), pg_temp.x('p'), 'now see stake.com', '2026-11-18 09:03Z') $$,
  'P0001', 'BLOCKED_LINK', 'an edit can''t add a blocked link');

select throws_ok($$ insert into public.practice_reports (user_id, note) values (pg_temp.u('lin'), 'I did it! fuuuck yes') $$,
  'P0001', 'BLOCKED_CONTENT', 'an "I did it" note with a stretched word is refused');
select throws_ok($$ insert into public.practice_reports (user_id, note) values (pg_temp.u('lin'), 'tinyurl.com/abc') $$,
  'P0001', 'BLOCKED_LINK', 'an "I did it" note with a shortened link is refused');

select tests.authenticate_as('lin');
select throws_ok($$ update public.profiles set display_name = 'B1tch' where id = (select auth.uid()) $$,
  'P0001', 'BLOCKED_CONTENT', 'a display name with a blocked word is refused');
select throws_ok($$ update public.profiles set display_name = 'onlyfans.com/lin' where id = (select auth.uid()) $$,
  'P0001', 'BLOCKED_LINK', 'a display name with a blocked link is refused');
select lives_ok($$ update public.profiles set display_name = 'Lin S.' where id = (select auth.uid()) $$,
  'an ordinary display name is saved');
select tests.clear_authentication();
reset role;
update public.profiles set terms_accepted_at = null where id = pg_temp.u('kai');
select throws_ok($$ select private.accept_terms(pg_temp.u('kai'), 'Fuck Face', 'UTC', '2026-11-18 10:00Z') $$,
  'P0001', 'BLOCKED_CONTENT', 'Terms refuse a blocked display name');
select throws_ok($$ select tests.create_grow365_user('zed', 'Sh1t Head', 'UTC') $$,
  'P0001', 'BLOCKED_CONTENT', 'email sign-up refuses a blocked name');
select lives_ok($$ select tests.create_social_user('sol', 'google', '{"full_name": "Fuck Face"}') $$,
  'a name Google suggests is kept until Terms (where it is checked)');
-- A name already saved isn't checked again when something else on the profile changes.
alter table public.profiles disable trigger profiles_check_name;
update public.profiles set display_name = 'Shit' where id = pg_temp.u('kai');
alter table public.profiles enable trigger profiles_check_name;
select lives_ok($$ update public.profiles set timezone = 'Australia/Sydney' where id = pg_temp.u('kai') $$,
  'an older name isn''t checked when another column changes');

-- What the app reads --------------------------------------------------------------------------------
create temp table n as select count(*) as terms from public.blocked_terms;
grant select on n to authenticated;
select tests.authenticate_as('kai');
select is((select count(*) from public.content_rules()), (select terms from n),
  'content_rules gives a signed-in user every term');
select ok((select bool_and(match in ('word', 'prefix', 'anywhere')) from public.content_rules()),
  'with how each matches');
select results_eq(
  $$ select host, reason from public.check_links(array['pornhub.com', 'youtube.com', 'm.stake.com', 'bit.ly', '10.0.0.1']) $$,
  $$ values ('10.0.0.1', 'ip'), ('bit.ly', 'shortener'), ('m.stake.com', 'gambling'), ('pornhub.com', 'adult') $$,
  'check_links names the blocked sites and why, and leaves out the rest');
select is((select count(*) from public.check_links(array[]::text[])), 0::bigint, 'no sites, no rows');
select throws_ok($$ select * from public.check_links(null) $$, 'P0001', 'INVALID_INPUT', 'check_links needs a list');
select throws_ok($$ select * from public.check_links(array_fill('a.com'::text, array[21])) $$,
  'P0001', 'INVALID_INPUT', 'at most 20 sites');
select throws_ok($$ select * from public.check_links(array['a.com', null]) $$,
  'P0001', 'INVALID_INPUT', 'no empty entries');
select throws_ok($$ select * from public.check_links(array[repeat('a', 254)]) $$,
  'P0001', 'INVALID_INPUT', 'no names over 253 characters');
select throws_ok($$ select * from public.blocked_domains $$, '42501', null,
  'a signed-in user can''t read the site list');
select throws_ok($$ select private.content_problem('x') $$, '42501', null,
  'or call the filter''s helpers');
select throws_ok($$ select * from private.content_rules(tests.get_supabase_uid('lin')) $$, 'P0001', 'NOT_ALLOWED',
  'content_rules answers only for the caller');
select throws_ok($$ select * from private.check_links(tests.get_supabase_uid('lin'), array['bit.ly']) $$, 'P0001', 'NOT_ALLOWED',
  'check_links answers only for the caller');
select tests.clear_authentication();

set local role anon;
select throws_ok($$ select * from public.content_rules() $$, '42501', null, 'anon can''t read the terms');
select throws_ok($$ select * from public.check_links(array['bit.ly']) $$, '42501', null, 'anon can''t check links');
reset role;

select * from finish();
rollback;
