-- Group pictures (task 6.1c; SPEC R5, R6, §4, §5, §10.4).
--   - groups.image_path: `{group_id}/{uuid}.jpg` in the group-images bucket, or null.
--   - group-images bucket: public read by URL; the owner and admins upload into the group's folder;
--     they and moderators see and delete its files; nobody updates them.
--   - set_group_image: owner or admin sets or clears; moderators only clear.
--   - resolve_report 'remove_group_image': a moderator clears a reported group's picture.
-- RPC bodies run as the server; storage and the public wrapper run as clients.
begin;
select plan(66);

-- ola owns g1; ada is its admin; max is a member; nia owns g2 and isn't in g1; moe is a moderator.
select tests.create_grow365_user('ola', 'Ola', 'UTC');
select tests.create_grow365_user('ada', 'Ada', 'UTC');
select tests.create_grow365_user('max', 'Max', 'UTC');
select tests.create_grow365_user('nia', 'Nia', 'UTC');
select tests.create_grow365_user('moe', 'Moe', 'UTC');
update public.profiles set is_moderator = true where id = tests.get_supabase_uid('moe');

create function pg_temp.u(p_name text) returns uuid language sql stable as $$
  select tests.get_supabase_uid(p_name);
$$;
create temp table g (name text primary key, id uuid);
create function pg_temp.gid(p_name text) returns uuid language sql stable as $$ select id from g where name = p_name $$;
-- A file path in a group's folder: `{group_id}/0000000n-0000-4000-8000-000000000000.jpg`.
create function pg_temp.f(p_group text, p_n int) returns text language sql stable as $$
  select pg_temp.gid(p_group)::text || '/' || lpad(p_n::text, 8, '0') || '-0000-4000-8000-000000000000.jpg';
$$;
-- Group image paths as clients see them, for one group.
create function pg_temp.files(p_group text) returns bigint language sql stable as $$
  select count(*) from storage.objects
   where bucket_id = 'group-images' and name like pg_temp.gid(p_group)::text || '/%';
$$;

insert into g values ('g1', private.create_group(pg_temp.u('ola'), 'Psalms Group', '', null, '2026-11-18 08:00Z'));
insert into g values ('g2', private.create_group(pg_temp.u('nia'), 'Other Group', '', null, '2026-11-18 08:00Z'));
select private.join_group(pg_temp.u('ada'), pg_temp.gid('g1'), null, '2026-11-18 08:01Z');
select private.join_group(pg_temp.u('max'), pg_temp.gid('g1'), null, '2026-11-18 08:02Z');
select private.set_group_admin(pg_temp.u('ola'), pg_temp.gid('g1'), pg_temp.u('ada'), true);

-- Schema ------------------------------------------------------------------------------------------
select has_column('public', 'groups', 'image_path', 'groups has image_path');
select results_eq(
  $$ select id, public, file_size_limit, allowed_mime_types
       from storage.buckets where id = 'group-images' $$,
  $$ values ('group-images'::text, true, 1048576::bigint, array['image/jpeg']::text[]) $$,
  'group-images: public read, 1 MB, JPEG only'
);
select is(
  (select string_agg(p.cmd || ' ' || array_to_string(p.roles, ','), '; ' order by p.cmd)
     from pg_policies p
    where p.schemaname = 'storage' and p.tablename = 'objects'
      and (coalesce(p.qual, '') || coalesce(p.with_check, '')) like '%group-images%'),
  'DELETE authenticated; INSERT authenticated; SELECT authenticated',
  'group-images has insert, select and delete policies for signed-in users only (no update, none for anon)'
);
-- Postgres only lets a user delete rows its SELECT policy shows, so the row counts below would
-- pass even if the DELETE policy lost its checks. Check each expression on its own.
select is(
  (select count(*) from pg_policies p
    where p.schemaname = 'storage' and p.tablename = 'objects'
      and (coalesce(p.qual, '') || coalesce(p.with_check, '')) like '%group-images%'
      and coalesce(p.qual, p.with_check) like '%array_length(storage.foldername(name), 1) = 1%'
      and coalesce(p.qual, p.with_check) like '%manages_group_folder((storage.foldername(name))[1])%'),
  3::bigint,
  'every group-images policy limits it to files directly in a folder the caller manages (or moderates)'
);
select is(
  (select count(*) from pg_policies p
    where p.schemaname = 'storage' and p.tablename = 'objects'
      and (coalesce(p.qual, '') || coalesce(p.with_check, '')) like '%group-images%'
      and coalesce(p.qual, p.with_check) like '%is_moderator()%'),
  2::bigint,
  'moderators are only in the select and delete policies (they never upload)'
);
select throws_ok(
  format($$ update public.groups set image_path = %L where id = %L $$, pg_temp.f('g2', 1), pg_temp.gid('g1')),
  '23514', null, 'a group''s picture must be in its own folder'
);
select throws_ok(
  format($$ update public.groups set image_path = %L where id = %L $$,
         pg_temp.gid('g1')::text || '/picture.png', pg_temp.gid('g1')),
  '23514', null, 'and named {uuid}.jpg'
);
select ok(not private.manages_group_folder('not-a-group'), 'manages_group_folder is false for a folder that isn''t a group id');

-- Uploads (storage.objects as clients) -----------------------------------------------------------
-- nia's g2 already has a file, as the Storage API would store it.
insert into storage.objects (bucket_id, name) values ('group-images', pg_temp.f('g2', 1));
create temp table paths as
  select pg_temp.f('g1', 1) as ola1, pg_temp.f('g1', 2) as ada2, pg_temp.f('g1', 3) as max3,
         pg_temp.f('g1', 4) as nia4, pg_temp.f('g1', 5) as moe5, pg_temp.f('g2', 1) as g2_1,
         pg_temp.f('g1', 6) as ghost, pg_temp.gid('g1')::text as g1, pg_temp.gid('g2')::text as g2;
grant select on paths to authenticated, anon;

select tests.authenticate_as('ola');
select lives_ok($$ insert into storage.objects (bucket_id, name) select 'group-images', ola1 from paths $$,
  '10.4 owner uploads a group picture → allowed');
select throws_ok($$ insert into storage.objects (bucket_id, name) select 'group-images', g2 || '/' || split_part(ola1, '/', 2) from paths $$,
  '42501', null, '10.4 owner uploads into another group''s folder → refused');
select throws_ok($$ insert into storage.objects (bucket_id, name) select 'group-images', g1 || '/nested/' || split_part(ola1, '/', 2) from paths $$,
  '42501', null, 'not into a subfolder of the group''s folder');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('group-images', 'loose.jpg') $$,
  '42501', null, 'not outside any folder');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('group-images', 'not-a-group/x.jpg') $$,
  '42501', null, 'a folder that isn''t a group id is refused, not an error');
select tests.clear_authentication();
reset role;

select tests.authenticate_as('ada');
select lives_ok($$ insert into storage.objects (bucket_id, name) select 'group-images', ada2 from paths $$,
  '10.4 admin uploads a group picture → allowed');
select tests.clear_authentication();
reset role;

select tests.authenticate_as('max');
select throws_ok($$ insert into storage.objects (bucket_id, name) select 'group-images', max3 from paths $$,
  '42501', null, '10.4 member uploads a group picture → refused');
select is((select count(*) from storage.objects where bucket_id = 'group-images'), 0::bigint,
  'a member lists none of the group''s files (public URLs only)');
select tests.clear_authentication();
reset role;

select tests.authenticate_as('nia');
select throws_ok($$ insert into storage.objects (bucket_id, name) select 'group-images', nia4 from paths $$,
  '42501', null, '10.4 non-member uploads a group picture → refused');
select results_eq($$ select name from storage.objects where bucket_id = 'group-images' $$,
  $$ select g2_1 from paths $$,
  'an owner lists only their own group''s files');
select tests.clear_authentication();
reset role;

select tests.authenticate_as('moe');
select throws_ok($$ insert into storage.objects (bucket_id, name) select 'group-images', moe5 from paths $$,
  '42501', null, 'a moderator can''t upload group pictures');
select is((select count(*) from storage.objects where bucket_id = 'group-images'), 3::bigint,
  'a moderator sees every group''s files');
select tests.clear_authentication();
reset role;

set local role anon;
select throws_ok($$ insert into storage.objects (bucket_id, name) select 'group-images', ghost from paths $$,
  '42501', null, 'anon can''t upload group pictures');
select is((select count(*) from storage.objects where bucket_id = 'group-images'), 0::bigint,
  'anon lists nothing');
reset role;

select tests.authenticate_as('ola');
select is((select count(*) from storage.objects where bucket_id = 'group-images'), 2::bigint,
  'the owner lists the group''s two files');
select tests.clear_authentication();
reset role;
select tests.authenticate_as('ada');
select is((select count(*) from storage.objects where bucket_id = 'group-images'), 2::bigint,
  'an admin lists them too (to remove an old picture)');
select tests.clear_authentication();
reset role;
select tests.authenticate_as('ola');
select lives_ok($$ update storage.objects set name = (select ghost from paths) where bucket_id = 'group-images' $$,
  'an update by the owner runs…');
select tests.clear_authentication();
reset role;
select is(pg_temp.files('g1'), 2::bigint, '…but renames nothing (no update policy)');
select ok(not exists (select 1 from storage.objects where name = (select ghost from paths)),
  'the files keep their names');

-- set_group_image (RPC bodies, as the server) ----------------------------------------------------
select is(private.set_group_image(pg_temp.u('ola'), pg_temp.gid('g1'), pg_temp.f('g1', 1)), null,
  '10.4 owner sets the group picture → allowed (no previous picture)');
select is((select image_path from public.groups where id = pg_temp.gid('g1')), pg_temp.f('g1', 1),
  'the group points at the file');
select is(private.set_group_image(pg_temp.u('ada'), pg_temp.gid('g1'), pg_temp.f('g1', 2)), pg_temp.f('g1', 1),
  '10.4 admin changes the group picture → allowed, and gets the previous path back');
select throws_ok($$ select private.set_group_image(pg_temp.u('max'), pg_temp.gid('g1'), pg_temp.f('g1', 1)) $$,
  'P0001', 'NOT_GROUP_ADMIN', '10.4 member changes the group picture → NOT_GROUP_ADMIN');
select throws_ok($$ select private.set_group_image(pg_temp.u('max'), pg_temp.gid('g1'), null) $$,
  'P0001', 'NOT_GROUP_ADMIN', '10.4 member removes the group picture → NOT_GROUP_ADMIN');
select throws_ok($$ select private.set_group_image(pg_temp.u('nia'), pg_temp.gid('g1'), pg_temp.f('g1', 1)) $$,
  'P0001', 'NOT_GROUP_ADMIN', '10.4 non-member changes the group picture → NOT_GROUP_ADMIN');
select throws_ok($$ select private.set_group_image(pg_temp.u('nia'), pg_temp.gid('g1'), null) $$,
  'P0001', 'NOT_GROUP_ADMIN', '10.4 non-member removes the group picture → NOT_GROUP_ADMIN');
select throws_ok($$ select private.set_group_image(pg_temp.u('ola'), gen_random_uuid(), null) $$,
  'P0001', 'NOT_GROUP_ADMIN', 'a missing group → NOT_GROUP_ADMIN');
select throws_ok($$ select private.set_group_image(pg_temp.u('ola'), pg_temp.gid('g1'), pg_temp.f('g2', 1)) $$,
  'P0001', 'INVALID_INPUT', 'another group''s file → INVALID_INPUT');
select throws_ok($$ select private.set_group_image(pg_temp.u('ola'), pg_temp.gid('g1'), pg_temp.f('g1', 6)) $$,
  'P0001', 'INVALID_INPUT', 'a file that was never uploaded → INVALID_INPUT');
select throws_ok($$ select private.set_group_image(pg_temp.u('ola'), pg_temp.gid('g1'), pg_temp.gid('g1')::text || '/x.jpg') $$,
  'P0001', 'INVALID_INPUT', 'a path not named {uuid}.jpg → INVALID_INPUT');
select throws_ok($$ select private.set_group_image(pg_temp.u('moe'), pg_temp.gid('g1'), pg_temp.f('g1', 1)) $$,
  'P0001', 'NOT_GROUP_ADMIN', '10.4 moderator sets a group picture → NOT_GROUP_ADMIN');
select is((select image_path from public.groups where id = pg_temp.gid('g1')), pg_temp.f('g1', 2),
  'the refused calls changed nothing');

-- Signed-in users can read the picture (Discover), but not write the column directly.
select tests.authenticate_as('nia');
select is((select image_path from public.groups where id = (select g1::uuid from paths)),
  (select ada2 from paths), 'any signed-in user reads a group''s picture path (Discover)');
select throws_ok($$ update public.groups set image_path = null where id = (select g1::uuid from paths) $$,
  '42501', null, 'nobody writes image_path directly');
select tests.clear_authentication();
reset role;
create temp table as_ola as
  select format($$ select private.set_group_image(%L, %L, null) $$, pg_temp.u('ola'), pg_temp.gid('g1')) as sql;
grant select on as_ola to authenticated;
select tests.authenticate_as('nia');
select throws_ok((select sql from as_ola),
  'P0001', 'NOT_ALLOWED', 'the RPC body refuses to run for anyone but the caller');
select tests.clear_authentication();
reset role;

-- The public wrapper, as the owner.
select tests.authenticate_as('ola');
select is(public.set_group_image((select g1::uuid from paths), null), (select ada2 from paths),
  'the owner removes the picture through the public wrapper, which returns the previous path');
select tests.clear_authentication();
reset role;
select is((select image_path from public.groups where id = pg_temp.gid('g1')), null, 'the group has no picture');
set local role anon;
select throws_ok($$ select public.set_group_image(gen_random_uuid(), null) $$,
  '42501', null, 'anon can''t call set_group_image');
reset role;

-- Moderators clear pictures ----------------------------------------------------------------------
select private.set_group_image(pg_temp.u('ola'), pg_temp.gid('g1'), pg_temp.f('g1', 1));
select is(private.set_group_image(pg_temp.u('moe'), pg_temp.gid('g1'), null), pg_temp.f('g1', 1),
  '10.4 moderator removes a group picture → allowed');
select throws_ok($$ select private.set_group_image(pg_temp.u('moe'), gen_random_uuid(), null) $$,
  'P0001', 'NOT_FOUND', 'a moderator clearing a missing group → NOT_FOUND');

-- resolve_report 'remove_group_image'.
select private.set_group_image(pg_temp.u('ola'), pg_temp.gid('g1'), pg_temp.f('g1', 2));
create temp table r as
  select private.report_content(pg_temp.u('max'), 'group', pg_temp.gid('g1'), 'Unsuitable picture', '2026-11-18 09:00Z') as group_report,
         private.report_content(pg_temp.u('max'), 'user', pg_temp.u('ola'), 'Testing', '2026-11-18 09:01Z') as user_report;
select throws_ok($$ select private.resolve_report(pg_temp.u('ola'), (select group_report from r), 'remove_group_image', null, '2026-11-18 10:00Z') $$,
  'P0001', 'NOT_ALLOWED', 'only moderators resolve reports');
select throws_ok($$ select private.resolve_report(pg_temp.u('moe'), (select user_report from r), 'remove_group_image', null, '2026-11-18 10:00Z') $$,
  'P0001', 'INVALID_INPUT', 'remove_group_image is for group reports only');
select lives_ok($$ select private.resolve_report(pg_temp.u('moe'), (select group_report from r), 'remove_group_image', null, '2026-11-18 10:00Z') $$,
  '10.4 moderator removes a reported group''s picture → allowed');
select is((select image_path from public.groups where id = pg_temp.gid('g1')), null, 'the picture is cleared');
select results_eq(
  $$ select status, outcome, resolved_by from public.reports where id = (select group_report from r) $$,
  $$ values ('actioned'::text, 'picture_removed'::text, pg_temp.u('moe')) $$,
  'and the report is actioned by the moderator'
);
select is((select status from public.reports where id = (select user_report from r)), 'open',
  'other reports stay open');

-- Deleting files (the Storage API sets storage.allow_delete_query; set here to reach RLS) ---------
set local storage.allow_delete_query = 'true';
select tests.authenticate_as('max');
select lives_ok($$ delete from storage.objects where bucket_id = 'group-images' $$, 'a member''s delete runs…');
select tests.clear_authentication();
reset role;
select is(pg_temp.files('g1'), 2::bigint, '…but deletes nothing');
select tests.authenticate_as('nia');
select lives_ok($$ delete from storage.objects where bucket_id = 'group-images' and name = (select ola1 from paths) $$,
  'another group''s owner''s delete runs…');
select tests.clear_authentication();
reset role;
select is(pg_temp.files('g1'), 2::bigint, '…but deletes nothing');
set local role anon;
select lives_ok($$ delete from storage.objects where bucket_id = 'group-images' $$, 'anon''s delete runs…');
reset role;
select is(pg_temp.files('g1'), 2::bigint, '…but deletes nothing');
-- A third file so the owner, an admin and a moderator each delete one.
insert into storage.objects (bucket_id, name) values ('group-images', pg_temp.f('g1', 7));
select tests.authenticate_as('ola');
select lives_ok(format($$ delete from storage.objects where bucket_id = 'group-images' and name = %L $$, (select g1 from paths) || '/00000007-0000-4000-8000-000000000000.jpg'),
  '10.4 owner deletes a group picture file → allowed');
select tests.clear_authentication();
reset role;
select is(pg_temp.files('g1'), 2::bigint, 'the owner''s delete took effect');
select tests.authenticate_as('ada');
select lives_ok($$ delete from storage.objects where bucket_id = 'group-images' and name = (select ola1 from paths) $$,
  '10.4 admin deletes a group picture file → allowed');
select tests.clear_authentication();
reset role;
select tests.authenticate_as('moe');
select lives_ok($$ delete from storage.objects where bucket_id = 'group-images' and name = (select ada2 from paths) $$,
  '10.4 moderator deletes a group picture file → allowed');
select tests.clear_authentication();
reset role;
reset storage.allow_delete_query;
select is(pg_temp.files('g1'), 0::bigint, 'both g1 files are gone');
select is(pg_temp.files('g2'), 1::bigint, 'g2''s file is untouched');

select * from finish();
rollback;
