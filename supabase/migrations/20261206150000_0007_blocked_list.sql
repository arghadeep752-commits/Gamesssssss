-- The accounts you've blocked, newest first, so you can unblock them in Settings.
create or replace function public.my_blocked()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.profile_card(b.blocked_id) order by b.created_at desc), '[]'::jsonb)
  from public.blocks b
  where b.blocker_id = auth.uid();
$$;

revoke all on function public.my_blocked() from public, anon;
grant execute on function public.my_blocked() to authenticated;
