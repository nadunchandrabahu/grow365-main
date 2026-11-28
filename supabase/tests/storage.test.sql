-- Storage buckets (SPEC §4; task 2.2: study-covers). Public read; only the server writes, through
-- ingest-study (service role) or a signed upload URL it issued. avatars arrives in 5.1.
begin;
select plan(8);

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

select * from finish();
rollback;
