-- 6.1ac: one filter for everything others read (the human, 2026-12-16): bad words and their
-- disguised spellings, slurs, threats and hate phrases, and links to harmful sites, in group posts
-- and replies, group names and descriptions, display names and "I did it" notes. The server has the
-- last word (triggers); the app runs the same reading of the text as people type, from
-- content_rules and check_links, so a post that would be refused never gets as far as Post.
--
-- Starter word list: "List of Dirty, Naughty, Obscene, and Otherwise Bad Words" (English),
-- https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words, licensed
-- CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changed for Grow365: words that
-- scripture, prayer requests or everyday phrases need were left out (e.g. ass, bastard, whore,
-- cock, eunuch, bondage, sex, rape, medical words, "tied up", "missionary position"); spellings,
-- threats and hate phrases were added. Moderators keep both lists in the dashboard.

-- 1. Reading text the same way everywhere ----------------------------------------------------------
-- Folded: compatibility forms (full-width letters and the like), lower case, accents off.
create function private.filter_fold(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select pg_catalog.translate(
    pg_catalog.lower(pg_catalog.normalize(coalesce(p_text, ''), 'NFKC')),
    'àáâãäåāăąçćčďđèéêëēėęěìíîïīįıłñńňòóôõöøōőřśšşťùúûüūůűųýÿžźż',
    'aaaaaaaaacccddeeeeeeeeiiiiiiilnnnoooooooorssstuuuuuuuuyyzzz');
$$;

-- A term's words: folded, every run of anything but a–z and 0–9 one space ("g-spot" → "g spot").
create function private.filter_words(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select pg_catalog.btrim(pg_catalog.regexp_replace(private.filter_fold(p_text), '[^a-z0-9]+', ' ', 'g'));
$$;

-- The text as the filter reads it: its words spelled three ways, in one string with a space
-- around every word.
--   1. as written, anything but letters and digits splitting words ("shit!" → shit);
--   2. look-alikes read as letters in words that have a letter (sh1t, a$$, sh!t), then split;
--   3. look-alikes read as letters, then anything else inside a word dropped (f.u.c.k, f*ck).
-- Runs of three or more one-letter words are added joined ("f u c k" → fuck), and when a letter
-- repeats three or more times the text is added again with that run as one and as two letters
-- ("fuuuck" → fuck, "boooobs" → boobs). Words are never squeezed otherwise ("Niger" stays).
create function private.filter_haystack(p_text text)
returns text
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
declare
  v_folded text := private.filter_fold(p_text);
  v_token text;
  v_leet text[] := '{}';
  v_inside text[] := '{}';
  v_streams text[];
  v_stream text;
  v_run text;
  v_joined text[] := '{}';
  v_hay text;
begin
  foreach v_token in array pg_catalog.regexp_split_to_array(v_folded, '\s+') loop
    continue when v_token = '';
    if v_token ~ '[a-z]' then
      v_token := pg_catalog.translate(v_token, '013457@$!', 'oieastasi');
    end if;
    v_leet := v_leet || v_token;
    v_inside := v_inside || pg_catalog.regexp_replace(v_token, '[^a-z0-9]+', '', 'g');
  end loop;
  v_streams := array[
    pg_catalog.btrim(pg_catalog.regexp_replace(v_folded, '[^a-z0-9]+', ' ', 'g')),
    pg_catalog.btrim(pg_catalog.regexp_replace(pg_catalog.array_to_string(v_leet, ' '), '[^a-z0-9]+', ' ', 'g')),
    pg_catalog.btrim(pg_catalog.regexp_replace(pg_catalog.array_to_string(v_inside, ' '), ' +', ' ', 'g'))];
  foreach v_stream in array v_streams[1:2] loop
    v_run := '';
    foreach v_token in array pg_catalog.string_to_array(v_stream || ' .', ' ') loop
      if char_length(v_token) = 1 and v_token <> '.' then
        v_run := v_run || v_token;
      else
        if char_length(v_run) >= 3 then v_joined := v_joined || v_run; end if;
        v_run := '';
      end if;
    end loop;
  end loop;
  select pg_catalog.string_agg(distinct s, ' ') into v_hay
    from pg_catalog.unnest(v_streams || v_joined) as s
   where s <> '';
  v_hay := coalesce(v_hay, '');
  if v_hay ~ '([a-z])\1\1' then
    v_hay := v_hay || ' ' || pg_catalog.regexp_replace(v_hay, '([a-z])\1\1+', '\1', 'g')
                   || ' ' || pg_catalog.regexp_replace(v_hay, '([a-z])\1\1+', '\1\1', 'g');
  end if;
  return ' ' || v_hay || ' ';
end;
$$;

-- Every site a text names: folded, with disguised dots put back ("site dot com", "site[.]com"),
-- then each name with a dot and a final label of 2–63 letters, without "www.", plus numeric
-- addresses after "://". At most 20.
create function private.filter_hosts(p_text text)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  with t as (
    select pg_catalog.regexp_replace(
             pg_catalog.regexp_replace(private.filter_fold(p_text),
               '\s*(\[\.\]|\(\.\)|\[dot\]|\(dot\)|\{dot\})\s*', '.', 'g'),
             '\s+dot\s+', '.', 'g') as v
  ), found as (
    select pg_catalog.regexp_replace(m[1], '^www\.', '') as host
      from t, pg_catalog.regexp_matches(t.v, '((?:[a-z0-9-]+\.)+[a-z]{2,63})', 'g') as m
    union
    select m[1]
      from t, pg_catalog.regexp_matches(t.v, '://([0-9]{1,3}(?:\.[0-9]{1,3}){3})', 'g') as m
  )
  select coalesce((select pg_catalog.array_agg(host order by host)
                     from (select host from found where host <> '' order by host limit 20) f),
                  '{}');
$$;

-- 2. The lists --------------------------------------------------------------------------------------
-- How a term matches: a whole word or phrase, also with s or es added (word), the start of a word
-- (prefix), or anywhere (anywhere; only for spellings no ordinary word contains).
alter table public.blocked_terms
  add column match text not null default 'word' check (match in ('word', 'prefix', 'anywhere')),
  add column pattern text generated always as (private.filter_words(term)) stored;

-- Sites nobody may link to: the name, and every name under it. A single label blocks a whole
-- ending (xxx blocks anything.xxx). Moderators keep it in the dashboard. Server only.
create table public.blocked_domains (
  domain text primary key
    check (domain = pg_catalog.lower(pg_catalog.btrim(domain))
           and domain ~ '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$' and char_length(domain) <= 253),
  reason text not null check (reason in ('adult', 'gambling', 'scam', 'malware', 'shortener', 'other')),
  created_at timestamptz not null default now()
);
alter table public.blocked_domains enable row level security;
revoke all on table public.blocked_domains from anon, authenticated;
grant all on table public.blocked_domains to service_role;

-- 3. Checks -------------------------------------------------------------------------------------
-- The first blocked term in a text, or null. Terms with no letters or digits (an emoji) are found
-- as written.
create function private.find_blocked_term(p_text text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hay text;
  v_lower text;
  v_term text;
begin
  if p_text is null or p_text !~ '\S' then
    return null;
  end if;
  v_hay := private.filter_haystack(p_text);
  v_lower := pg_catalog.lower(p_text);
  select t.term into v_term
    from public.blocked_terms t
   where case
           when t.pattern = '' then pg_catalog.strpos(v_lower, t.term) > 0
           when t.match = 'anywhere' then pg_catalog.strpos(v_hay, t.pattern) > 0
           when t.match = 'prefix' then pg_catalog.strpos(v_hay, ' ' || t.pattern) > 0
           else pg_catalog.strpos(v_hay, ' ' || t.pattern || ' ') > 0
             or pg_catalog.strpos(v_hay, ' ' || t.pattern || 's ') > 0
             or pg_catalog.strpos(v_hay, ' ' || t.pattern || 'es ') > 0
         end
   order by t.term
   limit 1;
  return v_term;
end;
$$;

-- Why a site is blocked ('ip' for a numeric address), checking the name and every name above it,
-- or null.
create function private.blocked_host_reason(p_host text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_labels text[];
  v_reason text;
begin
  if p_host ~ '^[0-9]{1,3}(\.[0-9]{1,3}){3}$' then
    return 'ip';
  end if;
  v_labels := pg_catalog.string_to_array(pg_catalog.regexp_replace(pg_catalog.lower(p_host), '^www\.', ''), '.');
  for i in 1 .. coalesce(pg_catalog.array_length(v_labels, 1), 0) loop
    select d.reason into v_reason
      from public.blocked_domains d
     where d.domain = pg_catalog.array_to_string(v_labels[i:], '.');
    if found then
      return v_reason;
    end if;
  end loop;
  return null;
end;
$$;

-- What's wrong with a text, as the error code the app shows: BLOCKED_LINK, BLOCKED_CONTENT, or null.
create function private.content_problem(p_text text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_host text;
begin
  if p_text is null or p_text !~ '\S' then
    return null;
  end if;
  foreach v_host in array private.filter_hosts(p_text) loop
    if private.blocked_host_reason(v_host) is not null then
      return 'BLOCKED_LINK';
    end if;
  end loop;
  if private.find_blocked_term(p_text) is not null then
    return 'BLOCKED_CONTENT';
  end if;
  return null;
end;
$$;

-- Kept for anything that still asks the old question.
create or replace function private.contains_blocked_term(p_text text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.find_blocked_term(p_text) is not null;
$$;

-- 4. Where it applies -----------------------------------------------------------------------------
create or replace function private.group_posts_check_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_problem text := private.content_problem(new.body);
begin
  if v_problem is not null then
    raise exception '%', v_problem;
  end if;
  return new;
end;
$$;

create or replace function private.practice_reports_check_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_problem text := private.content_problem(new.note);
begin
  if v_problem is not null then
    raise exception '%', v_problem;
  end if;
  return new;
end;
$$;

-- Group names and descriptions, when written or changed.
create function private.groups_check_content()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_problem text;
begin
  if tg_op = 'INSERT' or new.name is distinct from old.name then
    v_problem := private.content_problem(new.name);
  end if;
  if v_problem is null and (tg_op = 'INSERT' or new.description is distinct from old.description) then
    v_problem := private.content_problem(new.description);
  end if;
  if v_problem is not null then
    raise exception '%', v_problem;
  end if;
  return new;
end;
$$;
revoke execute on function private.groups_check_content() from public, anon, authenticated;
create trigger groups_check_content
  before insert or update of name, description on public.groups
  for each row execute function private.groups_check_content();

-- Display names, when someone chooses or changes theirs: at email sign-up (the profile is made
-- with the Terms accepted; the app then says "Check your name"), at Terms and in Edit profile. A
-- name from Apple, Google or Facebook at sign-up is only a suggestion until Terms sets it.
create function private.profiles_check_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_problem text := private.content_problem(new.display_name);
begin
  if v_problem is not null then
    raise exception '%', v_problem;
  end if;
  return new;
end;
$$;
revoke execute on function private.profiles_check_name() from public, anon, authenticated;
create trigger profiles_check_new_name
  before insert on public.profiles
  for each row
  when (new.terms_accepted_at is not null)
  execute function private.profiles_check_name();
create trigger profiles_check_name
  before update of display_name on public.profiles
  for each row
  when (new.display_name is distinct from old.display_name)
  execute function private.profiles_check_name();

-- 5. What the app reads -------------------------------------------------------------------------
-- The terms, so the app can warn as people type. Signed-in only.
create function private.content_rules(p_user uuid)
returns table (term text, match text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  return query select t.term, t.match from public.blocked_terms t order by t.term;
end;
$$;

-- Which of these sites are blocked, and why. The app sends the names it finds in a draft
-- (at most 20, each 1–253 characters); the list itself never leaves the server.
create function private.check_links(p_user uuid, p_hosts text[])
returns table (host text, reason text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_caller(p_user);
  if p_hosts is null or coalesce(pg_catalog.cardinality(p_hosts), 0) > 20
     or exists (select 1 from pg_catalog.unnest(p_hosts) h
                 where h is null or char_length(h) not between 1 and 253) then
    raise exception 'INVALID_INPUT';
  end if;
  return query
    select x.h, x.r
      from (select distinct h, private.blocked_host_reason(h) as r
              from pg_catalog.unnest(p_hosts) as h) x
     where x.r is not null
     order by x.h;
end;
$$;

revoke execute on function private.filter_fold(text) from public, anon, authenticated;
revoke execute on function private.filter_words(text) from public, anon, authenticated;
revoke execute on function private.filter_haystack(text) from public, anon, authenticated;
revoke execute on function private.filter_hosts(text) from public, anon, authenticated;
revoke execute on function private.find_blocked_term(text) from public, anon, authenticated;
revoke execute on function private.blocked_host_reason(text) from public, anon, authenticated;
revoke execute on function private.content_problem(text) from public, anon, authenticated;
-- The dashboard (service role) writes blocked_terms, whose pattern column calls these.
grant execute on function private.filter_fold(text) to service_role;
grant execute on function private.filter_words(text) to service_role;
revoke execute on function private.content_rules(uuid) from public, anon;
revoke execute on function private.check_links(uuid, text[]) from public, anon;
grant execute on function private.content_rules(uuid) to authenticated;
grant execute on function private.check_links(uuid, text[]) to authenticated;

create function public.content_rules()
returns table (term text, match text)
language sql stable security invoker set search_path = ''
as $$ select * from private.content_rules((select auth.uid())); $$;

create function public.check_links(p_hosts text[])
returns table (host text, reason text)
language sql stable security invoker set search_path = ''
as $$ select * from private.check_links((select auth.uid()), p_hosts); $$;

revoke execute on function public.content_rules() from public, anon;
revoke execute on function public.check_links(text[]) from public, anon;
grant execute on function public.content_rules() to authenticated;
grant execute on function public.check_links(text[]) to authenticated;

-- 6. Starter lists --------------------------------------------------------------------------------
insert into public.blocked_terms (term, match) values
  ('2 girls 1 cup', 'word'), ('2g1c', 'word'), ('acrotomophilia', 'word'), ('alabama hot pocket', 'word'), ('alaskan pipeline', 'word'), ('anal', 'word'),
  ('anilingus', 'word'), ('apeshit', 'word'), ('arsehole', 'word'), ('asshole', 'prefix'), ('assmunch', 'word'), ('auto erotic', 'word'),
  ('autoerotic', 'word'), ('babeland', 'word'), ('baby batter', 'word'), ('baby juice', 'word'), ('ball gag', 'word'), ('ball gravy', 'word'),
  ('ball kicking', 'word'), ('ball licking', 'word'), ('ball sack', 'word'), ('ball sucking', 'word'), ('bangbros', 'word'), ('bangbus', 'word'),
  ('bareback', 'word'), ('barely legal', 'word'), ('barenaked', 'word'), ('bastinado', 'word'), ('bbw', 'word'), ('bdsm', 'word'),
  ('beaner', 'word'), ('beaners', 'word'), ('beastiality', 'word'), ('beaver cleaver', 'word'), ('beaver lips', 'word'), ('bestiality', 'word'),
  ('big breasts', 'word'), ('big knockers', 'word'), ('big tits', 'word'), ('bimbos', 'word'), ('birdlock', 'word'), ('bitch', 'prefix'),
  ('bitches', 'word'), ('black cock', 'word'), ('blonde action', 'word'), ('blonde on blonde action', 'word'), ('blow job', 'word'), ('blow your load', 'word'),
  ('blowjob', 'word'), ('blue waffle', 'word'), ('blumpkin', 'word'), ('bollocks', 'word'), ('boner', 'word'), ('boob', 'word'),
  ('boobs', 'word'), ('booty call', 'word'), ('brown showers', 'word'), ('brunette action', 'word'), ('bukkake', 'word'), ('bulldyke', 'word'),
  ('bullet vibe', 'word'), ('bullshit', 'word'), ('bullshitting', 'word'), ('bung hole', 'word'), ('bunghole', 'word'), ('busty', 'word'),
  ('buttcheeks', 'word'), ('butthole', 'word'), ('camel toe', 'word'), ('camgirl', 'word'), ('camslut', 'word'), ('camwhore', 'word'),
  ('carpet muncher', 'word'), ('carpetmuncher', 'word'), ('chocolate rosebuds', 'word'), ('cialis', 'word'), ('circlejerk', 'word'), ('cleveland steamer', 'word'),
  ('clit', 'word'), ('clitoris', 'word'), ('clover clamps', 'word'), ('clusterfuck', 'word'), ('cocksucker', 'word'), ('coon', 'word'),
  ('coons', 'word'), ('coprolagnia', 'word'), ('coprophilia', 'word'), ('cornhole', 'word'), ('creampie', 'word'), ('cumshot', 'word'),
  ('cumshots', 'word'), ('cunnilingus', 'word'), ('cunt', 'word'), ('cunts', 'word'), ('cunty', 'word'), ('darkie', 'word'),
  ('deep throat', 'word'), ('deepthroat', 'word'), ('dendrophilia', 'word'), ('dickhead', 'word'), ('dickheads', 'word'), ('dildo', 'word'),
  ('dingleberries', 'word'), ('dingleberry', 'word'), ('dipshit', 'word'), ('dirty pillows', 'word'), ('dirty sanchez', 'word'), ('dog style', 'word'),
  ('doggie style', 'word'), ('doggiestyle', 'word'), ('doggy style', 'word'), ('doggystyle', 'word'), ('dolcett', 'word'), ('dominatrix', 'word'),
  ('dommes', 'word'), ('donkey punch', 'word'), ('double dong', 'word'), ('double penetration', 'word'), ('dp action', 'word'), ('dry hump', 'word'),
  ('dvda', 'word'), ('eat my ass', 'word'), ('ecchi', 'word'), ('erotic', 'word'), ('erotism', 'word'), ('fag', 'word'),
  ('faggot', 'word'), ('fck', 'word'), ('fcking', 'word'), ('fcuk', 'word'), ('felch', 'word'), ('fellatio', 'word'),
  ('feltch', 'word'), ('female squirting', 'word'), ('femdom', 'word'), ('figging', 'word'), ('fingerbang', 'word'), ('fisting', 'word'),
  ('foot fetish', 'word'), ('footjob', 'word'), ('frotting', 'word'), ('fucc', 'word'), ('fuck', 'anywhere'), ('fuck buttons', 'word'),
  ('fuckin', 'word'), ('fucking', 'word'), ('fucktards', 'word'), ('fudge packer', 'word'), ('fudgepacker', 'word'), ('fuk', 'word'),
  ('fuks', 'word'), ('fuq', 'word'), ('futanari', 'word'), ('fuxk', 'word'), ('fvck', 'word'), ('g-spot', 'word'),
  ('gang bang', 'word'), ('gangbang', 'word'), ('gas the jews', 'word'), ('gay sex', 'word'), ('giant cock', 'word'), ('girl on top', 'word'),
  ('girls gone wild', 'word'), ('go die', 'word'), ('go kill yourself', 'word'), ('goatcx', 'word'), ('goatse', 'word'), ('god damn', 'word'),
  ('goddam', 'word'), ('goddamn', 'word'), ('gokkun', 'word'), ('golden shower', 'word'), ('gonna kill you', 'word'), ('goo girl', 'word'),
  ('goodpoop', 'word'), ('goregasm', 'word'), ('group sex', 'word'), ('guro', 'word'), ('hand job', 'word'), ('handjob', 'word'),
  ('heil hitler', 'word'), ('hentai', 'word'), ('homoerotic', 'word'), ('honkey', 'word'), ('hooker', 'word'), ('hope you die', 'word'),
  ('horny', 'word'), ('horseshit', 'word'), ('hot carl', 'word'), ('i hope you die', 'word'), ('i will kill you', 'word'), ('ill kill you', 'word'),
  ('im going to kill you', 'word'), ('im gonna kill you', 'word'), ('jack off', 'word'), ('jail bait', 'word'), ('jailbait', 'word'), ('jerk off', 'word'),
  ('jigaboo', 'word'), ('jiggaboo', 'word'), ('jiggerboo', 'word'), ('jizz', 'word'), ('juggs', 'word'), ('kike', 'word'),
  ('kill yourself', 'word'), ('kinbaku', 'word'), ('kinkster', 'word'), ('kinky', 'word'), ('knobbing', 'word'), ('kys', 'word'),
  ('leather restraint', 'word'), ('leather straight jacket', 'word'), ('lemon party', 'word'), ('livesex', 'word'), ('lolita', 'word'), ('male squirting', 'word'),
  ('masturbat', 'prefix'), ('masturbate', 'word'), ('masturbating', 'word'), ('masturbation', 'word'), ('menage a trois', 'word'), ('milf', 'word'),
  ('mong', 'word'), ('motherfucker', 'word'), ('motherfucking', 'word'), ('mound of venus', 'word'), ('mr hands', 'word'), ('muff diver', 'word'),
  ('muffdiving', 'word'), ('nambla', 'word'), ('nawashi', 'word'), ('negro', 'word'), ('neonazi', 'word'), ('nig nog', 'word'),
  ('nigga', 'word'), ('niggas', 'word'), ('niggaz', 'word'), ('nigger', 'word'), ('niggers', 'word'), ('nimphomania', 'word'),
  ('nsfw', 'word'), ('nsfw images', 'word'), ('nude', 'word'), ('nutten', 'word'), ('nympho', 'word'), ('nymphomania', 'word'),
  ('octopussy', 'word'), ('omorashi', 'word'), ('one cup two girls', 'word'), ('one guy one jar', 'word'), ('orgasm', 'word'), ('orgy', 'word'),
  ('paki', 'word'), ('panties', 'word'), ('panty', 'word'), ('pedobear', 'word'), ('phone sex', 'word'), ('phuck', 'word'),
  ('phuk', 'word'), ('piece of shit', 'word'), ('pikey', 'word'), ('piss pig', 'word'), ('pissing', 'word'), ('pisspig', 'word'),
  ('playboy', 'word'), ('pleasure chest', 'word'), ('pole smoker', 'word'), ('ponyplay', 'word'), ('poof', 'word'), ('poon', 'word'),
  ('poontang', 'word'), ('poop chute', 'word'), ('poopchute', 'word'), ('porn', 'word'), ('porno', 'word'), ('pornography', 'word'),
  ('prince albert piercing', 'word'), ('pthc', 'word'), ('pubes', 'word'), ('punany', 'word'), ('pussy', 'word'), ('queaf', 'word'),
  ('queef', 'word'), ('quim', 'word'), ('raghead', 'word'), ('raging boner', 'word'), ('retard', 'word'), ('reverse cowgirl', 'word'),
  ('rimjob', 'word'), ('rimming', 'word'), ('rosy palm', 'word'), ('rosy palm and her 5 sisters', 'word'), ('rusty trombone', 'word'), ('sadism', 'word'),
  ('santorum', 'word'), ('schlong', 'word'), ('sexcam', 'word'), ('sexo', 'word'), ('shaved beaver', 'word'), ('shaved pussy', 'word'),
  ('shemale', 'word'), ('shibari', 'word'), ('shit', 'word'), ('shitblimp', 'word'), ('shite', 'word'), ('shithead', 'word'),
  ('shits', 'word'), ('shitter', 'word'), ('shitting', 'word'), ('shitty', 'word'), ('shota', 'word'), ('sieg heil', 'word'),
  ('slanteye', 'word'), ('slut', 'word'), ('smut', 'word'), ('sodomize', 'word'), ('spastic', 'word'), ('spic', 'word'),
  ('splooge', 'word'), ('splooge moose', 'word'), ('spooge', 'word'), ('spread legs', 'word'), ('stfu', 'word'), ('strapon', 'word'),
  ('strappado', 'word'), ('strip club', 'word'), ('style doggy', 'word'), ('suicide girls', 'word'), ('sultry women', 'word'), ('swastika', 'word'),
  ('swinger', 'word'), ('tea bagging', 'word'), ('threesome', 'word'), ('throating', 'word'), ('thumbzilla', 'word'), ('tits', 'word'),
  ('titties', 'word'), ('titty', 'word'), ('topless', 'word'), ('tosser', 'word'), ('towelhead', 'word'), ('tranny', 'word'),
  ('tribadism', 'word'), ('tub girl', 'word'), ('tubgirl', 'word'), ('tushy', 'word'), ('twat', 'word'), ('twink', 'word'),
  ('two girls one cup', 'word'), ('upskirt', 'word'), ('urethra play', 'word'), ('urophilia', 'word'), ('venus mound', 'word'), ('viagra', 'word'),
  ('vibrator', 'word'), ('violet wand', 'word'), ('vorarephilia', 'word'), ('voyeur', 'word'), ('voyeurweb', 'word'), ('voyuer', 'word'),
  ('wank', 'word'), ('wet dream', 'word'), ('wetback', 'word'), ('white power', 'word'), ('worldsex', 'word'), ('wrapping men', 'word'),
  ('wrinkled starfish', 'word'), ('wtf', 'word'), ('yaoi', 'word'), ('yellow showers', 'word'), ('yiffy', 'word'), ('you should die', 'word'),
  ('zoophilia', 'word'), ('🖕', 'word')
on conflict (term) do nothing;

insert into public.blocked_domains (domain, reason) values
  ('bit.ly', 'shortener'), ('bitly.com', 'shortener'), ('tinyurl.com', 'shortener'), ('t.co', 'shortener'), ('goo.gl', 'shortener'),
  ('ow.ly', 'shortener'), ('is.gd', 'shortener'), ('v.gd', 'shortener'), ('buff.ly', 'shortener'), ('rebrand.ly', 'shortener'),
  ('cutt.ly', 'shortener'), ('shorturl.at', 'shortener'), ('tiny.cc', 'shortener'), ('rb.gy', 'shortener'), ('t.ly', 'shortener'),
  ('s.id', 'shortener'), ('lnkd.in', 'shortener'), ('bl.ink', 'shortener'), ('short.io', 'shortener'), ('tiny.one', 'shortener'),
  ('shorte.st', 'shortener'), ('adf.ly', 'shortener'), ('bc.vc', 'shortener'), ('ouo.io', 'shortener'), ('shrinkme.io', 'shortener'),
  ('qrco.de', 'shortener'), ('urlz.fr', 'shortener'), ('clck.ru', 'shortener'), ('u.to', 'shortener'), ('x.gd', 'shortener'),
  ('soo.gd', 'shortener'), ('tr.im', 'shortener'), ('snip.ly', 'shortener'), ('cli.gs', 'shortener'), ('xxx', 'adult'),
  ('porn', 'adult'), ('sex', 'adult'), ('adult', 'adult'), ('sexy', 'adult'), ('pornhub.com', 'adult'),
  ('xvideos.com', 'adult'), ('xnxx.com', 'adult'), ('xhamster.com', 'adult'), ('redtube.com', 'adult'), ('youporn.com', 'adult'),
  ('tube8.com', 'adult'), ('spankbang.com', 'adult'), ('eporner.com', 'adult'), ('beeg.com', 'adult'), ('tnaflix.com', 'adult'),
  ('porn.com', 'adult'), ('motherless.com', 'adult'), ('onlyfans.com', 'adult'), ('fansly.com', 'adult'), ('chaturbate.com', 'adult'),
  ('stripchat.com', 'adult'), ('livejasmin.com', 'adult'), ('bongacams.com', 'adult'), ('cam4.com', 'adult'), ('camsoda.com', 'adult'),
  ('myfreecams.com', 'adult'), ('brazzers.com', 'adult'), ('bangbros.com', 'adult'), ('realitykings.com', 'adult'), ('naughtyamerica.com', 'adult'),
  ('nhentai.net', 'adult'), ('paheal.net', 'adult'), ('e-hentai.org', 'adult'), ('gelbooru.com', 'adult'), ('sex.com', 'adult'),
  ('adultfriendfinder.com', 'adult'), ('ashleymadison.com', 'adult'), ('xxxbunker.com', 'adult'), ('porntrex.com', 'adult'), ('hclips.com', 'adult'),
  ('txxx.com', 'adult'), ('youjizz.com', 'adult'), ('4tube.com', 'adult'), ('sunporno.com', 'adult'), ('drtuber.com', 'adult'),
  ('slutload.com', 'adult'), ('keezmovies.com', 'adult'), ('xtube.com', 'adult'), ('manyvids.com', 'adult'), ('clips4sale.com', 'adult'),
  ('iwantclips.com', 'adult'), ('pornpics.com', 'adult'), ('imagefap.com', 'adult'), ('literotica.com', 'adult'), ('casino', 'gambling'),
  ('bet', 'gambling'), ('poker', 'gambling'), ('bet365.com', 'gambling'), ('stake.com', 'gambling'), ('stake.us', 'gambling'),
  ('draftkings.com', 'gambling'), ('fanduel.com', 'gambling'), ('betmgm.com', 'gambling'), ('pokerstars.com', 'gambling'), ('888casino.com', 'gambling'),
  ('888.com', 'gambling'), ('betway.com', 'gambling'), ('williamhill.com', 'gambling'), ('ladbrokes.com', 'gambling'), ('paddypower.com', 'gambling'),
  ('betfair.com', 'gambling'), ('unibet.com', 'gambling'), ('bovada.lv', 'gambling'), ('sportsbet.com.au', 'gambling'), ('pointsbet.com.au', 'gambling'),
  ('tab.com.au', 'gambling'), ('ladbrokes.com.au', 'gambling'), ('neds.com.au', 'gambling'), ('betfair.com.au', 'gambling'), ('bwin.com', 'gambling'),
  ('1xbet.com', 'gambling'), ('chumbacasino.com', 'gambling'), ('luckylandslots.com', 'gambling'), ('pulsz.com', 'gambling'), ('roobet.com', 'gambling'),
  ('rollbit.com', 'gambling'), ('bc.game', 'gambling'), ('duelbits.com', 'gambling'), ('grabify.link', 'scam'), ('iplogger.org', 'scam'),
  ('iplogger.com', 'scam'), ('2no.co', 'scam'), ('yip.su', 'scam'), ('blasze.com', 'scam')
on conflict (domain) do nothing;
