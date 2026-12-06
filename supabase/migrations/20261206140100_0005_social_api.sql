-- NARO social API: everything the app calls, as functions with their own
-- checks, plus triggers that write notifications.

-- Posts as JSON ---------------------------------------------------------------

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
    'liked', exists (select 1 from public.likes l where l.post_id = p.id and l.user_id = auth.uid()),
    'saved', exists (select 1 from public.saves s where s.post_id = p.id and s.user_id = auth.uid())
  ) end
  from public.posts p where p.id = p_id;
$$;

-- Feeds -----------------------------------------------------------------------

create or replace function public.home_feed(p_before timestamptz default null, p_limit int default 12)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.post_json(x.id) order by x.created_at desc), '[]'::jsonb)
  from (
    select p.id, p.created_at
    from public.posts p
    where p.kind = 'photo'
      and p.created_at < coalesce(p_before, now() + interval '1 minute')
      and (
        p.author_id = (select auth.uid())
        or exists (
          select 1 from public.follows f
          where f.follower_id = (select auth.uid()) and f.following_id = p.author_id and f.status = 'accepted'
        )
      )
      and not exists (select 1 from public.hidden_posts h where h.user_id = (select auth.uid()) and h.post_id = p.id)
    order by p.created_at desc
    limit least(greatest(coalesce(p_limit, 12), 1), 50)
  ) x;
$$;

create or replace function public.explore_feed(p_before timestamptz default null, p_limit int default 30)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.post_json(x.id) order by x.created_at desc), '[]'::jsonb)
  from (
    select p.id, p.created_at
    from public.posts p
    join public.profiles a on a.id = p.author_id
    where p.author_id <> (select auth.uid())
      and not a.is_private
      and p.created_at < coalesce(p_before, now() + interval '1 minute')
      and not exists (select 1 from public.hidden_posts h where h.user_id = (select auth.uid()) and h.post_id = p.id)
    order by p.created_at desc
    limit least(greatest(coalesce(p_limit, 30), 1), 60)
  ) x;
$$;

create or replace function public.nano_feed(p_before timestamptz default null, p_limit int default 8)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.post_json(x.id) order by x.created_at desc), '[]'::jsonb)
  from (
    select p.id, p.created_at
    from public.posts p
    where p.kind = 'nano'
      and p.created_at < coalesce(p_before, now() + interval '1 minute')
      and not exists (select 1 from public.hidden_posts h where h.user_id = (select auth.uid()) and h.post_id = p.id)
    order by p.created_at desc
    limit least(greatest(coalesce(p_limit, 8), 1), 30)
  ) x;
$$;

create or replace function public.profile_posts(p_user uuid, p_kind text default 'photo', p_before timestamptz default null, p_limit int default 30)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.post_json(x.id) order by x.created_at desc), '[]'::jsonb)
  from (
    select p.id, p.created_at
    from public.posts p
    where p.author_id = p_user
      and p.kind = coalesce(p_kind, 'photo')
      and p.created_at < coalesce(p_before, now() + interval '1 minute')
    order by p.created_at desc
    limit least(greatest(coalesce(p_limit, 30), 1), 60)
  ) x;
$$;

create or replace function public.saved_posts(p_before timestamptz default null, p_limit int default 30)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.post_json(x.post_id) order by x.created_at desc), '[]'::jsonb)
  from (
    select s.post_id, s.created_at
    from public.saves s
    join public.posts p on p.id = s.post_id
    where s.user_id = (select auth.uid())
      and s.created_at < coalesce(p_before, now() + interval '1 minute')
    order by s.created_at desc
    limit least(greatest(coalesce(p_limit, 30), 1), 60)
  ) x;
$$;

create or replace function public.hashtag_posts(p_tag text, p_before timestamptz default null, p_limit int default 30)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with t as (select regexp_replace(lower(coalesce(p_tag, '')), '[^a-z0-9_]', '', 'g') as tag)
  select coalesce(jsonb_agg(public.post_json(x.id) order by x.created_at desc), '[]'::jsonb)
  from (
    select p.id, p.created_at
    from public.posts p, t
    where t.tag <> ''
      and p.caption ~* ('(^|[^a-z0-9_])#' || t.tag || '([^a-z0-9_]|$)')
      and p.created_at < coalesce(p_before, now() + interval '1 minute')
    order by p.created_at desc
    limit least(greatest(coalesce(p_limit, 30), 1), 60)
  ) x;
$$;

create or replace function public.search_hashtags(p_query text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (select regexp_replace(lower(coalesce(p_query, '')), '[^a-z0-9_]', '', 'g') as v)
  select coalesce(jsonb_agg(jsonb_build_object('tag', t.tag, 'count', t.n) order by t.n desc, t.tag), '[]'::jsonb)
  from (
    select x.tag, count(*) as n
    from (
      select lower((regexp_matches(p.caption, '#([A-Za-z0-9_]+)', 'g'))[1]) as tag
      from public.posts p
    ) x, q
    where q.v <> '' and x.tag like q.v || '%'
    group by x.tag
    order by n desc, x.tag
    limit 10
  ) t;
$$;

-- Creating and acting on posts ------------------------------------------------

create or replace function public.create_post(p_kind text, p_caption text, p_alt_text text, p_media jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  new_id uuid;
  item jsonb;
  i int := 0;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_kind not in ('photo', 'nano') then raise exception 'invalid_kind'; end if;
  if jsonb_typeof(p_media) <> 'array' or jsonb_array_length(p_media) not between 1 and 10 then
    raise exception 'invalid_media';
  end if;
  if p_kind = 'nano' and jsonb_array_length(p_media) <> 1 then raise exception 'invalid_media'; end if;

  insert into public.posts (author_id, kind, caption, alt_text)
  values (me, p_kind, left(btrim(coalesce(p_caption, '')), 2200), left(btrim(coalesce(p_alt_text, '')), 500))
  returning id into new_id;

  for item in select value from jsonb_array_elements(p_media) loop
    if split_part(coalesce(item ->> 'path', ''), '/', 1) <> me::text
       or (item ->> 'cover_path' is not null and split_part(item ->> 'cover_path', '/', 1) <> me::text) then
      raise exception 'invalid_media_path';
    end if;
    insert into public.post_media (post_id, position, media_type, path, cover_path, width, height, duration_ms)
    values (
      new_id, i,
      case when p_kind = 'nano' then 'video' else 'image' end,
      item ->> 'path', item ->> 'cover_path',
      (item ->> 'width')::int, (item ->> 'height')::int, (item ->> 'duration_ms')::int
    );
    i := i + 1;
  end loop;

  return public.post_json(new_id);
end;
$$;

create or replace function public.set_like(p_post uuid, p_liked boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  author uuid;
begin
  select author_id into author from public.posts where id = p_post;
  if author is null or not public.can_view(author) then raise exception 'not_found'; end if;
  if p_liked then
    insert into public.likes (post_id, user_id) values (p_post, auth.uid()) on conflict do nothing;
  else
    delete from public.likes where post_id = p_post and user_id = auth.uid();
  end if;
  return jsonb_build_object(
    'liked', p_liked,
    'like_count', (select count(*) from public.likes where post_id = p_post)
  );
end;
$$;

create or replace function public.set_save(p_post uuid, p_saved boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  author uuid;
begin
  select author_id into author from public.posts where id = p_post;
  if author is null or not public.can_view(author) then raise exception 'not_found'; end if;
  if p_saved then
    insert into public.saves (post_id, user_id) values (p_post, auth.uid()) on conflict do nothing;
  else
    delete from public.saves where post_id = p_post and user_id = auth.uid();
  end if;
  return jsonb_build_object('saved', p_saved);
end;
$$;

create or replace function public.hide_post(p_post uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.hidden_posts (user_id, post_id) values (auth.uid(), p_post) on conflict do nothing;
$$;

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
      'can_delete', c.author_id = auth.uid() or author = auth.uid()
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
      'author', public.profile_card(c.author_id), 'can_delete', true
    )
    from public.comments c where c.id = new_id
  );
end;
$$;

-- Profiles and relationships --------------------------------------------------

create or replace function public.profile_view(p_username text default null, p_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  t public.profiles;
  rel text;
begin
  if p_id is not null then
    select * into t from public.profiles where id = p_id;
  else
    select * into t from public.profiles where username = lower(btrim(coalesce(p_username, '')));
  end if;
  if t.id is null then return null; end if;
  -- Someone who blocked you looks like they don't exist.
  if t.id <> me and exists (select 1 from public.blocks b where b.blocker_id = t.id and b.blocked_id = me) then
    return null;
  end if;
  select f.status into rel from public.follows f where f.follower_id = me and f.following_id = t.id;
  return jsonb_build_object(
    'id', t.id,
    'username', t.username,
    'full_name', t.full_name,
    'bio', t.bio,
    'website', t.website,
    'avatar_path', t.avatar_path,
    'is_private', t.is_private,
    'post_count', (select count(*) from public.posts p where p.author_id = t.id and p.kind = 'photo'),
    'nano_count', (select count(*) from public.posts p where p.author_id = t.id and p.kind = 'nano'),
    'follower_count', (select count(*) from public.follows f where f.following_id = t.id and f.status = 'accepted'),
    'following_count', (select count(*) from public.follows f where f.follower_id = t.id and f.status = 'accepted'),
    'is_me', t.id = me,
    'following', coalesce(rel, 'none'),
    'follows_me', exists (select 1 from public.follows f where f.follower_id = t.id and f.following_id = me and f.status = 'accepted'),
    'blocked', exists (select 1 from public.blocks b where b.blocker_id = me and b.blocked_id = t.id),
    'can_view', public.can_view(t.id)
  );
end;
$$;

create or replace function public.search_profiles(p_query text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with q as (select lower(btrim(regexp_replace(coalesce(p_query, ''), '[%_\\@]', '', 'g'))) as v)
  select coalesce(jsonb_agg(public.profile_card(x.id) order by x.rank, x.username), '[]'::jsonb)
  from (
    select p.id, p.username,
      case when p.username = q.v then 0 when p.username like q.v || '%' then 1 else 2 end as rank
    from public.profiles p, q
    where q.v <> ''
      and (p.username like q.v || '%' or lower(p.full_name) like '%' || q.v || '%')
      and p.username not like 'pending\_%'
      and not public.blocked_between(auth.uid(), p.id)
    order by rank, p.username
    limit 20
  ) x;
$$;

create or replace function public.suggested_profiles(p_limit int default 10)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.profile_card(x.id) order by x.followers desc, x.created_at desc), '[]'::jsonb)
  from (
    select p.id, p.created_at,
      (select count(*) from public.follows f where f.following_id = p.id and f.status = 'accepted') as followers
    from public.profiles p
    where p.id <> auth.uid()
      and p.username not like 'pending\_%'
      and not exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.following_id = p.id)
      and not public.blocked_between(auth.uid(), p.id)
    order by followers desc, p.created_at desc
    limit least(greatest(coalesce(p_limit, 10), 1), 30)
  ) x;
$$;

create or replace function public.follow_user(p_target uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  private boolean;
  result text;
begin
  if me is null or p_target is null or p_target = me then raise exception 'invalid_target'; end if;
  if public.blocked_between(me, p_target) then raise exception 'blocked'; end if;
  select is_private into private from public.profiles where id = p_target;
  if private is null then raise exception 'not_found'; end if;
  insert into public.follows (follower_id, following_id, status)
  values (me, p_target, case when private then 'pending' else 'accepted' end)
  on conflict (follower_id, following_id) do nothing;
  select status into result from public.follows where follower_id = me and following_id = p_target;
  return result;
end;
$$;

create or replace function public.unfollow_user(p_target uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.follows where follower_id = auth.uid() and following_id = p_target;
$$;

create or replace function public.respond_follow_request(p_follower uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_accept then
    update public.follows set status = 'accepted'
    where follower_id = p_follower and following_id = auth.uid() and status = 'pending';
  else
    delete from public.follows
    where follower_id = p_follower and following_id = auth.uid() and status = 'pending';
  end if;
end;
$$;

create or replace function public.remove_follower(p_follower uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.follows where follower_id = p_follower and following_id = auth.uid();
$$;

create or replace function public.follow_list(p_user uuid, p_which text default 'followers')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if not public.can_view(p_user) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(
      public.profile_card(x.id) || jsonb_build_object(
        'following', coalesce((select f2.status from public.follows f2 where f2.follower_id = me and f2.following_id = x.id), 'none')
      ) order by x.created_at desc)
    from (
      select case when p_which = 'followers' then f.follower_id else f.following_id end as id, f.created_at
      from public.follows f
      where f.status = 'accepted'
        and ((p_which = 'followers' and f.following_id = p_user) or (p_which <> 'followers' and f.follower_id = p_user))
      order by f.created_at desc
      limit 300
    ) x
    where not public.blocked_between(me, x.id)
  ), '[]'::jsonb);
end;
$$;

create or replace function public.follow_requests()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.profile_card(f.follower_id) order by f.created_at desc), '[]'::jsonb)
  from public.follows f
  where f.following_id = auth.uid() and f.status = 'pending';
$$;

create or replace function public.block_user(p_target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or p_target is null or p_target = me then raise exception 'invalid_target'; end if;
  insert into public.blocks (blocker_id, blocked_id) values (me, p_target) on conflict do nothing;
  delete from public.follows
  where (follower_id = me and following_id = p_target) or (follower_id = p_target and following_id = me);
end;
$$;

create or replace function public.unblock_user(p_target uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.blocks where blocker_id = auth.uid() and blocked_id = p_target;
$$;

-- Stories ---------------------------------------------------------------------

create or replace function public.story_tray()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with visible as (
    select s.*,
      exists (select 1 from public.story_views w where w.story_id = s.id and w.viewer_id = auth.uid()) as viewed
    from public.stories s
    where s.expires_at > now()
      and (
        s.author_id = auth.uid()
        or exists (
          select 1 from public.follows f
          where f.follower_id = auth.uid() and f.following_id = s.author_id and f.status = 'accepted'
        )
      )
      and not public.blocked_between(auth.uid(), s.author_id)
  ),
  groups as (
    select v.author_id,
      jsonb_agg(jsonb_build_object(
        'id', v.id, 'path', v.media_path, 'created_at', v.created_at,
        'expires_at', v.expires_at, 'viewed', v.viewed
      ) order by v.created_at) as stories,
      bool_and(v.viewed) as all_viewed,
      max(v.created_at) as latest
    from visible v
    group by v.author_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'author', public.profile_card(g.author_id),
      'stories', g.stories,
      'all_viewed', g.all_viewed
    ) order by (g.author_id = auth.uid()) desc, g.all_viewed asc, g.latest desc), '[]'::jsonb)
  from groups g;
$$;

create or replace function public.create_story(p_path text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  new_id uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if split_part(coalesce(p_path, ''), '/', 1) <> me::text then raise exception 'invalid_media_path'; end if;
  insert into public.stories (author_id, media_path) values (me, p_path) returning id into new_id;
  return jsonb_build_object('id', new_id);
end;
$$;

create or replace function public.mark_story_viewed(p_story uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.story_views (story_id, viewer_id)
  select s.id, auth.uid() from public.stories s
  where s.id = p_story and s.author_id <> auth.uid() and s.expires_at > now() and public.can_view(s.author_id)
  on conflict do nothing;
$$;

create or replace function public.story_viewers(p_story uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.profile_card(w.viewer_id) order by w.viewed_at desc), '[]'::jsonb)
  from public.story_views w
  join public.stories s on s.id = w.story_id
  where w.story_id = p_story and s.author_id = auth.uid();
$$;

-- Notifications ---------------------------------------------------------------

create or replace function public.my_notifications(p_limit int default 60)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', n.id,
      'type', n.type,
      'created_at', n.created_at,
      'read', n.read_at is not null,
      'actor', public.profile_card(n.actor_id),
      'post_id', n.post_id,
      'post_kind', (select p.kind from public.posts p where p.id = n.post_id),
      'post_thumb', (
        select coalesce(m.cover_path, case when m.media_type = 'image' then m.path end)
        from public.post_media m where m.post_id = n.post_id order by m.position limit 1
      ),
      'comment', (select left(c.body, 140) from public.comments c where c.id = n.comment_id),
      'actor_following', coalesce((
        select f.status from public.follows f where f.follower_id = auth.uid() and f.following_id = n.actor_id
      ), 'none')
    ) order by n.created_at desc), '[]'::jsonb)
  from (
    select * from public.notifications
    where recipient_id = auth.uid() and not public.blocked_between(auth.uid(), actor_id)
    order by created_at desc
    limit least(greatest(coalesce(p_limit, 60), 1), 100)
  ) n;
$$;

create or replace function public.mark_notifications_read()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notifications set read_at = now()
  where recipient_id = auth.uid() and read_at is null;
$$;

create or replace function public.unread_counts()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'notifications', (
      select count(*) from public.notifications
      where recipient_id = auth.uid() and read_at is null
    ),
    'messages', (
      select count(*) from public.conversation_members cm
      where cm.user_id = auth.uid()
        and exists (
          select 1 from public.messages m
          where m.conversation_id = cm.conversation_id and m.sender_id <> auth.uid() and m.created_at > cm.last_read_at
        )
    ),
    'requests', (
      select count(*) from public.follows where following_id = auth.uid() and status = 'pending'
    )
  );
$$;

create or replace function private.notify_like()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  author uuid;
begin
  select author_id into author from public.posts where id = new.post_id;
  if author is not null and author <> new.user_id then
    insert into public.notifications (recipient_id, actor_id, type, post_id)
    values (author, new.user_id, 'like', new.post_id);
  end if;
  return new;
end;
$$;

create or replace function private.unnotify_like()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notifications
  where type = 'like' and actor_id = old.user_id and post_id = old.post_id;
  return old;
end;
$$;

create or replace function private.notify_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  author uuid;
  parent_author uuid;
begin
  select author_id into author from public.posts where id = new.post_id;
  if author is not null and author <> new.author_id then
    insert into public.notifications (recipient_id, actor_id, type, post_id, comment_id)
    values (author, new.author_id, 'comment', new.post_id, new.id);
  end if;
  if new.parent_id is not null then
    select author_id into parent_author from public.comments where id = new.parent_id;
    if parent_author is not null and parent_author <> new.author_id and parent_author is distinct from author then
      insert into public.notifications (recipient_id, actor_id, type, post_id, comment_id)
      values (parent_author, new.author_id, 'reply', new.post_id, new.id);
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.notify_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.notifications (recipient_id, actor_id, type)
    values (new.following_id, new.follower_id, case when new.status = 'pending' then 'follow_request' else 'follow' end);
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    update public.notifications set type = 'follow'
    where recipient_id = new.following_id and actor_id = new.follower_id and type = 'follow_request';
    insert into public.notifications (recipient_id, actor_id, type)
    values (new.follower_id, new.following_id, 'follow_accept');
  elsif tg_op = 'DELETE' then
    delete from public.notifications
    where recipient_id = old.following_id and actor_id = old.follower_id and type in ('follow_request', 'follow');
    return old;
  end if;
  return new;
end;
$$;

create trigger likes_notify after insert on public.likes
  for each row execute function private.notify_like();
create trigger likes_unnotify after delete on public.likes
  for each row execute function private.unnotify_like();
create trigger comments_notify after insert on public.comments
  for each row execute function private.notify_comment();
create trigger follows_notify after insert or update or delete on public.follows
  for each row execute function private.notify_follow();

-- Profiles: avatar files must be the owner's; going public accepts requests.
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
  new.full_name := btrim(new.full_name);
  new.bio := btrim(new.bio);
  if new.username <> old.username
     and exists (select 1 from private.reserved_usernames r where r.username = new.username) then
    raise exception 'username_unavailable';
  end if;
  if new.avatar_path is not null and new.avatar_path is distinct from old.avatar_path
     and split_part(new.avatar_path, '/', 1) <> new.id::text then
    raise exception 'invalid_avatar_path';
  end if;
  return new;
end;
$$;

create or replace function private.accept_requests_when_public()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.is_private and not new.is_private then
    update public.follows set status = 'accepted' where following_id = new.id and status = 'pending';
  end if;
  return new;
end;
$$;

create trigger profiles_went_public after update of is_private on public.profiles
  for each row execute function private.accept_requests_when_public();

-- Direct messages -------------------------------------------------------------

create or replace function public.start_dm(p_other uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  conv uuid;
begin
  if me is null or p_other is null or p_other = me then raise exception 'invalid_target'; end if;
  if not exists (select 1 from public.profiles where id = p_other) then raise exception 'not_found'; end if;
  if public.blocked_between(me, p_other) then raise exception 'blocked'; end if;
  select a.conversation_id into conv
  from public.conversation_members a
  join public.conversation_members b on b.conversation_id = a.conversation_id and b.user_id = p_other
  where a.user_id = me
    and (select count(*) from public.conversation_members c where c.conversation_id = a.conversation_id) = 2
  limit 1;
  if conv is null then
    insert into public.conversations default values returning id into conv;
    insert into public.conversation_members (conversation_id, user_id) values (conv, me), (conv, p_other);
  end if;
  return conv;
end;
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
          select jsonb_build_object('body', m.body, 'sender_id', m.sender_id, 'created_at', m.created_at)
          from public.messages m where m.conversation_id = c.id order by m.created_at desc limit 1
        ),
        'unread', exists (
          select 1 from public.messages m
          where m.conversation_id = c.id and m.sender_id <> auth.uid() and m.created_at > mine.last_read_at
        )
      ) as obj,
      c.last_message_at as last_at
    from public.conversation_members mine
    join public.conversations c on c.id = mine.conversation_id
    join public.conversation_members o on o.conversation_id = c.id and o.user_id <> mine.user_id
    where mine.user_id = auth.uid()
      and exists (select 1 from public.messages m where m.conversation_id = c.id)
      and not public.blocked_between(auth.uid(), o.user_id)
  ) x;
$$;

create or replace function public.conversation_info(p_conv uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.conversation_id,
    'other', public.profile_card(o.user_id),
    'other_last_read_at', o.last_read_at
  )
  from public.conversation_members o
  where o.conversation_id = p_conv and o.user_id <> auth.uid() and public.is_member(p_conv)
  limit 1;
$$;

create or replace function public.conversation_messages(p_conv uuid, p_before timestamptz default null, p_limit int default 40)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'body', m.body, 'sender_id', m.sender_id, 'created_at', m.created_at
    ) order by m.created_at desc), '[]'::jsonb)
  from (
    select * from public.messages
    where conversation_id = p_conv and public.is_member(p_conv)
      and created_at < coalesce(p_before, now() + interval '1 minute')
    order by created_at desc
    limit least(greatest(coalesce(p_limit, 40), 1), 100)
  ) m;
$$;

create or replace function public.send_message(p_conv uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  other uuid;
  msg public.messages;
begin
  if not public.is_member(p_conv) then raise exception 'not_found'; end if;
  select user_id into other from public.conversation_members where conversation_id = p_conv and user_id <> me limit 1;
  if other is not null and public.blocked_between(me, other) then raise exception 'blocked'; end if;
  insert into public.messages (conversation_id, sender_id, body)
  values (p_conv, me, btrim(coalesce(p_body, '')))
  returning * into msg;
  update public.conversations set last_message_at = msg.created_at where id = p_conv;
  update public.conversation_members set last_read_at = msg.created_at where conversation_id = p_conv and user_id = me;
  return jsonb_build_object('id', msg.id, 'body', msg.body, 'sender_id', msg.sender_id, 'created_at', msg.created_at);
end;
$$;

create or replace function public.mark_conversation_read(p_conv uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.conversation_members set last_read_at = now()
  where conversation_id = p_conv and user_id = auth.uid();
$$;

alter publication supabase_realtime add table public.messages;

-- Account ---------------------------------------------------------------------

create or replace function public.delete_my_account()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.users where id = auth.uid();
$$;

-- Only signed-in people can call these.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any (array[
      'blocked_between', 'can_view', 'profile_card', 'is_member', 'post_json', 'home_feed',
      'explore_feed', 'nano_feed', 'profile_posts', 'saved_posts', 'hashtag_posts', 'search_hashtags',
      'create_post', 'set_like', 'set_save', 'hide_post', 'post_comments', 'add_comment',
      'profile_view', 'search_profiles', 'suggested_profiles', 'follow_user', 'unfollow_user',
      'respond_follow_request', 'remove_follower', 'follow_list', 'follow_requests', 'block_user',
      'unblock_user', 'story_tray', 'create_story', 'mark_story_viewed', 'story_viewers',
      'my_notifications', 'mark_notifications_read', 'unread_counts', 'start_dm', 'my_conversations',
      'conversation_info', 'conversation_messages', 'send_message', 'mark_conversation_read',
      'delete_my_account'
    ])
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
