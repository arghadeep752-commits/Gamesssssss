-- NARO auth foundation: public profiles, private account details, username
-- rules, the sign-up trigger and username login. Every table has RLS.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Names nobody can register.
create table private.reserved_usernames (
  username text primary key
);
alter table private.reserved_usernames enable row level security;
insert into private.reserved_usernames (username) values
  ('naro'), ('nano'), ('admin'), ('administrator'), ('root'), ('system'), ('support'),
  ('help'), ('helpdesk'), ('official'), ('team'), ('staff'), ('moderator'), ('mod'),
  ('security'), ('privacy'), ('terms'), ('legal'), ('about'), ('settings'), ('account'),
  ('accounts'), ('profile'), ('profiles'), ('explore'), ('search'), ('home'), ('create'),
  ('messages'), ('inbox'), ('notifications'), ('stories'), ('story'), ('login'),
  ('logout'), ('signup'), ('signin'), ('register'), ('api'), ('www'), ('mail'), ('email'),
  ('null'), ('undefined'), ('everyone'), ('here'), ('me')
on conflict do nothing;

-- Public profile, one per account. Created by the sign-up trigger only.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade deferrable initially deferred,
  username text not null unique,
  full_name text not null default '' check (char_length(full_name) <= 60),
  bio text not null default '' check (char_length(bio) <= 150),
  website text check (website is null or char_length(website) <= 200),
  avatar_path text,
  is_private boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- 3-30 characters: lowercase letters, numbers, periods and underscores, at least
  -- one letter, no period at the start or end, no two periods in a row.
  constraint profiles_username_shape check (
    username ~ '^[a-z0-9._]{3,30}$'
    and username ~ '[a-z]'
    and left(username, 1) <> '.'
    and right(username, 1) <> '.'
    and position('..' in username) = 0
  )
);
comment on table public.profiles is 'Public NARO profile, one per account.';

-- Private details that never appear on a profile.
create table public.account_private (
  user_id uuid primary key references auth.users (id) on delete cascade deferrable initially deferred,
  date_of_birth date not null,
  terms_version text not null,
  terms_accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
comment on table public.account_private is 'Date of birth and terms acceptance. Owner-only.';

alter table public.profiles enable row level security;
alter table public.account_private enable row level security;

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (username, full_name, bio, website, avatar_path, is_private) on public.profiles to authenticated;

create policy "Signed-in people can see profiles" on public.profiles
  for select to authenticated using (true);
create policy "People can update their own profile" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

revoke all on public.account_private from anon, authenticated;
grant select on public.account_private to authenticated;
create policy "People can read their own account details" on public.account_private
  for select to authenticated using ((select auth.uid()) = user_id);

-- available | taken | unavailable (reserved) | invalid
create or replace function public.username_status(candidate text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  u text := lower(btrim(coalesce(candidate, '')));
begin
  if not (
    u ~ '^[a-z0-9._]{3,30}$' and u ~ '[a-z]'
    and left(u, 1) <> '.' and right(u, 1) <> '.' and position('..' in u) = 0
  ) then
    return 'invalid';
  end if;
  if exists (select 1 from private.reserved_usernames r where r.username = u) then
    return 'unavailable';
  end if;
  if exists (select 1 from public.profiles p where p.username = u) then
    return 'taken';
  end if;
  return 'available';
end;
$$;
revoke all on function public.username_status(text) from public;
grant execute on function public.username_status(text) to anon, authenticated;

-- Runs before an account row is written: checks the sign-up details, creates the
-- profile and the private row, and strips the date of birth from the account's
-- metadata so it never travels inside access tokens.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  u text := lower(btrim(coalesce(meta ->> 'username', '')));
  dob date;
  years int;
begin
  -- Accounts made outside the app's sign-up (for example in the dashboard) get no profile.
  if u = '' then
    return new;
  end if;

  if public.username_status(u) <> 'available' then
    raise exception 'username_unavailable';
  end if;

  begin
    dob := (meta ->> 'date_of_birth')::date;
  exception when others then
    raise exception 'invalid_date_of_birth';
  end;
  if dob is null or dob > current_date then
    raise exception 'invalid_date_of_birth';
  end if;
  years := extract(year from age(current_date, dob))::int;
  if years < 13 then
    raise exception 'too_young';
  end if;

  if coalesce(meta ->> 'terms_version', '') = '' then
    raise exception 'terms_not_accepted';
  end if;

  insert into public.profiles (id, username, full_name, is_private)
  values (new.id, u, left(btrim(coalesce(meta ->> 'full_name', '')), 60), years < 18);

  insert into public.account_private (user_id, date_of_birth, terms_version)
  values (new.id, dob, meta ->> 'terms_version');

  new.raw_user_meta_data := (meta - 'date_of_birth' - 'terms_version')
    || jsonb_build_object('username', u);
  return new;
end;
$$;

create trigger naro_before_user_created
  before insert on auth.users
  for each row execute function private.handle_new_user();

-- Keeps ids and timestamps honest and blocks reserved names on rename.
create or replace function private.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.id := old.id;
  new.created_at := old.created_at;
  new.updated_at := now();
  new.username := lower(btrim(new.username));
  if new.username <> old.username
     and exists (select 1 from private.reserved_usernames r where r.username = new.username) then
    raise exception 'username_unavailable';
  end if;
  return new;
end;
$$;

create trigger profiles_guard
  before update on public.profiles
  for each row execute function private.guard_profile_update();

-- Username login. Returns the account email only when the password is right, so
-- emails are never exposed by username. Failed tries are limited per username
-- and per network address.
create table private.login_attempts (
  id bigint generated always as identity primary key,
  username text not null,
  ip text,
  succeeded boolean not null,
  created_at timestamptz not null default now()
);
alter table private.login_attempts enable row level security;
create index login_attempts_username_idx on private.login_attempts (username, created_at desc);
create index login_attempts_ip_idx on private.login_attempts (ip, created_at desc);

create or replace function public.resolve_username_login(p_username text, p_password text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  u text := lower(btrim(coalesce(p_username, '')));
  headers jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  client_ip text := nullif(btrim(split_part(coalesce(headers ->> 'x-forwarded-for', ''), ',', 1)), '');
  user_email text;
  user_hash text;
begin
  if u = '' or coalesce(p_password, '') = '' or char_length(p_password) > 128 then
    return jsonb_build_object('status', 'invalid');
  end if;

  if (select count(*) from private.login_attempts a
      where a.username = u and not a.succeeded and a.created_at > now() - interval '15 minutes') >= 8
     or (client_ip is not null and (select count(*) from private.login_attempts a
      where a.ip = client_ip and not a.succeeded and a.created_at > now() - interval '15 minutes') >= 30) then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  select au.email, au.encrypted_password
    into user_email, user_hash
  from public.profiles p
  join auth.users au on au.id = p.id
  where p.username = u and au.deleted_at is null;

  if user_hash is null or user_hash = ''
     or extensions.crypt(p_password, user_hash) <> user_hash then
    insert into private.login_attempts (username, ip, succeeded) values (u, client_ip, false);
    return jsonb_build_object('status', 'invalid');
  end if;

  insert into private.login_attempts (username, ip, succeeded) values (u, client_ip, true);
  delete from private.login_attempts where created_at < now() - interval '1 day';
  return jsonb_build_object('status', 'ok', 'email', user_email);
end;
$$;
revoke all on function public.resolve_username_login(text, text) from public;
grant execute on function public.resolve_username_login(text, text) to anon, authenticated;
