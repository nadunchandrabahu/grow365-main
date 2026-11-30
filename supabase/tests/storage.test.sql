-- Storage buckets (SPEC §4).
--   - study-covers (task 2.2): public read; only the server writes, through ingest-study (service
--     role) or a signed upload URL it issued.
--   - avatars (task 5.1, R8): public read by URL; a signed-in user writes, lists and deletes only
--     files directly inside their own folder `{user_id}/`.
begin;
select plan(29);

select results_eq(
  $$ select id, public, file_size_limit, allowed_mime_types
       from storage.buckets where id = 'study-covers' $$,
  $$ values ('study-covers'::text, true, 5242880::bigint, array['image/jpeg', 'image/png', 'image/webp']::text[]) $$,
  'study-covers: public read, 5 MB, JPEG/PNG/WebP only (raised from 3 MB, 2026-11-29)'
);

-- No client may write covers: no storage.objects policies for this bucket.
select is_empty(
  $$ select policyname from pg_policies
      where schemaname = 'storage' and tablename = 'objects'
        and (coalesce(qual, '') || coalesce(with_check, '')) like '%study-covers%' $$,
  'no storage policies mention study-covers (clients never write it)'
);

select tests.create_grow365_user('gina', 'Gina', 'UTC');
insert into storage.objects (bucket_id, name, owner_id) values ('study-covers', '2026-12-01.jpg', null);

select tests.authenticate_as('gina');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('study-covers', '2026-12-02.jpg') $$,
  '42501', null, 'a signed-in user cannot upload a cover'
);
select is(
  (select count(*) from storage.objects where bucket_id = 'study-covers' and name = '2026-12-01.jpg'),
  0::bigint, 'a signed-in user cannot list cover objects through the table (public URLs only)'
);
select lives_ok(
  $$ update storage.objects set name = 'x.jpg' where bucket_id = 'study-covers' $$,
  'an update by a signed-in user runs…'
);
select throws_ok(
  $$ delete from storage.objects where bucket_id = 'study-covers' $$,
  '42501', null, 'a signed-in user cannot delete covers (Storage blocks direct deletes)'
);
select tests.clear_authentication();
reset role;
select results_eq(
  $$ select count(*) filter (where name = '2026-12-01.jpg'), count(*) filter (where name = 'x.jpg')
       from storage.objects where bucket_id = 'study-covers' $$,
  $$ values (1::bigint, 0::bigint) $$,
  '…but changed nothing (RLS hides every row from clients)'
);

set local role anon;
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('study-covers', 'anon.jpg') $$,
  '42501', null, 'anon cannot upload a cover'
);
reset role;

-- avatars (task 5.1, R8) ---------------------------------------------------------------------

select results_eq(
  $$ select id, public, file_size_limit, allowed_mime_types
       from storage.buckets where id = 'avatars' $$,
  $$ values ('avatars'::text, true, 1048576::bigint, array['image/jpeg', 'image/png', 'image/webp']::text[]) $$,
  'avatars: public read, 1 MB, JPEG/PNG/WebP only (R8)'
);

select is(
  (select string_agg(p.cmd || ' ' || array_to_string(p.roles, ','), '; ' order by p.cmd)
     from pg_policies p
    where p.schemaname = 'storage' and p.tablename = 'objects'
      and (coalesce(p.qual, '') || coalesce(p.with_check, '')) like '%avatars%'),
  'DELETE authenticated; INSERT authenticated; SELECT authenticated; UPDATE authenticated',
  'avatars has exactly one policy per operation, all for signed-in users only (none for anon)'
);

-- Postgres only lets a user update or delete rows its SELECT policy shows, so the row-count checks
-- below would pass even if the UPDATE or DELETE policy itself dropped the folder check. Check every
-- avatars policy expression is scoped to the caller's own folder, so each stands on its own.
select is(
  (select count(*) from pg_policies p
    where p.schemaname = 'storage' and p.tablename = 'objects'
      and (coalesce(p.qual, '') || coalesce(p.with_check, '')) like '%avatars%'
      and coalesce(p.qual, p.with_check) like '%foldername(name)%auth.uid()%'
      and (p.with_check is null or p.with_check like '%foldername(name)%auth.uid()%')
      and (p.qual is null or p.qual like '%array_length(storage.foldername(name), 1) = 1%')),
  4::bigint,
  'every avatars policy (USING and WITH CHECK) limits it to files directly in the caller''s folder'
);

select tests.create_grow365_user('ivan', 'Ivan', 'UTC');

-- Files that exist before the checks: one in Gina's folder, one in Ivan's (as the Storage API
-- would store them, through the service role).
insert into storage.objects (bucket_id, name)
values ('avatars', tests.get_supabase_uid('gina')::text || '/gina-old.jpg'),
       ('avatars', tests.get_supabase_uid('ivan')::text || '/ivan.jpg');

select tests.authenticate_as('gina');

select lives_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('avatars', %L) $$,
         tests.get_supabase_uid('gina')::text || '/gina-new.jpg'),
  'a user uploads into their own folder'
);
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('avatars', %L) $$,
         tests.get_supabase_uid('ivan')::text || '/planted.jpg'),
  '42501', null, 'a user cannot upload into another user''s folder'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('avatars', 'loose.jpg') $$,
  '42501', null, 'a user cannot upload outside any folder'
);
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('avatars', %L) $$,
         tests.get_supabase_uid('gina')::text || '/nested/deeper.jpg'),
  '42501', null, 'a user cannot upload into a subfolder of their own folder'
);
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('avatars', %L) $$,
         'not-a-user/' || tests.get_supabase_uid('gina')::text || '.jpg'),
  '42501', null, 'a folder named after the user deeper in the path does not count'
);

select results_eq(
  $$ select name from storage.objects where bucket_id = 'avatars' order by name $$,
  format($$ values (%L::text), (%L::text) $$,
         tests.get_supabase_uid('gina')::text || '/gina-new.jpg',
         tests.get_supabase_uid('gina')::text || '/gina-old.jpg'),
  'a user lists only their own avatar files (not Ivan''s)'
);

select lives_ok(
  format($$ update storage.objects set name = %L where bucket_id = 'avatars' and name = %L $$,
         tests.get_supabase_uid('gina')::text || '/gina-renamed.jpg',
         tests.get_supabase_uid('gina')::text || '/gina-new.jpg'),
  'a user renames a file inside their own folder'
);
select throws_ok(
  format($$ update storage.objects set name = %L where bucket_id = 'avatars' and name = %L $$,
         tests.get_supabase_uid('ivan')::text || '/moved.jpg',
         tests.get_supabase_uid('gina')::text || '/gina-renamed.jpg'),
  '42501', null, 'a user cannot move their file into another user''s folder'
);
select lives_ok(
  format($$ update storage.objects set name = %L where bucket_id = 'avatars' and name = %L $$,
         tests.get_supabase_uid('gina')::text || '/taken.jpg',
         tests.get_supabase_uid('ivan')::text || '/ivan.jpg'),
  'an update of another user''s file runs…'
);

-- Direct deletes are blocked by Storage's own guard unless this is set (the Storage API sets it).
-- Setting it here lets the test reach the RLS policy, which is what decides.
set local storage.allow_delete_query = 'true';
select lives_ok(
  format($$ delete from storage.objects where bucket_id = 'avatars' and name = %L $$,
         tests.get_supabase_uid('ivan')::text || '/ivan.jpg'),
  '…and so does a delete of another user''s file…'
);
select lives_ok(
  format($$ delete from storage.objects where bucket_id = 'avatars' and name = %L $$,
         tests.get_supabase_uid('gina')::text || '/gina-old.jpg'),
  'a user deletes a file in their own folder'
);
reset storage.allow_delete_query;

select tests.clear_authentication();
reset role;
-- set_eq: the two folders are random user ids, so their order changes from run to run.
select set_eq(
  $$ select name from storage.objects where bucket_id = 'avatars' $$,
  format($$ values (%L::text), (%L::text) $$,
         tests.get_supabase_uid('gina')::text || '/gina-renamed.jpg',
         tests.get_supabase_uid('ivan')::text || '/ivan.jpg'),
  '…but Ivan''s file is unchanged and still there; Gina''s rename and delete took effect'
);

set local role anon;
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('avatars', %L) $$,
         tests.get_supabase_uid('gina')::text || '/anon.jpg'),
  '42501', null, 'anon cannot upload an avatar'
);
select is(
  (select count(*) from storage.objects where bucket_id = 'avatars'),
  0::bigint, 'anon cannot list avatars through the table (public URLs only)'
);
reset role;

-- Ivan signed in sees his own file only.
select tests.authenticate_as('ivan');
select results_eq(
  $$ select name from storage.objects where bucket_id = 'avatars' $$,
  format($$ values (%L::text) $$, tests.get_supabase_uid('ivan')::text || '/ivan.jpg'),
  'another user lists only their own file'
);
select tests.clear_authentication();
reset role;

-- profiles.avatar_path must point inside the owner's own folder (task 1.1 check, used by 5.1).
select tests.authenticate_as('gina');
select throws_ok(
  format($$ update public.profiles set avatar_path = %L where id = %L $$,
         tests.get_supabase_uid('ivan')::text || '/ivan.jpg', tests.get_supabase_uid('gina')),
  '23514', null, 'a user cannot point their avatar at another user''s file'
);
select lives_ok(
  format($$ update public.profiles set avatar_path = %L where id = %L $$,
         tests.get_supabase_uid('gina')::text || '/gina-renamed.jpg', tests.get_supabase_uid('gina')),
  'a user points their avatar at their own file'
);
select tests.clear_authentication();
reset role;
select is(
  (select avatar_path from public.profiles where id = tests.get_supabase_uid('gina')),
  tests.get_supabase_uid('gina')::text || '/gina-renamed.jpg',
  'the avatar path is saved'
);

select * from finish();
rollback;
