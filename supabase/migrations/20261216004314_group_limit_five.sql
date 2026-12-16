-- 6.1z (the human's request, 2026-12-16): a person can own up to 5 groups, down from 10 (R5).
-- Only the number changes; the rest of create_group is as in 20261129195138_groups.sql.
-- Groups owned count however they came to be (started, or made owner); Lou's updates has no
-- owner and never counts. Someone who owns more keeps their groups but can't start another.
create or replace function private.create_group(
  p_user uuid,
  p_name text,
  p_description text,
  p_password text,
  p_now timestamptz
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(p_name);
  v_description text := coalesce(btrim(p_description), '');
  v_id uuid;
begin
  perform private.assert_caller(p_user);
  if not private.valid_group_fields(v_name, v_description)
     or (p_password is not null and not private.valid_group_password(p_password)) then
    raise exception 'INVALID_INPUT';
  end if;
  -- One create at a time per user, so two quick ones can't both pass the limit.
  perform 1 from public.profiles p where p.id = p_user for update;
  if (select count(*) from public.groups g where g.owner_id = p_user) >= 5 then
    raise exception 'GROUP_LIMIT';
  end if;
  insert into public.groups (name, description, owner_id, has_password, created_at, updated_at)
  values (v_name, v_description, p_user, p_password is not null, p_now, p_now)
  returning id into v_id;
  if p_password is not null then
    insert into public.group_secrets (group_id, password_hash)
    values (v_id, extensions.crypt(p_password, extensions.gen_salt('bf', 10)));
  end if;
  insert into public.group_members (group_id, user_id, role, joined_at)
  values (v_id, p_user, 'owner', p_now);
  return v_id;
end;
$$;
-- create or replace keeps the grants; restated so this file says who may run it.
revoke execute on function private.create_group(uuid, text, text, text, timestamptz) from public, anon;
grant execute on function private.create_group(uuid, text, text, text, timestamptz) to authenticated;
