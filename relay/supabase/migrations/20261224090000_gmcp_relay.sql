-- Gmcp relay. Lives in its own schema and touches nothing else in the project.
create schema if not exists gmcp;
revoke all on schema gmcp from public, anon, authenticated;

create table if not exists gmcp.phones (
  link text primary key check (link ~ '^[A-Za-z0-9_-]{43}$'),
  state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);

create table if not exists gmcp.calls (
  id uuid primary key,
  link text not null references gmcp.phones (link) on delete cascade,
  request jsonb not null,
  response jsonb,
  created_at timestamptz not null default now(),
  taken_at timestamptz
);
create index if not exists calls_waiting on gmcp.calls (link, created_at) where taken_at is null;
create index if not exists calls_link on gmcp.calls (link);

alter table gmcp.phones enable row level security;
alter table gmcp.calls enable row level security;
revoke all on all tables in schema gmcp from public, anon, authenticated;

-- Registers a phone, cleans up old rows and keeps the relay small (at most 50 phones).
create or replace function gmcp.hello(p_link text) returns boolean
language plpgsql
set search_path = ''
as $$
begin
  delete from gmcp.calls where created_at < now() - interval '10 minutes';
  delete from gmcp.phones where seen_at < now() - interval '90 days';
  update gmcp.phones set seen_at = now() where link = p_link;
  if found then
    return true;
  end if;
  if (select count(*) from gmcp.phones) >= 50 then
    return false;
  end if;
  insert into gmcp.phones (link) values (p_link) on conflict (link) do update set seen_at = now();
  return true;
end;
$$;
revoke all on function gmcp.hello(text) from public, anon, authenticated;
