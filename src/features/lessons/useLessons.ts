import { useQuery } from '@tanstack/react-query';
import { LESSONS, parseRemoteLesson, type Lesson } from '../../content/lessons';
import { supabase } from '../../services/supabase';

/** Bundled lessons plus any published from the content admin (never blocks on network). */
export function useLessons(): Lesson[] {
  const remote = useQuery({
    queryKey: ['remote-lessons'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('animation_lessons')
        .select('id, chapter_id, title_en, definition')
        .eq('published', true)
        .order('chapter_id');
      if (error) throw error;
      return (data ?? []).map(parseRemoteLesson).filter((l): l is Lesson => l !== null);
    },
    staleTime: 30 * 60_000,
  });
  const extra = (remote.data ?? []).filter((r) => !LESSONS.some((l) => l.id === r.id));
  return [...LESSONS, ...extra];
}

export function findLesson(lessons: Lesson[], id: string): Lesson | undefined {
  return lessons.find((l) => l.id === id);
}
