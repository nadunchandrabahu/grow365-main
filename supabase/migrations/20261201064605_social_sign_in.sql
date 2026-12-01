-- Task 6.1: sign in with Google, Apple and Facebook (DECISIONS D7, STORE_COMPLIANCE 4.8 and
-- 5.1.1(v)).
--   - Email sign-up is unchanged: no Terms in the sign-up metadata, no account.
--   - A social sign-up has no Terms box before the account exists, so its profile is created with
--     terms_accepted_at null and the provider's name (or "Friend"). The app then shows the Terms
--     before anything else, and accept_terms() records the acceptance with the chosen name and
--     the phone's timezone.
--   - Social is recognised only by raw_app_meta_data.provider, which only Supabase Auth writes
--     (it is set before the auth.users insert for a new OAuth or ID-token user). User metadata
--     comes from the client and can never unlock the social path.
--   - apple_auth_tokens: the refresh token from exchanging Apple's authorization code at first
--     Apple sign-in (Edge Function apple-token). delete-account uses it to revoke the app's
--     access before the account goes (Apple 5.1.1(v)). Server only.

-- 1. Profiles may exist before the Terms are accepted (social sign-ups only) --------------------
alter table public.profiles alter column terms_accepted_at drop not null;

comment on column public.profiles.terms_accepted_at is
  'When the Terms were accepted. Null only for a social sign-up that has not finished (accept_terms).';

-- The providers whose new users get a profile before accepting the Terms.
create or replace function private.is_social_provider(p_provider text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_provider in ('google', 'apple', 'facebook'), false);
$$;
revoke execute on function private.is_social_provider(text) from public, anon, authenticated;

-- The provider's name for a new social profile: full_name, then name, cut to 40 characters.
-- Anything unusable (missing, blank, control characters) becomes "Friend"; the person can
-- change it on the Terms screen.
create or replace function private.social_display_name(p_meta jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_raw text := coalesce(
    nullif(pg_catalog.btrim(p_meta ->> 'full_name'), ''),
    nullif(pg_catalog.btrim(p_meta ->> 'name'), ''),
    'Friend'
  );
begin
  return private.normalise_display_name(pg_catalog.left(v_raw, 40));
exception
  when raise_exception then
    return 'Friend';
end;
$$;
revoke execute on function private.social_display_name(jsonb) from public, anon, authenticated;

-- 2. The sign-up trigger ------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_provider text := coalesce(new.raw_app_meta_data, '{}'::jsonb) ->> 'provider';
begin
  if private.is_social_provider(v_provider) then
    insert into public.profiles (id, display_name, timezone, terms_accepted_at)
    values (new.id, private.social_display_name(v_meta), 'UTC', null);
    return new;
  end if;

  if v_meta -> 'terms_accepted' is distinct from 'true'::jsonb then
    raise exception 'TERMS_NOT_ACCEPTED';
  end if;

  insert into public.profiles (id, display_name, timezone, terms_accepted_at)
  values (
    new.id,
    v_meta ->> 'display_name',
    coalesce(v_meta ->> 'timezone', 'UTC'),
    pg_catalog.now()
  );
  return new;
end;
$$;
revoke execute on function private.handle_new_user() from public, anon, authenticated;

-- 3. accept_terms -------------------------------------------------------------------------------
-- Records the Terms for the caller, with their chosen name and the phone's timezone (an invalid
-- timezone is ignored and the profile stays on UTC). Once accepted, calling it again changes
-- nothing: names change through Edit profile, timezones through set_my_timezone.
-- Errors: INVALID_DISPLAY_NAME (from the profiles guard), NOT_ALLOWED, NOT_FOUND.
create or replace function private.accept_terms(
  p_user uuid,
  p_display_name text,
  p_timezone text,
  p_now timestamptz
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_accepted timestamptz;
begin
  perform private.assert_caller(p_user);

  select p.terms_accepted_at into v_accepted
    from public.profiles p
   where p.id = p_user
     for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_accepted is not null then
    return;
  end if;

  update public.profiles
     set display_name = p_display_name,
         timezone = case when private.is_valid_timezone(p_timezone) then p_timezone else timezone end,
         terms_accepted_at = p_now
   where id = p_user;
end;
$$;
revoke execute on function private.accept_terms(uuid, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function private.accept_terms(uuid, text, text, timestamptz) to authenticated;

create or replace function public.accept_terms(p_display_name text, p_timezone text)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  select private.accept_terms((select auth.uid()), p_display_name, p_timezone, pg_catalog.now());
$$;
revoke execute on function public.accept_terms(text, text) from public, anon;
grant execute on function public.accept_terms(text, text) to authenticated;

-- 4. Apple refresh tokens (server only) ---------------------------------------------------------
-- Clients never read or write it: RLS on, no policies, no client grants (SPEC §5). Written by the
-- apple-token Edge Function and read by delete-account, both with the secret key.
create table public.apple_auth_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  refresh_token text not null check (char_length(refresh_token) between 1 and 4096),
  -- The app (bundle ID) the token was issued to; revoking must name the same one.
  client_id text not null check (client_id ~ '^[A-Za-z0-9.-]{1,155}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.apple_auth_tokens is
  'Sign in with Apple refresh tokens, for revoking at account deletion (Apple 5.1.1(v)). Server only.';
alter table public.apple_auth_tokens enable row level security;
revoke all on table public.apple_auth_tokens from anon, authenticated;
grant all on table public.apple_auth_tokens to service_role;
