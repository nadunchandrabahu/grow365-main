-- Who edits 365 Coaching's details (the everyone group, "Lou's updates" in 6.1l) (6.1an; the
-- human, 2026-12-17: "i want the following users only to have access to change the group name,
-- description and photo of the group "365 Coaching" - previously known as "Lou's updates". - user
-- 1: lou@grow365.net, and nadun.c.97@gmail.com").
-- The accounts with the two named addresses, once confirmed, change the everyone group's name,
-- description and picture (the RPC bodies and the picture folder), and nothing else about it.
-- Nobody else does, and the two get no say over any other group. Rolled back at the end.
begin;
select plan(33);

create function pg_temp.everyone() returns uuid language sql stable as $$
  select g.id from public.groups g where g.everyone;
$$;
-- Signs someone up the way the app does (terms accepted), unconfirmed.
create function pg_temp.sign_up(p_name text, p_email text) returns uuid language sql as $$
  select tests.create_supabase_user(p_name, p_email, null,
    jsonb_build_object('terms_accepted', true, 'display_name', p_name));
$$;
create function pg_temp.confirm(p_name text) returns void language sql as $$
  update auth.users set email_confirmed_at = '2026-12-17 09:00Z' where id = tests.get_supabase_uid(p_name);
$$;
-- A picture path in the everyone group's folder, as the app makes them.
create function pg_temp.pic(p_n int) returns text language sql stable as $$
  select pg_temp.everyone()::text || '/' || lpad(p_n::text, 8, '0') || '-0000-4000-8000-000000000000.jpg';
$$;
create temp table ids as select pg_temp.everyone() as everyone, null::uuid as amys;
grant select on ids to authenticated, anon;
grant execute on function pg_temp.everyone(), pg_temp.pic(int) to authenticated, anon;

-- The list -----------------------------------------------------------------------------------------
-- The local seed adds Bob (bob@test.local) for the groups-editor flow; no other project has him.
select results_eq(
  $$ select email from private.everyone_editor_emails where email not like '%@test.local' order by email $$,
  $$ values ('lou@grow365.net'::text), ('nadun.c.97@gmail.com'::text) $$,
  'the editors are the two addresses the human named');
select is(
  (select count(*)::int from pg_policies where schemaname = 'private' and tablename = 'everyone_editor_emails'), 0,
  'the list has no policies: only the server reads it');
select ok(
  not has_table_privilege('authenticated', 'private.everyone_editor_emails', 'select')
  and not has_table_privilege('anon', 'private.everyone_editor_emails', 'select'),
  'clients can''t read the list');

select pg_temp.sign_up('lou', 'lou@grow365.net');
select pg_temp.sign_up('amy', 'amy@example.com');
select pg_temp.confirm('amy');
-- A social sign-in arrives confirmed, in any letter case.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data,
                        created_at, updated_at)
values ('00000000-0000-4000-8000-0000000c0de2', 'Nadun.C.97@Gmail.com', '2026-12-17 09:00Z',
        '{"full_name": "Nadun"}', '{"provider": "google"}', now(), now());

-- Amy's own group, for "no say over other groups".
select tests.authenticate_as('amy');
select lives_ok($$ select public.create_group('Amy''s circle', 'Friends from church', null) $$,
  'amy starts a group of her own');
select tests.clear_authentication();
reset role;
update ids set amys = (select g.id from public.groups g where g.name = 'Amy''s circle');

-- Not confirmed yet ------------------------------------------------------------------------------
select tests.authenticate_as('lou');
select is(public.can_edit_group_details(pg_temp.everyone()), false,
  'a named address that isn''t confirmed yet can''t edit 365 Coaching');
select throws_ok($$ select public.update_group((select everyone from ids), 'New name', '') $$,
  'P0001', 'NOT_GROUP_ADMIN', '…and its rename is refused');
select tests.clear_authentication();
reset role;
select pg_temp.confirm('lou');

-- Name and description ----------------------------------------------------------------------------
select tests.authenticate_as('lou');
select is(public.can_edit_group_details(pg_temp.everyone()), true,
  'once confirmed, lou@grow365.net can edit 365 Coaching');
select lives_ok(
  $$ select public.update_group((select everyone from ids), '  365 Coaching  ', 'Ideas for following Jesus every day.') $$,
  'lou renames and describes it');
select tests.clear_authentication();
reset role;
select results_eq(
  $$ select name, description from public.groups where everyone $$,
  $$ values ('365 Coaching'::text, 'Ideas for following Jesus every day.'::text) $$,
  '…and the group has the new name (trimmed) and description');

-- The social account isn't in the helpers' list, so act as it directly.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000c0de2","role":"authenticated"}', true);
select is(public.can_edit_group_details(pg_temp.everyone()), true,
  'a social sign-in with the other named address can edit it, whatever the letter case');
select lives_ok($$ select public.update_group((select everyone from ids), '365 Coaching', 'Stay connected.') $$,
  '…and saves a new description');
reset role;
select tests.clear_authentication();
reset role;

select tests.authenticate_as('amy');
select is(public.can_edit_group_details(pg_temp.everyone()), false,
  'any other confirmed account can''t edit 365 Coaching');
select throws_ok($$ select public.update_group((select everyone from ids), 'Amy''s now', '') $$,
  'P0001', 'NOT_GROUP_ADMIN', '…and its rename is refused');
select tests.clear_authentication();
reset role;
select is((select name from public.groups where everyone), '365 Coaching',
  '…and the name is unchanged');

select tests.authenticate_as('lou');
select throws_ok($$ select public.update_group((select everyone from ids), '   ', '') $$,
  'P0001', 'INVALID_INPUT', 'an editor still can''t save an empty name');
select tests.clear_authentication();
reset role;

-- The picture -------------------------------------------------------------------------------------
select tests.authenticate_as('lou');
select ok(private.manages_group_folder(pg_temp.everyone()::text),
  'an editor may use 365 Coaching''s picture folder');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('group-images', pg_temp.pic(1)) $$,
  'an editor uploads a picture into it');
select lives_ok($$ select public.set_group_image((select everyone from ids), pg_temp.pic(1)) $$,
  '…and makes it the group''s picture');
select tests.clear_authentication();
reset role;
select is((select image_path from public.groups where everyone), pg_temp.pic(1),
  '…which the group now shows');

select tests.authenticate_as('amy');
select ok(not private.manages_group_folder(pg_temp.everyone()::text),
  'anyone else may not use the folder');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('group-images', pg_temp.pic(2)) $$,
  '42501', null, '…or upload into it');
select throws_ok($$ select public.set_group_image((select everyone from ids), null) $$,
  'P0001', 'NOT_GROUP_ADMIN', '…or remove the picture');
select is((select count(*)::int from storage.objects where bucket_id = 'group-images' and name = pg_temp.pic(1)), 0,
  '…or see its file in storage');
select tests.clear_authentication();
reset role;

select tests.authenticate_as('lou');
select is((select count(*)::int from storage.objects where bucket_id = 'group-images' and name = pg_temp.pic(1)), 1,
  'an editor sees the file, to remove it after a change');
select lives_ok($$ select public.set_group_image((select everyone from ids), null) $$,
  'an editor removes the picture');
-- The Storage API sets this before a delete; set here to reach the policies.
set local storage.allow_delete_query = 'true';
with d as (delete from storage.objects where bucket_id = 'group-images' and name = pg_temp.pic(1) returning 1)
select is(count(*)::int, 1, '…and its file') from d;
select tests.clear_authentication();
reset role;

-- Nothing else ------------------------------------------------------------------------------------
select tests.authenticate_as('lou');
select throws_ok($$ select public.set_group_password((select everyone from ids), 'secret123') $$,
  'P0001', 'NOT_GROUP_ADMIN', 'an editor can''t give 365 Coaching a password');
select throws_ok($$ select public.delete_group((select everyone from ids)) $$,
  'P0001', null, '…or delete it');
select is(public.can_edit_group_details((select amys from ids)), false,
  'an editor has no say over someone else''s group');
select throws_ok($$ select public.update_group((select amys from ids), 'Lou''s now', '') $$,
  'P0001', 'NOT_GROUP_ADMIN', '…and can''t rename it');
select tests.clear_authentication();
reset role;

select tests.authenticate_as('amy');
select is(public.can_edit_group_details((select amys from ids)), true,
  'a group''s owner can still edit their own group');
select tests.clear_authentication();
reset role;

-- Moving address, and anon -------------------------------------------------------------------------
update auth.users set email = 'lou.fortier@example.com' where id = tests.get_supabase_uid('lou');
select tests.authenticate_as('lou');
select is(public.can_edit_group_details(pg_temp.everyone()), false,
  'an editor who moves to another address stops being one');
select tests.clear_authentication();
reset role;

set local role anon;
select throws_ok($$ select public.can_edit_group_details('00000000-0000-4000-8000-00000000a000') $$,
  '42501', null, 'anon can''t ask');
reset role;

select * from finish();
rollback;
