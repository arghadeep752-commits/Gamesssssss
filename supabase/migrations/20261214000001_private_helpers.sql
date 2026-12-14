-- Keep helper functions out of the public API (Supabase security advisor 0028/0029).
-- is_admin() moves to a schema PostgREST does not expose; the signup trigger function
-- can no longer be called as an RPC (triggers do not need EXECUTE).
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to anon, authenticated;

alter policy "admin insert" on public.animation_lessons with check ((select private.is_admin()));
alter policy "admin update" on public.animation_lessons using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy "admin delete" on public.animation_lessons using ((select private.is_admin()));
alter policy "admin insert" on public.audio_assets with check ((select private.is_admin()));
alter policy "admin update" on public.audio_assets using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy "admin delete" on public.audio_assets using ((select private.is_admin()));
alter policy "admin insert" on public.chapters with check ((select private.is_admin()));
alter policy "admin update" on public.chapters using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy "admin delete" on public.chapters using ((select private.is_admin()));
alter policy "admin insert" on public.commentaries with check ((select private.is_admin()));
alter policy "admin update" on public.commentaries using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy "admin delete" on public.commentaries using ((select private.is_admin()));
alter policy "admin insert" on public.downloads with check ((select private.is_admin()));
alter policy "admin update" on public.downloads using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy "admin delete" on public.downloads using ((select private.is_admin()));
alter policy "admin insert" on public.notifications with check ((select private.is_admin()));
alter policy "admin update" on public.notifications using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy "admin delete" on public.notifications using ((select private.is_admin()));
alter policy "admin insert" on public.translations with check ((select private.is_admin()));
alter policy "admin update" on public.translations using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy "admin delete" on public.translations using ((select private.is_admin()));
alter policy "admin insert" on public.verses with check ((select private.is_admin()));
alter policy "admin update" on public.verses using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy "admin delete" on public.verses using ((select private.is_admin()));

drop function public.is_admin();

revoke execute on function public.handle_new_user() from public, anon, authenticated;
