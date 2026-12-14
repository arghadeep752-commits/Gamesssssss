-- Covering indexes for content foreign keys (Supabase performance advisor 0001).
create index if not exists animation_lessons_chapter_idx on public.animation_lessons (chapter_id);
create index if not exists audio_assets_chapter_idx on public.audio_assets (chapter_id);
