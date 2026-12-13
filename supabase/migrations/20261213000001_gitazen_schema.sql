-- Gitazen schema: user data (private, row-level secured) and scripture content
-- (public read, admin write). Applied to the "gitazen" Supabase project.

create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------- helpers
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
create policy "admins see themselves" on public.admins for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()));
$$;

-- ---------------------------------------------------------------- user data
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 80),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  prefs jsonb not null default '{}'::jsonb check (pg_column_size(prefs) < 8192),
  updated_at timestamptz not null default now()
);

create table public.bookmarks (
  user_id uuid not null references auth.users (id) on delete cascade,
  verse_id text not null check (verse_id ~ '^([1-9]|1[0-8])\.([0-9]|[1-7][0-9])$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  primary key (user_id, verse_id)
);

create table public.collections (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  verse_ids text[] not null default '{}' check (cardinality(verse_ids) <= 700),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);
create index collections_user_idx on public.collections (user_id, updated_at desc);

create table public.user_notes (
  user_id uuid not null references auth.users (id) on delete cascade,
  verse_id text not null check (verse_id ~ '^([1-9]|1[0-8])\.([0-9]|[1-7][0-9])$'),
  body text not null default '' check (char_length(body) <= 5000),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  primary key (user_id, verse_id)
);

create table public.reading_progress (
  user_id uuid primary key references auth.users (id) on delete cascade,
  last_verse_id text,
  read_verses jsonb not null default '{}'::jsonb check (pg_column_size(read_verses) < 16384),
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['profiles','user_preferences','bookmarks','collections','user_notes','reading_progress'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

create policy "own profile: read" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile: update" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array['user_preferences','bookmarks','collections','user_notes','reading_progress'] loop
    execute format('create policy "own rows: read" on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy "own rows: insert" on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy "own rows: update" on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create policy "own rows: delete" on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- New accounts get a profile and an empty progress row.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 80),
    nullif(left(coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture', ''), 500), '')
  )
  on conflict (id) do nothing;
  insert into public.reading_progress (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- scripture content
create table public.chapters (
  id smallint primary key check (id between 1 and 18),
  name_sa text not null,
  name_en text not null,
  meaning_en text not null,
  verse_count smallint not null,
  updated_at timestamptz not null default now()
);

create table public.verses (
  chapter_id smallint not null references public.chapters (id),
  verse_number smallint not null check (verse_number >= 0),
  counted boolean not null default true,
  speaker text,
  sanskrit text[] not null,
  transliteration text[] not null,
  word_meanings jsonb not null default '[]'::jsonb,
  source text not null,
  updated_at timestamptz not null default now(),
  primary key (chapter_id, verse_number)
);

create table public.translations (
  chapter_id smallint not null,
  verse_number smallint not null,
  language text not null,
  translator text not null,
  body text not null,
  review_status text not null check (review_status in ('machine_translated', 'human_reviewed', 'verified')),
  source text not null,
  updated_at timestamptz not null default now(),
  primary key (chapter_id, verse_number, language, translator),
  foreign key (chapter_id, verse_number) references public.verses (chapter_id, verse_number) on delete cascade
);
create index translations_lang_idx on public.translations (language, review_status);

create table public.commentaries (
  chapter_id smallint not null,
  verse_number smallint not null,
  commentator text not null,
  language text not null,
  body text not null,
  source text not null,
  updated_at timestamptz not null default now(),
  primary key (chapter_id, verse_number, commentator),
  foreign key (chapter_id, verse_number) references public.verses (chapter_id, verse_number) on delete cascade
);

create table public.audio_assets (
  id text primary key,
  kind text not null check (kind in ('recitation', 'narration', 'explanation')),
  chapter_id smallint references public.chapters (id),
  verse_number smallint,
  language text not null,
  url text not null,
  duration_seconds real,
  voice text,
  is_ai_generated boolean not null,
  review_status text not null default 'human_reviewed',
  license text not null,
  updated_at timestamptz not null default now()
);

create table public.animation_lessons (
  id text primary key,
  chapter_id smallint not null references public.chapters (id),
  verse_refs text[] not null,
  title_en text not null,
  definition jsonb not null,
  published boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.notifications (
  id bigint generated always as identity primary key,
  title text not null,
  body text not null,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.downloads (
  id text primary key,
  kind text not null check (kind in ('commentary', 'audio', 'language')),
  title text not null,
  language text not null,
  url text not null,
  bytes bigint not null,
  sha256 text not null,
  license text not null,
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['chapters','verses','translations','commentaries','audio_assets','animation_lessons','notifications','downloads'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "public read" on public.%I for select to anon, authenticated using (true)', t);
    execute format('create policy "admin insert" on public.%I for insert to authenticated with check ((select public.is_admin()))', t);
    execute format('create policy "admin update" on public.%I for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    execute format('create policy "admin delete" on public.%I for delete to authenticated using ((select public.is_admin()))', t);
  end loop;
end $$;
create trigger chapters_touch before update on public.chapters for each row execute function public.touch_updated_at();
create trigger verses_touch before update on public.verses for each row execute function public.touch_updated_at();
create trigger translations_touch before update on public.translations for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('tts-cache', 'tts-cache', true, 10485760, array['audio/mpeg'])
on conflict (id) do nothing;

create policy "avatars: owner writes own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars: owner updates own folder" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars: owner deletes own folder" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- TTS rate limiting (used by the tts edge function with the service role)
create table public.tts_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default current_date,
  characters integer not null default 0,
  primary key (user_id, day)
);
alter table public.tts_usage enable row level security;
create policy "own usage: read" on public.tts_usage for select to authenticated using (user_id = (select auth.uid()));
