-- A sign-up that hasn't confirmed its email holds its username for 24 hours.
-- After that, or right away when the same person signs up again with a corrected
-- email (proven by the one-time claim code from their first attempt), the
-- unconfirmed account's username is swapped for a neutral placeholder.

alter table public.account_private add column if not exists signup_claim text;

create or replace function private.free_pending_username(u text, reclaim_from text, reclaim_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  holder_id uuid;
  holder_confirmed timestamptz;
  holder_created timestamptz;
  holder_claim text;
begin
  select p.id, au.email_confirmed_at, au.created_at, ap.signup_claim
    into holder_id, holder_confirmed, holder_created, holder_claim
  from public.profiles p
  join auth.users au on au.id = p.id
  left join public.account_private ap on ap.user_id = p.id
  where p.username = u;

  if holder_id is null or holder_confirmed is not null then
    return;
  end if;

  if holder_created < now() - interval '24 hours'
     or (coalesce(reclaim_from, '') = holder_id::text
         and coalesce(reclaim_code, '') <> ''
         and holder_claim = encode(extensions.digest(reclaim_code, 'sha256'), 'hex')) then
    update public.profiles
      set username = 'pending_' || left(replace(holder_id::text, '-', ''), 12)
      where id = holder_id;
  end if;
end;
$$;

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
  if exists (
    select 1
    from public.profiles p
    join auth.users au on au.id = p.id
    where p.username = u
      and (au.email_confirmed_at is not null or au.created_at >= now() - interval '24 hours')
  ) then
    return 'taken';
  end if;
  return 'available';
end;
$$;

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
  if u = '' then
    return new;
  end if;

  perform private.free_pending_username(u, meta ->> 'reclaim_from', meta ->> 'reclaim_code');

  if public.username_status(u) <> 'available'
     or exists (select 1 from public.profiles p where p.username = u) then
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

  insert into public.account_private (user_id, date_of_birth, terms_version, signup_claim)
  values (
    new.id, dob, meta ->> 'terms_version',
    case when coalesce(meta ->> 'claim', '') = '' then null
         else encode(extensions.digest(meta ->> 'claim', 'sha256'), 'hex') end
  );

  new.raw_user_meta_data :=
    (meta - 'date_of_birth' - 'terms_version' - 'claim' - 'reclaim_from' - 'reclaim_code')
    || jsonb_build_object('username', u);
  return new;
end;
$$;
