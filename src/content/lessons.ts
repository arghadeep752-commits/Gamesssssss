import { CHAPTERS, type Motif, type Teaching } from './editorial';

export type LessonText = { en: string; hi: string };

export type Scene =
  | { kind: 'title'; chapter: number }
  | { kind: 'context'; text: LessonText }
  | { kind: 'verse'; ref: string }
  | { kind: 'teaching'; ref: string; text: LessonText; motif: Motif }
  | { kind: 'practice'; text: LessonText }
  | { kind: 'recap'; points: Teaching[] };

export type Lesson = {
  id: string;
  chapter: number;
  number: number;
  title: string;
  subtitle: string;
  motif: Motif;
  accent: string;
  verseRefs: string[];
  scenes: Scene[];
  remote?: boolean;
};

/** One lesson per chapter, built from the chapter's introduction and key teachings. */
export const LESSONS: Lesson[] = CHAPTERS.map((ch) => {
  const [first, second, ...rest] = ch.teachings;
  const scenes: Scene[] = [
    { kind: 'title', chapter: ch.id },
    { kind: 'context', text: { en: ch.intro, hi: ch.introHi } },
    { kind: 'verse', ref: first.ref },
    { kind: 'teaching', ref: (second ?? first).ref, text: { en: (second ?? first).en, hi: (second ?? first).hi }, motif: ch.motif },
  ];
  if (rest.length > 0) scenes.push({ kind: 'verse', ref: rest[rest.length - 1].ref });
  scenes.push({ kind: 'practice', text: { en: ch.practice, hi: ch.practiceHi } });
  scenes.push({ kind: 'recap', points: ch.teachings });
  return {
    id: `chapter-${ch.id}`,
    chapter: ch.id,
    number: ch.id,
    title: ch.name,
    subtitle: ch.meaning,
    motif: ch.motif,
    accent: ch.accent,
    verseRefs: ch.teachings.map((t) => t.ref),
    scenes,
  };
});

const MOTIFS: Motif[] = [
  'chariot', 'flame', 'yajna', 'sun', 'lotus', 'lamp', 'pearls', 'om', 'offering',
  'mountain', 'cosmos', 'devotion', 'field', 'strands', 'tree', 'paths', 'faith', 'conch',
];

function isText(x: unknown): x is LessonText {
  return !!x && typeof (x as LessonText).en === 'string' && typeof (x as LessonText).hi === 'string';
}

/**
 * Validates a lesson definition published from the content admin (Supabase
 * animation_lessons.definition). Anything malformed is dropped rather than shown.
 */
export function parseRemoteLesson(row: { id: string; chapter_id: number; title_en: string; definition: unknown }): Lesson | null {
  const d = row.definition as Partial<Lesson> | null;
  if (!d || !Array.isArray(d.scenes) || d.scenes.length === 0) return null;
  const ok = d.scenes.every((s) => {
    switch (s?.kind) {
      case 'title':
        return typeof s.chapter === 'number';
      case 'context':
      case 'practice':
        return isText(s.text);
      case 'verse':
        return typeof s.ref === 'string';
      case 'teaching':
        return typeof s.ref === 'string' && isText(s.text) && MOTIFS.includes(s.motif);
      case 'recap':
        return Array.isArray(s.points);
      default:
        return false;
    }
  });
  if (!ok) return null;
  const base = CHAPTERS[row.chapter_id - 1];
  if (!base) return null;
  return {
    id: row.id,
    chapter: row.chapter_id,
    number: 100 + LESSONS.length,
    title: row.title_en,
    subtitle: typeof d.subtitle === 'string' ? d.subtitle : base.meaning,
    motif: MOTIFS.includes(d.motif as Motif) ? (d.motif as Motif) : base.motif,
    accent: base.accent,
    verseRefs: Array.isArray(d.verseRefs) ? d.verseRefs.filter((r): r is string => typeof r === 'string') : [],
    scenes: d.scenes as Scene[],
    remote: true,
  };
}
