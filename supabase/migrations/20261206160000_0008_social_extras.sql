-- 0008: comment likes, Nano views, @mentions, who liked a post, caption edits,
-- posts and story replies inside messages, and unsending messages.

-- Notifications learn two new kinds -------------------------------------------

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (
  type in ('like', 'comment', 'reply', 'follow', 'follow_request', 'follow_accept', 'mention', 'comment_like')
);

-- Comment likes ------------------------------------------------------------------

create table public.comment_likes (
  comment_id uuid not null references public.comments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index comment_likes_user_idx on public.comment_likes (user_id);
alter table public.comment_likes enable row level security;
revoke all on public.comment_likes from anon;
create policy "See likes on comments you can see" on public.comment_likes
  for select to authenticated using (exists (select 1 from public.comments c where c.id = comment_id));

create or replace function public.set_comment_like(p_comment uuid, p_liked boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  post_author uuid;
  comment_author uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select p.author_id, c.author_id into post_author, comment_author
  from public.comments c join public.posts p on p.id = c.post_id
  where c.id = p_comment;
  if post_author is null or not public.can_view(post_author) then raise exception 'not_found'; end if;
  if public.blocked_between(me, comment_author) then raise exception 'blocked'; end if;
  if p_liked then
    insert into public.comment_likes (comment_id, user_id) values (p_comment, me) on conflict do nothing;
  else
    delete from public.comment_likes where comment_id = p_comment and user_id = me;
  end if;
  return jsonb_build_object(
    'liked', p_liked,
    'like_count', (select count(*) from public.comment_likes l where l.comment_id = p_comment)
  );
end;
$$;

create or replace function private.notify_comment_like()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  comment_author uuid;
  comment_post uuid;
begin
  if tg_op = 'INSERT' then
    select author_id, post_id into comment_author, comment_post from public.comments where id = new.comment_id;
    if comment_author is not null and comment_author <> new.user_id then
      insert into public.notifications (recipient_id, actor_id, type, post_id, comment_id)
      values (comment_author, new.user_id, 'comment_like', comment_post, new.comment_id);
    end if;
    return new;
  end if;
  delete from public.notifications
  where type = 'comment_like' and actor_id = old.user_id and comment_id = old.comment_id;
  return old;
end;
$$;

create trigger comment_likes_notify after insert or delete on public.comment_likes
  for each row execute function private.notify_comment_like();

-- Comments now carry their likes.
create or replace function public.post_comments(p_post uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  author uuid;
begin
  select author_id into author from public.posts where id = p_post;
  if author is null or not public.can_view(author) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'body', c.body, 'created_at', c.created_at, 'parent_id', c.parent_id,
      'author', public.profile_card(c.author_id),
      'can_delete', c.author_id = auth.uid() or author = auth.uid(),
      'like_count', (select count(*) from public.comment_likes l where l.comment_id = c.id),
      'liked', exists (select 1 from public.comment_likes l where l.comment_id = c.id and l.user_id = auth.uid())
    ) order by c.created_at)
    from public.comments c
    where c.post_id = p_post and not public.blocked_between(auth.uid(), c.author_id)
  ), '[]'::jsonb);
end;
$$;

create or replace function public.add_comment(p_post uuid, p_body text, p_parent uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  author uuid;
  parent uuid := p_parent;
  new_id uuid;
begin
  select author_id into author from public.posts where id = p_post;
  if author is null or not public.can_view(author) then raise exception 'not_found'; end if;
  if public.blocked_between(me, author) then raise exception 'blocked'; end if;
  if parent is not null then
    -- Replies stay one level deep: a reply to a reply joins its thread.
    select coalesce(c.parent_id, c.id) into parent from public.comments c where c.id = parent and c.post_id = p_post;
    if parent is null then raise exception 'invalid_parent'; end if;
  end if;
  insert into public.comments (post_id, author_id, parent_id, body)
  values (p_post, me, parent, btrim(coalesce(p_body, '')))
  returning id into new_id;
  return (
    select jsonb_build_object(
      'id', c.id, 'body', c.body, 'created_at', c.created_at, 'parent_id', c.parent_id,
      'author', public.profile_card(c.author_id), 'can_delete', true,
      'like_count', 0, 'liked', false
    )
    from public.comments c where c.id = new_id
  );
end;
$$;

-- Mentions -----------------------------------------------------------------------

-- People named with @ in a caption or comment hear about it, when they are
-- allowed to see the post.
create or replace function private.notify_mentions(p_actor uuid, p_post uuid, p_comment uuid, p_text text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  post_author uuid;
  author_private boolean;
begin
  select p.author_id, pr.is_private into post_author, author_private
  from public.posts p join public.profiles pr on pr.id = p.author_id
  where p.id = p_post;
  if post_author is null then return; end if;
  insert into public.notifications (recipient_id, actor_id, type, post_id, comment_id)
  select distinct pr.id, p_actor, 'mention', p_post, p_comment
  from (
    select rtrim(lower(t.x[1]), '.') as username
    from regexp_matches(coalesce(p_text, ''), '@([A-Za-z0-9._]{3,30})', 'g') as t(x)
    limit 20
  ) named
  join public.profiles pr on pr.username = named.username
  where pr.id <> p_actor
    -- The post's author already hears about comments on it.
    and not (p_comment is not null and pr.id = post_author)
    and not public.blocked_between(p_actor, pr.id)
    and (
      not author_private
      or pr.id = post_author
      or exists (
        select 1 from public.follows f
        where f.follower_id = pr.id and f.following_id = post_author and f.status = 'accepted'
      )
    );
end;
$$;

create or replace function private.mentions_from_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.notify_mentions(new.author_id, new.post_id, new.id, new.body);
  return new;
end;
$$;

create trigger comments_mentions after insert on public.comments
  for each row execute function private.mentions_from_comment();

create or replace function private.mentions_from_post()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  added text;
begin
  if tg_op = 'INSERT' then
    perform private.notify_mentions(new.author_id, new.id, null, new.caption);
  elsif new.caption is distinct from old.caption then
    -- An edited caption only notifies people who weren't named before.
    select string_agg('@' || d.n, ' ') into added
    from (
      select lower(t.x[1]) as n from regexp_matches(new.caption, '@([A-Za-z0-9._]{3,30})', 'g') as t(x)
      except
      select lower(t.x[1]) from regexp_matches(old.caption, '@([A-Za-z0-9._]{3,30})', 'g') as t(x)
    ) d;
    if added is not null then
      perform private.notify_mentions(new.author_id, new.id, null, added);
    end if;
  end if;
  return new;
end;
$$;

create trigger posts_mentions after insert or update of caption on public.posts
  for each row execute function private.mentions_from_post();

-- Nano views ---------------------------------------------------------------------

create table public.post_views (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.post_views enable row level security;
revoke all on public.post_views from anon;
create policy "See your own views" on public.post_views
  for select to authenticated using (user_id = (select auth.uid()));

-- One view per person; your own views don't count.
create or replace function public.mark_post_viewed(p_post uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  author uuid;
begin
  if me is null then return; end if;
  select author_id into author from public.posts where id = p_post;
  if author is null or author = me or not public.can_view(author) then return; end if;
  insert into public.post_views (post_id, user_id) values (p_post, me) on conflict do nothing;
end;
$$;

-- Posts now carry their view count.
create or replace function public.post_json(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when not public.can_view(p.author_id) then null else jsonb_build_object(
    'id', p.id,
    'kind', p.kind,
    'caption', p.caption,
    'alt_text', p.alt_text,
    'created_at', p.created_at,
    'author', public.profile_card(p.author_id),
    'media', coalesce((
      select jsonb_agg(jsonb_build_object(
        'type', m.media_type, 'path', m.path, 'cover_path', m.cover_path,
        'width', m.width, 'height', m.height, 'duration_ms', m.duration_ms
      ) order by m.position)
      from public.post_media m where m.post_id = p.id
    ), '[]'::jsonb),
    'like_count', (select count(*) from public.likes l where l.post_id = p.id),
    'comment_count', (select count(*) from public.comments c where c.post_id = p.id),
    'view_count', (select count(*) from public.post_views v where v.post_id = p.id),
    'liked', exists (select 1 from public.likes l where l.post_id = p.id and l.user_id = auth.uid()),
    'saved', exists (select 1 from public.saves s where s.post_id = p.id and s.user_id = auth.uid())
  ) end
  from public.posts p where p.id = p_id;
$$;

-- Who liked a post ---------------------------------------------------------------

create or replace function public.post_likers(p_post uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  author uuid;
begin
  select author_id into author from public.posts where id = p_post;
  if author is null or not public.can_view(author) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(public.profile_card(x.user_id) || jsonb_build_object('following', x.status) order by x.created_at desc)
    from (
      select l.user_id, l.created_at, coalesce(f.status, 'none') as status
      from public.likes l
      left join public.follows f on f.follower_id = auth.uid() and f.following_id = l.user_id
      where l.post_id = p_post and not public.blocked_between(auth.uid(), l.user_id)
      order by l.created_at desc
      limit 300
    ) x
  ), '[]'::jsonb);
end;
$$;

-- Editing a caption --------------------------------------------------------------

create or replace function public.update_caption(p_post uuid, p_caption text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.posts set caption = left(btrim(coalesce(p_caption, '')), 2200)
  where id = p_post and author_id = auth.uid();
  if not found then raise exception 'not_found'; end if;
  return public.post_json(p_post);
end;
$$;

-- Posts and story replies inside messages ----------------------------------------

alter table public.messages
  add column kind text not null default 'text' check (kind in ('text', 'post', 'story_reply', 'story_like')),
  add column post_id uuid references public.posts (id) on delete set null,
  add column story_id uuid references public.stories (id) on delete set null;
alter table public.messages drop constraint if exists messages_body_check;
alter table public.messages add constraint messages_body_check
  check (char_length(body) <= 2000 and (kind <> 'text' or char_length(btrim(body)) >= 1));

create policy "Unsend your own messages" on public.messages
  for delete to authenticated using (sender_id = (select auth.uid()));

create or replace function public.message_json(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id,
    'body', m.body,
    'sender_id', m.sender_id,
    'created_at', m.created_at,
    'kind', m.kind,
    'post_id', m.post_id,
    'post', case when m.post_id is not null then public.post_json(m.post_id) end,
    'story', case when m.story_id is not null then (
      select jsonb_build_object(
        'id', s.id,
        -- The picture shows only while the story is up.
        'path', case when s.expires_at > now() then s.media_path end,
        'author', public.profile_card(s.author_id)
      )
      from public.stories s where s.id = m.story_id
    ) end
  )
  from public.messages m
  where m.id = p_id and public.is_member(m.conversation_id);
$$;

create or replace function public.get_message(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public.message_json(p_id);
$$;

drop function if exists public.send_message(uuid, text);
create or replace function public.send_message(
  p_conv uuid,
  p_body text,
  p_kind text default 'text',
  p_post uuid default null,
  p_story uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_other uuid;
  v_kind text := coalesce(p_kind, 'text');
  v_author uuid;
  v_id uuid;
  v_at timestamptz;
begin
  if not public.is_member(p_conv) then raise exception 'not_found'; end if;
  select user_id into v_other from public.conversation_members where conversation_id = p_conv and user_id <> me limit 1;
  if v_other is not null and public.blocked_between(me, v_other) then raise exception 'blocked'; end if;
  if v_kind not in ('text', 'post', 'story_reply', 'story_like') then raise exception 'invalid_kind'; end if;
  if v_kind = 'post' then
    select author_id into v_author from public.posts where id = p_post;
    if v_author is null or not public.can_view(v_author) then raise exception 'not_found'; end if;
  elsif v_kind in ('story_reply', 'story_like') then
    select author_id into v_author from public.stories where id = p_story and expires_at > now();
    if v_author is null or v_author is distinct from v_other or not public.can_view(v_author) then
      raise exception 'not_found';
    end if;
  end if;
  insert into public.messages (conversation_id, sender_id, body, kind, post_id, story_id)
  values (
    p_conv, me, btrim(coalesce(p_body, '')), v_kind,
    case when v_kind = 'post' then p_post end,
    case when v_kind in ('story_reply', 'story_like') then p_story end
  )
  returning id, created_at into v_id, v_at;
  update public.conversations set last_message_at = v_at where id = p_conv;
  update public.conversation_members set last_read_at = v_at where conversation_id = p_conv and user_id = me;
  return public.message_json(v_id);
end;
$$;

create or replace function public.conversation_messages(p_conv uuid, p_before timestamptz default null, p_limit int default 40)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.message_json(m.id) order by m.created_at desc), '[]'::jsonb)
  from (
    select id, created_at from public.messages
    where conversation_id = p_conv and public.is_member(p_conv)
      and created_at < coalesce(p_before, now() + interval '1 minute')
    order by created_at desc
    limit least(greatest(coalesce(p_limit, 40), 1), 100)
  ) m;
$$;

create or replace function public.my_conversations()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(x.obj order by x.last_at desc), '[]'::jsonb)
  from (
    select jsonb_build_object(
        'id', c.id,
        'other', public.profile_card(o.user_id),
        'last_message', (
          select jsonb_build_object('body', m.body, 'sender_id', m.sender_id, 'created_at', m.created_at, 'kind', m.kind)
          from public.messages m where m.conversation_id = c.id order by m.created_at desc limit 1
        ),
        'unread', exists (
          select 1 from public.messages m
          where m.conversation_id = c.id and m.sender_id <> auth.uid() and m.created_at > mine.last_read_at
        )
      ) as obj,
      coalesce((select max(m.created_at) from public.messages m where m.conversation_id = c.id), c.last_message_at) as last_at
    from public.conversation_members mine
    join public.conversations c on c.id = mine.conversation_id
    join public.conversation_members o on o.conversation_id = c.id and o.user_id <> mine.user_id
    where mine.user_id = auth.uid()
      and exists (select 1 from public.messages m where m.conversation_id = c.id)
      and not public.blocked_between(auth.uid(), o.user_id)
  ) x;
$$;

-- Only signed-in people can call the new functions.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any (array[
      'set_comment_like', 'post_comments', 'add_comment', 'mark_post_viewed', 'post_json', 'post_likers',
      'update_caption', 'message_json', 'get_message', 'send_message', 'conversation_messages', 'my_conversations'
    ])
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
