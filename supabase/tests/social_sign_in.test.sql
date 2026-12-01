-- Sign in with Google, Apple and Facebook (task 6.1, DECISIONS D7).
-- - A new social user gets a profile with the provider's name and no Terms yet; email sign-up
--   still needs the Terms in its metadata.
-- - Only raw_app_meta_data.provider (written by Supabase Auth) makes a user social; the
--   client-controlled user metadata can't.
-- - accept_terms records the Terms once, for the caller only.
-- - apple_auth_tokens is server only.
begin;
select plan(41);

-- Shape --------------------------------------------------------------------------------------
select col_is_null('public', 'profiles', 'terms_accepted_at',
  'terms_accepted_at may be null (a social sign-up that has not accepted the Terms yet)');
select has_function('public', 'accept_terms', array['text', 'text'], 'accept_terms(text, text) exists');
select isnt_definer('public', 'accept_terms', array['text', 'text'], 'accept_terms runs as the caller');
select is_definer('private', 'accept_terms', array['uuid', 'text', 'text', 'timestamptz'],
  'the accept_terms body is SECURITY DEFINER in private');

-- New social users -----------------------------------------------------------------------------
select tests.create_social_user('grace', 'google', '{"full_name": "  Grace   Hopper ", "name": "Grace"}');
select tests.create_social_user('ada', 'facebook', '{"name": "Ada Lovelace"}');
select tests.create_social_user('apple_user', 'apple', '{}');
select tests.create_social_user('long', 'google', jsonb_build_object('full_name', repeat('Abcdefghi ', 6)));
select tests.create_social_user('ctrl', 'facebook', jsonb_build_object('full_name', E'Bad\u0007Name'));
select tests.create_social_user('blank', 'google', '{"full_name": "   ", "name": "Blank Name Fallback"}');

select results_eq(
  $$ select display_name, timezone, terms_accepted_at from public.profiles
      where id = tests.get_supabase_uid('grace') $$,
  $$ values ('Grace Hopper'::text, 'UTC'::text, null::timestamptz) $$,
  'a new Google user gets a profile with the full name (normalised), UTC and no Terms yet');
select is((select display_name from public.profiles where id = tests.get_supabase_uid('ada')),
  'Ada Lovelace', 'a Facebook user without full_name gets the name claim');
select is((select display_name from public.profiles where id = tests.get_supabase_uid('apple_user')),
  'Friend', 'an Apple user without a name in the token is called Friend');
select is((select char_length(display_name) from public.profiles where id = tests.get_supabase_uid('long')),
  39, 'a provider name over 40 characters is cut to 40 and trimmed');
select is((select display_name from public.profiles where id = tests.get_supabase_uid('ctrl')),
  'Friend', 'a provider name with control characters becomes Friend');
select is((select display_name from public.profiles where id = tests.get_supabase_uid('blank')),
  'Blank Name Fallback', 'a blank full_name falls back to the name claim');
select is(
  (select count(*)::int from public.profiles p
     where p.id in (tests.get_supabase_uid('grace'), tests.get_supabase_uid('ada'),
                    tests.get_supabase_uid('apple_user')) and p.terms_accepted_at is null),
  3, 'Google, Facebook and Apple users all start without the Terms');

-- What does not count as social ----------------------------------------------------------------
select throws_ok(
  $$ select tests.create_social_user('github_user', 'github', '{"full_name": "Git Hub"}') $$,
  'P0001', 'TERMS_NOT_ACCEPTED', 'another provider still needs the Terms');
select throws_ok(
  $$ select tests.create_social_user('email_user', 'email', '{"display_name": "Mail"}') $$,
  'P0001', 'TERMS_NOT_ACCEPTED', 'an email sign-up without the Terms is still refused');
select throws_ok(
  $$ select tests.create_supabase_user('spoof', 'spoof@pgtap.local', null,
       '{"display_name": "Spoof", "provider": "google", "iss": "https://accounts.google.com"}') $$,
  'P0001', 'TERMS_NOT_ACCEPTED',
  'user metadata claiming a provider does not skip the Terms (only app metadata counts)');
select is((select count(*)::int from auth.users where email in
    ('github_user@pgtap.local', 'email_user@pgtap.local', 'spoof@pgtap.local')),
  0, 'refused sign-ups leave no auth user behind');
select tests.create_grow365_user('erin', 'Erin');
select isnt((select terms_accepted_at from public.profiles where id = tests.get_supabase_uid('erin')),
  null, 'email sign-up still stamps the Terms at sign-up');

-- accept_terms ----------------------------------------------------------------------------------
select tests.authenticate_as('grace');
select throws_ok($$ select public.accept_terms('   ', 'Australia/Sydney') $$,
  'P0001', 'INVALID_DISPLAY_NAME', 'accept_terms refuses a blank name');
select is((select terms_accepted_at from public.profiles), null,
  'a refused accept_terms records nothing');
select throws_ok(format($$ select public.accept_terms('%s', 'UTC') $$, repeat('x', 41)),
  'P0001', 'INVALID_DISPLAY_NAME', 'accept_terms refuses a 41-character name');
select lives_ok($$ select public.accept_terms('  Grace  H ', 'Australia/Sydney') $$,
  'grace accepts the Terms with her chosen name and timezone');
select results_eq(
  $$ select display_name, timezone, terms_accepted_at from public.profiles $$,
  $$ values ('Grace H'::text, 'Australia/Sydney'::text, now()) $$,
  'her name (normalised), timezone and the server time of acceptance are saved');
select lives_ok($$ select public.accept_terms('Someone Else', 'America/Chicago') $$,
  'calling accept_terms again does not fail');
select results_eq(
  $$ select display_name, timezone, terms_accepted_at from public.profiles $$,
  $$ values ('Grace H'::text, 'Australia/Sydney'::text, now()) $$,
  'but changes nothing once the Terms are accepted');

select tests.authenticate_as('ada');
select lives_ok($$ select public.accept_terms('Ada', 'Mars/Olympus_Mons') $$,
  'an invalid timezone does not stop accepting the Terms');
select results_eq($$ select display_name, timezone from public.profiles $$,
  $$ values ('Ada'::text, 'UTC'::text) $$, 'and the profile stays on UTC');
select isnt((select terms_accepted_at from public.profiles), null, 'ada''s Terms are recorded');

select tests.authenticate_as('apple_user');
select throws_ok(
  format($$ select private.accept_terms('%s', 'Not Me', 'UTC', now()) $$,
    tests.get_supabase_uid('ctrl')),
  'P0001', 'NOT_ALLOWED', 'the accept_terms body refuses to act for another user');
select is(
  (select terms_accepted_at from public.profiles where id = tests.get_supabase_uid('apple_user')),
  null, 'apple_user''s own Terms are untouched by that attempt');
select tests.authenticate_as_service_role();
select is((select terms_accepted_at from public.profiles where id = tests.get_supabase_uid('ctrl')),
  null, 'and ctrl''s Terms are still not accepted');
select is((select display_name from public.profiles where id = tests.get_supabase_uid('ctrl')),
  'Friend', 'nor is ctrl''s name changed');

select tests.authenticate_as('erin');
select lives_ok($$ select public.accept_terms('Not Erin', 'America/Chicago') $$,
  'accept_terms for an email user (already accepted) does not fail');
select results_eq($$ select display_name, timezone from public.profiles $$,
  $$ values ('Erin'::text, 'UTC'::text) $$, 'and changes nothing for them');

select tests.authenticate_as('ctrl');
select throws_ok(
  $$ update public.profiles set terms_accepted_at = now() where id = (select auth.uid()) $$,
  '42501', null, 'a user cannot stamp the Terms by updating the profile directly');

select tests.clear_authentication();
select throws_ok($$ select public.accept_terms('Anon', 'UTC') $$, '42501', null,
  'anon cannot call accept_terms');

-- apple_auth_tokens (server only) ---------------------------------------------------------------
select tests.rls_enabled('public', 'apple_auth_tokens');
select policies_are('public', 'apple_auth_tokens', array[]::text[],
  'apple_auth_tokens has no policies (clients never touch it)');
select tests.authenticate_as_service_role();
insert into public.apple_auth_tokens (user_id, refresh_token, client_id)
values (tests.get_supabase_uid('apple_user'), 'r.apple-refresh-token', 'net.grow365.app.dev');
select is((select count(*)::int from public.apple_auth_tokens), 1,
  'the service role can store an Apple refresh token');

select tests.authenticate_as('apple_user');
select throws_ok($$ select count(*) from public.apple_auth_tokens $$, '42501', null,
  'a signed-in user cannot read apple_auth_tokens, not even their own row');
select throws_ok(
  $$ insert into public.apple_auth_tokens (user_id, refresh_token, client_id)
       values ((select auth.uid()), 'x', 'net.grow365.app') $$,
  '42501', null, 'a signed-in user cannot write apple_auth_tokens');
select tests.clear_authentication();
select throws_ok($$ select count(*) from public.apple_auth_tokens $$, '42501', null,
  'anon cannot read apple_auth_tokens');

reset role;
create temp table apple_user_id on commit drop as select tests.get_supabase_uid('apple_user') as id;
delete from auth.users where id = (select id from apple_user_id);
select is((select count(*)::int from public.apple_auth_tokens), 0,
  'deleting the account removes its Apple token row');

select * from finish();
rollback;
