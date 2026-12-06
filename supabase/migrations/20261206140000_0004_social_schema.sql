-- NARO social schema: follows, blocks, posts (photo posts and Nano videos share
-- one table), media, likes, comments, saves, hidden posts, stories and views,
-- notifications, reports and direct messages. Every table has RLS; writes that
-- need checks go through security-definer functions in 0005.

-- Helpers ---------------------------------------------------------------------

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on public.blocks (blocked_id);

create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  following_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'accepted' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);
create index follows_following_idx on public.follows (following_id, status);

create or replace function public.blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks x
    where (x.blocker_id = a and x.blocked_id = b) or (x.blocker_id = b and x.blocked_id = a)
  );
$$;

-- Whether the signed-in person may see another account's posts and stories.
create or replace function public.can_view(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target = auth.uid()
    or (
      not public.blocked_between(auth.uid(), target)
      and (
        not coalesce((select p.is_private from public.profiles p where p.id = target), true)
        or exists (
          select 1 from public.follows f
          where f.follower_id = auth.uid() and f.following_id = target and f.status = 'accepted'
        )
      )
    );
$$;

create or replace function public.profile_card(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'full_name', p.full_name,
    'avatar_path', p.avatar_path,
    'is_private', p.is_private
  )
  from public.profiles p where p.id = p_id;
$$;

-- Posts -----------------------------------------------------------------------

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'photo' check (kind in ('photo', 'nano')),
  caption text not null default '' check (char_length(caption) <= 2200),
  alt_text text not null default '' check (char_length(alt_text) <= 500),
  created_at timestamptz not null default now()
);
create index posts_author_idx on public.posts (author_id, kind, created_at desc);
create index posts_kind_idx on public.posts (kind, created_at desc);

create table public.post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  position int not null default 0,
  media_type text not null check (media_type in ('image', 'video')),
  path text not null,
  cover_path text,
  width int,
  height int,
  duration_ms int,
  unique (post_id, position)
);

create table public.likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index likes_user_idx on public.likes (user_id);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  parent_id uuid references public.comments (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index comments_post_idx on public.comments (post_id, created_at);

create table public.saves (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index saves_user_idx on public.saves (user_id, created_at desc);

create table public.hidden_posts (
  user_id uuid not null references public.profiles (id) on delete cascade,
  post_id uuid not null references public.posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

-- Stories ---------------------------------------------------------------------

create table public.stories (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  media_path text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index stories_author_idx on public.stories (author_id, expires_at desc);

create table public.story_views (
  story_id uuid not null references public.stories (id) on delete cascade,
  viewer_id uuid not null references public.profiles (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (story_id, viewer_id)
);

-- Notifications and reports ---------------------------------------------------

create table public.notifications (
  id bigint generated always as identity primary key,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('like', 'comment', 'reply', 'follow', 'follow_request', 'follow_accept')),
  post_id uuid references public.posts (id) on delete cascade,
  comment_id uuid references public.comments (id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);

create table public.reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  target_type text not null check (target_type in ('post', 'comment', 'profile', 'story')),
  target_id uuid not null,
  reason text not null check (reason in ('spam', 'harassment', 'hate', 'violence', 'nudity', 'self_harm', 'false_information', 'intellectual_property', 'other')),
  details text not null default '' check (char_length(details) <= 500),
  status text not null default 'open' check (status in ('open', 'reviewing', 'actioned', 'dismissed')),
  created_at timestamptz not null default now()
);

-- Direct messages -------------------------------------------------------------

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index conversation_members_user_idx on public.conversation_members (user_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index messages_conversation_idx on public.messages (conversation_id, created_at desc);

create or replace function public.is_member(conv uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members m
    where m.conversation_id = conv and m.user_id = auth.uid()
  );
$$;

-- Row level security ----------------------------------------------------------

alter table public.blocks enable row level security;
alter table public.follows enable row level security;
alter table public.posts enable row level security;
alter table public.post_media enable row level security;
alter table public.likes enable row level security;
alter table public.comments enable row level security;
alter table public.saves enable row level security;
alter table public.hidden_posts enable row level security;
alter table public.stories enable row level security;
alter table public.story_views enable row level security;
alter table public.notifications enable row level security;
alter table public.reports enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

revoke all on public.blocks, public.follows, public.posts, public.post_media, public.likes,
  public.comments, public.saves, public.hidden_posts, public.stories, public.story_views,
  public.notifications, public.reports, public.conversations, public.conversation_members,
  public.messages from anon;

create policy "See your own blocks" on public.blocks
  for select to authenticated using (blocker_id = (select auth.uid()));

create policy "See follows you're part of or can view" on public.follows
  for select to authenticated using (
    follower_id = (select auth.uid())
    or following_id = (select auth.uid())
    or (status = 'accepted' and public.can_view(following_id))
  );

create policy "See posts you're allowed to" on public.posts
  for select to authenticated using (public.can_view(author_id));
create policy "Edit your own captions" on public.posts
  for update to authenticated using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "Delete your own posts" on public.posts
  for delete to authenticated using (author_id = (select auth.uid()));

create policy "See media of visible posts" on public.post_media
  for select to authenticated using (exists (select 1 from public.posts p where p.id = post_id));

create policy "See likes on visible posts" on public.likes
  for select to authenticated using (exists (select 1 from public.posts p where p.id = post_id));

create policy "See comments on visible posts" on public.comments
  for select to authenticated using (exists (select 1 from public.posts p where p.id = post_id));
create policy "Delete your comments or comments on your posts" on public.comments
  for delete to authenticated using (
    author_id = (select auth.uid())
    or exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select auth.uid()))
  );

create policy "See your saves" on public.saves
  for select to authenticated using (user_id = (select auth.uid()));

create policy "See your hidden posts" on public.hidden_posts
  for select to authenticated using (user_id = (select auth.uid()));

create policy "See active stories you're allowed to" on public.stories
  for select to authenticated using (expires_at > now() and public.can_view(author_id));
create policy "Delete your own stories" on public.stories
  for delete to authenticated using (author_id = (select auth.uid()));

create policy "See your views and views of your stories" on public.story_views
  for select to authenticated using (
    viewer_id = (select auth.uid())
    or exists (select 1 from public.stories s where s.id = story_id and s.author_id = (select auth.uid()))
  );

create policy "See your notifications" on public.notifications
  for select to authenticated using (recipient_id = (select auth.uid()));

create policy "Send reports as yourself" on public.reports
  for insert to authenticated with check (reporter_id = (select auth.uid()));

create policy "See your conversations" on public.conversations
  for select to authenticated using (public.is_member(id));
create policy "See members of your conversations" on public.conversation_members
  for select to authenticated using (public.is_member(conversation_id));
create policy "See messages in your conversations" on public.messages
  for select to authenticated using (public.is_member(conversation_id));

-- Media storage: public links with random names, uploads only into the
-- uploader's own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media', 'media', true, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
        'video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "Upload into your own media folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Update your own media" on storage.objects
  for update to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Delete your own media" on storage.objects
  for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
