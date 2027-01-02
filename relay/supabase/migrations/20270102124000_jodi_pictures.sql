-- The full pictures that the user handed to Claude. The files are in the public bucket "jodi",
-- under names that nobody can guess. This table says which phone and which prompt they belong to.
create table if not exists jodi.pictures (
  name text primary key,
  link text not null,
  prompt text not null default '',
  mime text not null,
  width integer not null,
  height integer not null,
  bytes integer not null,
  created_at timestamptz not null default now()
);
create index if not exists pictures_link on jodi.pictures (link, created_at desc);
alter table jodi.pictures enable row level security;
revoke all on jodi.pictures from public, anon, authenticated;
