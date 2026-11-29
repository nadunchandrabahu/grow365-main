-- Local-only seed data (SPEC §11). Runs on `npx supabase db reset` against the local stack.
-- Never pushed to a cloud project: `supabase db push` doesn't run seeds unless asked to with
-- --include-seed, which must never be used here. Passwords below are local-only.
--
-- Task 1.2: the three test people. Task 2.1: studies. Later tasks add groups, posts and journal
-- entries.
-- Sign in with <name>@test.local and the password 'grow365-local-1'.

do $$
declare
  person record;
begin
  for person in
    select *
    from (values
      ('00000000-0000-4000-8000-00000000a11c'::uuid, 'alice@test.local', 'Alice', 'UTC'),
      ('00000000-0000-4000-8000-000000000b0b'::uuid, 'bob@test.local', 'Bob', 'Australia/Sydney'),
      ('00000000-0000-4000-8000-00000000ca10'::uuid, 'carol@test.local', 'Carol', 'Pacific/Honolulu')
    ) as t(id, email, display_name, timezone)
  loop
    -- Same columns GoTrue fills on a confirmed email sign-up. The empty strings matter: GoTrue
    -- can't read NULL in its token columns and sign-in fails with a database error.
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      email_change_token_current, phone_change, phone_change_token, reauthentication_token
    ) values (
      '00000000-0000-0000-0000-000000000000', person.id, 'authenticated', 'authenticated',
      person.email, extensions.crypt('grow365-local-1', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object(
        'display_name', person.display_name,
        'terms_accepted', true,
        'timezone', person.timezone
      ),
      now(), now(),
      '', '', '', '', '', '', '', ''
    );

    insert into auth.identities (
      id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(), person.id, person.id::text,
      jsonb_build_object('sub', person.id::text, 'email', person.email, 'email_verified', true),
      'email', now(), now(), now()
    );
  end loop;
end
$$;

-- Task 2.1: one published study a day from 10 days ago to 3 days ahead, computed at seed time, so
-- every timezone always has a yesterday, today and tomorrow (SPEC §11). All use the sample study
-- page; covers arrive with ingest-study (task 2.2).
insert into public.studies (study_date, title, express_url, scripture_ref)
select d::date,
       'Sample study for ' || to_char(d, 'FMDay FMDD FMMonth'),
       'https://new.express.adobe.com/webpage/elcHmRtsp0EJh',
       'Psalm 1'
  from generate_series(current_date - 10, current_date + 3, interval '1 day') as d;

-- Task 4.2: one open group and one locked group (password 'grow365-test', local only), both
-- started by Bob (SPEC §11). Carol is in the open one, so it shows 2 members; Alice is in neither,
-- so Maestro can join both. member_count is kept by its trigger. Posts arrive with 4.3.
insert into public.groups (id, name, description, owner_id, has_password)
values
  ('00000000-0000-4000-8000-00000000f001', 'Morning Psalms',
   'We read the day’s study before work and share one thing that stood out.',
   '00000000-0000-4000-8000-000000000b0b', false),
  ('00000000-0000-4000-8000-00000000f002', 'Romans Reading Circle',
   'A small group from church reading through the studies together. Ask Bob for the password.',
   '00000000-0000-4000-8000-000000000b0b', true);
insert into public.group_secrets (group_id, password_hash)
values ('00000000-0000-4000-8000-00000000f002',
        extensions.crypt('grow365-test', extensions.gen_salt('bf', 10)));
insert into public.group_members (group_id, user_id, role)
values
  ('00000000-0000-4000-8000-00000000f001', '00000000-0000-4000-8000-000000000b0b', 'owner'),
  ('00000000-0000-4000-8000-00000000f001', '00000000-0000-4000-8000-00000000ca10', 'member'),
  ('00000000-0000-4000-8000-00000000f002', '00000000-0000-4000-8000-000000000b0b', 'owner');
