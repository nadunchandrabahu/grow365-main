-- Lou's updates' posters, and link previews (the human's request, 2026-12-15; SPEC R16).
--
-- Posters: the human named who may post in Lou's updates (6.1l left the list empty): the accounts
-- with these two email addresses, and only once the address is confirmed (an email sign-up's
-- 6-digit code, or a social sign-in, whose provider has confirmed it). The addresses live here so
-- every project gets them; a trigger on auth.users keeps group_posters in step, so a named person
-- who signs up later becomes a poster when their address is confirmed, and stops being one if they
-- change it to another. Nobody else is added or removed by this (the local seed's Bob stays).
--
-- Link previews: in Lou's updates a link to a web page shows a preview card (title, description,
-- picture, site) and a YouTube link plays in the app. The link-preview Edge Function, called by a
-- poster while writing, reads the page on the server and keeps what it found here, one row per
-- link; everyone signed in reads them. Nobody's phone fetches the page itself.

-- Posters by email ------------------------------------------------------------------------------
create table private.everyone_poster_emails (
  email text primary key check (email = lower(email) and email like '_%@_%')
);
alter table private.everyone_poster_emails enable row level security;
revoke all on table private.everyone_poster_emails from public, anon, authenticated;

insert into private.everyone_poster_emails (email)
values ('nadun.c.97@gmail.com'), ('lou@grow365.net');

-- Adds a named, confirmed account to the posters (it's already in the group: everyone joins at
-- sign-up, and the created trigger runs first, by name); takes a named person off if they move to
-- another address.
create function private.sync_everyone_poster()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group uuid;
begin
  select g.id into v_group from public.groups g where g.everyone;
  if v_group is null then
    return new;
  end if;

  if new.email_confirmed_at is not null
     and exists (select 1 from private.everyone_poster_emails e
                  where e.email = pg_catalog.lower(new.email)) then
    insert into public.group_posters (group_id, user_id)
    select v_group, new.id
     where exists (select 1 from public.group_members m
                    where m.group_id = v_group and m.user_id = new.id)
    on conflict do nothing;
  elsif tg_op = 'UPDATE'
        and pg_catalog.lower(old.email) is distinct from pg_catalog.lower(new.email)
        and exists (select 1 from private.everyone_poster_emails e
                     where e.email = pg_catalog.lower(old.email)) then
    delete from public.group_posters gp where gp.group_id = v_group and gp.user_id = new.id;
  end if;
  return new;
end;
$$;
revoke execute on function private.sync_everyone_poster() from public, anon, authenticated;

-- After on_auth_user_created (same event, so by name), which joins the group.
create trigger on_auth_user_poster
  after insert or update of email, email_confirmed_at on auth.users
  for each row execute function private.sync_everyone_poster();

-- The named accounts that already exist.
insert into public.group_posters (group_id, user_id)
select g.id, u.id
  from auth.users u
  join private.everyone_poster_emails e on e.email = lower(u.email)
  join public.groups g on g.everyone
  join public.group_members m on m.group_id = g.id and m.user_id = u.id
 where u.email_confirmed_at is not null
on conflict do nothing;

-- Link previews ---------------------------------------------------------------------------------
create table public.link_previews (
  url text primary key check (char_length(url) <= 2048 and url ~ '^https://[^\s]+$'),
  kind text not null check (kind in ('page', 'video')),
  title text check (title is null or char_length(title) between 1 and 300),
  description text check (description is null or char_length(description) between 1 and 600),
  image_url text check (
    image_url is null or (char_length(image_url) <= 2048 and image_url ~ '^https://[^\s]+$')
  ),
  site_name text check (site_name is null or char_length(site_name) between 1 and 100),
  fetched_at timestamptz not null default now()
);
alter table public.link_previews enable row level security;
revoke all on table public.link_previews from public, anon, authenticated;
grant select on table public.link_previews to authenticated;
grant all on table public.link_previews to service_role;

-- What public web pages say about themselves, for links in posts: nothing about any user, so every
-- signed-in account may read every row. Only the link-preview function (service role) writes.
create policy "link_previews: signed-in users read them"
  on public.link_previews for select to authenticated
  using (true);
