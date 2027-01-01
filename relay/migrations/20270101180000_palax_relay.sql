-- Auto Palax relay. Lives in its own schema and touches nothing else in the project.
create schema if not exists palax;
revoke all on schema palax from public, anon, authenticated;

create table if not exists palax.phones (
  link text primary key check (link ~ '^[A-Za-z0-9_-]{43}$'),
  state jsonb not null default '{}'::jsonb,
  stream uuid,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);

create table if not exists palax.calls (
  id uuid primary key,
  link text not null references palax.phones (link) on delete cascade,
  request jsonb not null,
  response jsonb,
  created_at timestamptz not null default now(),
  taken_at timestamptz
);
create index if not exists calls_waiting on palax.calls (link, created_at) where taken_at is null;
create index if not exists calls_link on palax.calls (link);

alter table palax.phones enable row level security;
alter table palax.calls enable row level security;
revoke all on all tables in schema palax from public, anon, authenticated;

-- Registers a phone with its newest stream and cleans up old rows. Commands go to the newest stream
-- only, and those that were lost on the way go out again. The app ignores a command it already has.
create or replace function palax.hello(p_link text, p_stream uuid) returns boolean
language plpgsql
set search_path = ''
as $$
begin
  delete from palax.calls where created_at < now() - interval '10 minutes';
  delete from palax.phones where seen_at < now() - interval '90 days';
  update palax.phones set seen_at = now(), stream = p_stream where link = p_link;
  if found then
    update palax.calls set taken_at = null where link = p_link and taken_at is not null and response is null;
    return true;
  end if;
  -- At most 50 phones: when the relay is full, the phone that was away the longest makes room, if
  -- it was away for more than a day.
  if (select count(*) from palax.phones) >= 50 then
    delete from palax.phones where link = (
      select link from palax.phones where seen_at < now() - interval '1 day' order by seen_at limit 1
    );
    if not found then
      return false;
    end if;
  end if;
  insert into palax.phones (link, stream) values (p_link, p_stream)
    on conflict (link) do update set seen_at = now(), stream = excluded.stream;
  return true;
end;
$$;
revoke all on function palax.hello(text, uuid) from public, anon, authenticated;
