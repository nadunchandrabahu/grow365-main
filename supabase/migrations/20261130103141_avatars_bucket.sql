-- Task 5.1: the avatars bucket (SPEC §4, R8).
--   - Public read: the app shows avatars by public URL, and paths are unguessable
--     ({user_id}/{random uuid}.jpg), so nobody can list or guess someone else's file.
--   - Signed-in users insert, update, delete and see (list) objects only directly inside their own
--     folder `{auth.uid()}/`; nothing deeper and nothing elsewhere. anon gets no policy at all.
--   - The Storage API enforces the size (1 MB) and type (JPEG, PNG, WebP) limits from the bucket.
--   - Account deletion (R10) removes the folder through the Storage API in `delete-account`.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- True when `name` is a file directly inside the caller's own folder: `{auth.uid()}/{file}`.
-- Inlined in each policy (rather than a helper function) so the planner sees auth.uid() once per
-- statement, as the Supabase rules ask.
create policy "avatars: owners see their own files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'avatars'
    and pg_catalog.array_length(storage.foldername(name), 1) = 1
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "avatars: owners upload into their own folder"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and pg_catalog.array_length(storage.foldername(name), 1) = 1
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "avatars: owners update their own files"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and pg_catalog.array_length(storage.foldername(name), 1) = 1
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and pg_catalog.array_length(storage.foldername(name), 1) = 1
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "avatars: owners delete their own files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and pg_catalog.array_length(storage.foldername(name), 1) = 1
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
