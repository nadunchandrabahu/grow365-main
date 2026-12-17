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
      ('00000000-0000-4000-8000-00000000ca10'::uuid, 'carol@test.local', 'Carol', 'Pacific/Honolulu'),
      -- Task 4.4: a moderator for the local moderation queue.
      ('00000000-0000-4000-8000-000000000d0d'::uuid, 'mod@test.local', 'Moderator', 'UTC')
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
-- Home redesign (2026-12-01): each has a summary near the Form's 300-character limit, so the home
-- card's clamp and its More sheet are exercised.
insert into public.studies (study_date, title, express_url, scripture_ref, summary)
select d::date,
       'Sample study for ' || to_char(d, 'FMDay FMDD FMMonth'),
       'https://new.express.adobe.com/webpage/elcHmRtsp0EJh',
       'Psalm 1',
       'Blessed is the one who delights in the law of the Lord. Like a tree planted by streams of '
         || 'water, they bear fruit in season and their leaf does not wither. Today we look at what '
         || 'it means to put down deep roots, and how a daily rhythm of reading shapes who we become.'
  from generate_series(current_date - 10, current_date + 3, interval '1 day') as d;

-- 6.1g (SPEC R14): two specials, away from the daily dates above. One is open now (14 days either
-- side of its date) and one opens later, for the specials flow (it shifts the dates to see the
-- quiet card with "Next"). No summary or cover, like a quick Form answer.
insert into public.studies (study_date, title, express_url, scripture_ref, special_label)
values
  (current_date + 7, 'Sample Christmas special',
   'https://new.express.adobe.com/webpage/elcHmRtsp0EJh', 'Luke 2:1-20', 'Christmas'),
  (current_date + 60, 'Sample Easter special',
   'https://new.express.adobe.com/webpage/elcHmRtsp0EJh', 'Luke 24:1-12', 'Easter');

-- Task 4.2: one open group and one locked group (password 'grow365-test', local only), both
-- started by Bob (SPEC §11). Carol is in the open one, so it shows 2 members. Maestro joins them
-- with brand-new accounts. member_count is kept by its trigger.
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

-- Task 4.3: a group with a conversation for the two-person Maestro flow (alice and bob, SPEC §11):
-- Bob started it, Alice and Carol are in it. Bob's message links today's study; Carol asks a
-- question and Bob replies. Times are a few hours back so nothing is still editable.
insert into public.groups (id, name, description, owner_id, has_password)
values
  ('00000000-0000-4000-8000-00000000f003', 'Thursday Night Study',
   'Alice, Bob and Carol talking through the week’s studies.',
   '00000000-0000-4000-8000-000000000b0b', false);
insert into public.group_members (group_id, user_id, role, joined_at)
values
  ('00000000-0000-4000-8000-00000000f003', '00000000-0000-4000-8000-000000000b0b', 'owner',
   now() - interval '7 days'),
  ('00000000-0000-4000-8000-00000000f003', '00000000-0000-4000-8000-00000000a11c', 'member',
   now() - interval '6 days'),
  ('00000000-0000-4000-8000-00000000f003', '00000000-0000-4000-8000-00000000ca10', 'member',
   now() - interval '5 days');
insert into public.group_posts (id, group_id, author_id, kind, study_id, parent_id, body, created_at)
values
  ('00000000-0000-4000-8000-0000000e0001', '00000000-0000-4000-8000-00000000f003',
   '00000000-0000-4000-8000-00000000ca10', 'question', null, null,
   'How do you keep reading on busy days? I keep falling behind.', now() - interval '3 hours'),
  ('00000000-0000-4000-8000-0000000e0002', '00000000-0000-4000-8000-00000000f003',
   '00000000-0000-4000-8000-000000000b0b', 'message',
   (select id from public.studies where study_date = current_date), null,
   'Today’s study was a good one. The last section stayed with me all morning.',
   now() - interval '2 hours'),
  ('00000000-0000-4000-8000-0000000e0003', '00000000-0000-4000-8000-00000000f003',
   '00000000-0000-4000-8000-000000000b0b', 'message', null,
   '00000000-0000-4000-8000-0000000e0001',
   'I read it with my first coffee, before I open anything else.', now() - interval '1 hour');

-- Task 4.4: mod@test.local is a moderator, and new reports call the local notify-report function
-- (trigger reports_notify_moderators). Local-only values: the secret matches NOTIFY_REPORT_SECRET in
-- the gitignored supabase/functions/.env. Locally there's no Brevo key, so the function answers
-- EMAIL_NOT_CONFIGURED and sends nothing. Cloud projects set their own Vault values (SETUP).
update public.profiles set is_moderator = true where id = '00000000-0000-4000-8000-000000000d0d';
select vault.create_secret('http://supabase_kong_grow365:8000/functions/v1/notify-report',
                           'notify_report_url');
select vault.create_secret('local-notify-report-secret', 'notify_report_secret');

-- 6.1aa: the daily job for closed accounts calls the local purge-closed-accounts function. The secret
-- matches PURGE_CLOSED_ACCOUNTS_SECRET in the gitignored supabase/functions/.env. Cloud projects set
-- their own Vault values (SETUP).
select vault.create_secret('http://supabase_kong_grow365:8000/functions/v1/purge-closed-accounts',
                           'purge_closed_accounts_url');
select vault.create_secret('local-purge-closed-accounts-secret', 'purge_closed_accounts_secret');

-- 6.1l: locally, Bob may post in Lou's updates (every seed user joined it at sign-up), so the
-- groups-lou flow can show an update arrive. The cloud projects' posters are the human's to name.
insert into public.group_posters (group_id, user_id)
values ('00000000-0000-4000-8000-00000000a000', '00000000-0000-4000-8000-000000000b0b');

-- 6.1an: locally, Bob may also change its name, description and picture, so the groups-editor flow
-- can show it. The cloud projects' editors are the two addresses in the migration.
insert into private.everyone_editor_emails (email) values ('bob@test.local');

-- 2026-12-15: links in Lou's updates. The previews the link-preview function would save while a
-- poster writes, so the groups-lou flow can show a page card and a YouTube video (the first video
-- on YouTube, a stable, embeddable one). Local only, like the rest of this file.
insert into public.link_previews (url, kind, title, description, image_url, site_name)
values
  ('https://youtu.be/jNQXAC9IVRw', 'video', 'Me at the zoo', 'jawed',
   'https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg', 'YouTube'),
  ('https://www.example.org/easter', 'page', 'Easter Sunday at Grow',
   'Join us for a morning of worship, readings and breakfast together. Everyone is welcome.',
   'https://picsum.photos/seed/grow365-easter/1200/630', 'Grow Ministries');

-- A Facebook reel (2026-12-15), as link-preview saves it after resolving the share link: a public,
-- embeddable Desiring God video (vertical, 1080 × 1920). No picture: Facebook's are signed links
-- that expire, so the card's own poster shows, as it will once a real one expires.
insert into public.link_previews
  (url, kind, title, description, image_url, site_name, facebook_video_id, video_aspect)
values
  ('https://www.facebook.com/share/r/1CpdAsbuF9/', 'video',
   'Israel expected a warrior. But they didn’t expect the warrior we meet in Jesus.', null, null,
   'Facebook', '1524370369546414', 0.5625);

-- A Clapper video (2026-12-15), as link-preview saves it from the page's og:video: Dr Lou's own
-- Genesis 41 study (vertical, 375 × 666). Clapper's files are plain, public .mp4s that don't
-- expire, so the poster is kept too.
insert into public.link_previews
  (url, kind, title, description, image_url, site_name, clapper_video_url, video_aspect)
values
  ('https://www.clapperapp.com/video/b4JopkxYn30zgQKm', 'video',
   'Grow365 Bible study from Genesis 41', null,
   'https://v13.myclapper.com/cdn-cgi/image/width=720,quality=90/video_cover_aws/KjJ5qmbNJp/b9f7e92c-801f-11ec-a0c7-0242ac110002.jpg',
   'Clapper', 'https://d-1.myclapper.com/watermark_video_aws/KjJ5qmbNJp/04ec8eec-8020-11ec-b38b-0242ac110002.mp4',
   0.5630631);

-- An Instagram reel (2026-12-15), as link-preview saves it after following the share link to its
-- post and reading Instagram's embed page: grow365net's own Acts 28 study (vertical, 720 × 1280).
-- No picture: Instagram's are signed links that expire, so the card's own poster shows, as it will
-- once a real one expires.
insert into public.link_previews
  (url, kind, title, description, image_url, site_name, instagram_code, video_aspect)
values
  ('https://www.instagram.com/share/GI4NGLnCP', 'video',
   'Today’s Bible study from Acts 28', null, null, 'Instagram', 'CVyZ5ZOhCYI', 0.5625);
