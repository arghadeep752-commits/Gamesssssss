-- Taar relay. Lives in its own schema and touches nothing else in the project.
create schema if not exists taar;
revoke all on schema taar from public, anon, authenticated;

create table if not exists taar.phones (
  link text primary key check (link ~ '^[A-Za-z0-9_-]{43}$'),
  state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);

create table if not exists taar.calls (
  id uuid primary key,
  link text not null references taar.phones (link) on delete cascade,
  request jsonb not null,
  response jsonb,
  created_at timestamptz not null default now(),
  taken_at timestamptz
);
create index if not exists calls_waiting on taar.calls (link, created_at) where taken_at is null;
create index if not exists calls_link on taar.calls (link);

alter table taar.phones enable row level security;
alter table taar.calls enable row level security;
revoke all on all tables in schema taar from public, anon, authenticated;

-- Registers a phone and cleans up old rows. At most 50 phones: when the relay is full, the phone
-- that was away the longest makes room, if it was away for more than a day.
create or replace function taar.hello(p_link text) returns boolean
language plpgsql
set search_path = ''
as $$
begin
  delete from taar.calls where created_at < now() - interval '10 minutes';
  delete from taar.phones where seen_at < now() - interval '90 days';
  update taar.phones set seen_at = now() where link = p_link;
  if found then
    return true;
  end if;
  if (select count(*) from taar.phones) >= 50 then
    delete from taar.phones where link = (
      select link from taar.phones where seen_at < now() - interval '1 day' order by seen_at limit 1
    );
    if not found then
      return false;
    end if;
  end if;
  insert into taar.phones (link) values (p_link) on conflict (link) do update set seen_at = now();
  return true;
end;
$$;
revoke all on function taar.hello(text) from public, anon, authenticated;
