-- Task 2.2: the study-covers bucket (SPEC §4, R11). Public read (the app shows covers by public
-- URL); only the server writes, through ingest-study (service role) or a signed upload URL that
-- ingest-study issued. No storage.objects policies, so clients can't write or list it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('study-covers', 'study-covers', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
