-- Jodi relay. Lives in its own schema and touches nothing else in the project.
create schema if not exists jodi;
revoke all on schema jodi from public, anon, authenticated;

create table if not exists jodi.phones (
  link text primary key check (link ~ '^[A-Za-z0-9_-]{43}$'),
  state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);

create table if not exists jodi.calls (
  id uuid primary key,
  link text not null references jodi.phones (link) on delete cascade,
  request jsonb not null,
  response jsonb,
  created_at timestamptz not null default now(),
  taken_at timestamptz
);
create index if not exists calls_waiting on jodi.calls (link, created_at) where taken_at is null;
create index if not exists calls_link on jodi.calls (link);

alter table jodi.phones enable row level security;
alter table jodi.calls enable row level security;
revoke all on all tables in schema jodi from public, anon, authenticated;

-- Registers a phone, cleans up old rows and keeps the relay small (at most 50 phones).
-- When it is full, make room by forgetting the phone that was away the longest.
create or replace function jodi.hello(p_link text) returns boolean
language plpgsql
set search_path = ''
as $$
begin
  delete from jodi.calls where created_at < now() - interval '15 minutes';
  delete from jodi.phones where seen_at < now() - interval '90 days';
  update jodi.phones set seen_at = now() where link = p_link;
  if found then
    return true;
  end if;
  if (select count(*) from jodi.phones) >= 50 then
    delete from jodi.phones where link = (
      select link from jodi.phones where seen_at < now() - interval '1 day' order by seen_at limit 1
    );
    if not found then
      return false;
    end if;
  end if;
  insert into jodi.phones (link) values (p_link) on conflict (link) do update set seen_at = now();
  return true;
end;
$$;
revoke all on function jodi.hello(text) from public, anon, authenticated;
