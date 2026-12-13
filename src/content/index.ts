import chaptersJson from './data/chapters.json';
import { CHAPTERS, editorialFor, type ChapterEditorial } from './editorial';

export type Speaker = 'krishna' | 'arjuna' | 'sanjaya' | 'dhritarashtra';

/** One verse as stored in src/content/data (built by scripts/content/build_content.py). */
export type RawVerse = {
  c: number;
  v: number;
  sp: Speaker | null;
  sa: string[];
  tr: string[];
  spk?: number[];
  t: { siva: string; purohit: string; hi?: string };
  wm: [string, string][];
  cm?: { siva?: string };
  extra?: boolean;
};

export type Verse = RawVerse & { id: string };

export type Chapter = ChapterEditorial & {
  nameSa: string;
  verseCount: number;
  colophon: { sa: string[]; tr: string[] } | null;
};

// Metro needs literal paths; each chapter's verses are parsed only when first opened.
const loaders: Record<number, () => RawVerse[]> = {
  1: () => require('./data/verses/ch01.json') as RawVerse[],
  2: () => require('./data/verses/ch02.json') as RawVerse[],
  3: () => require('./data/verses/ch03.json') as RawVerse[],
  4: () => require('./data/verses/ch04.json') as RawVerse[],
  5: () => require('./data/verses/ch05.json') as RawVerse[],
  6: () => require('./data/verses/ch06.json') as RawVerse[],
  7: () => require('./data/verses/ch07.json') as RawVerse[],
  8: () => require('./data/verses/ch08.json') as RawVerse[],
  9: () => require('./data/verses/ch09.json') as RawVerse[],
  10: () => require('./data/verses/ch10.json') as RawVerse[],
  11: () => require('./data/verses/ch11.json') as RawVerse[],
  12: () => require('./data/verses/ch12.json') as RawVerse[],
  13: () => require('./data/verses/ch13.json') as RawVerse[],
  14: () => require('./data/verses/ch14.json') as RawVerse[],
  15: () => require('./data/verses/ch15.json') as RawVerse[],
  16: () => require('./data/verses/ch16.json') as RawVerse[],
  17: () => require('./data/verses/ch17.json') as RawVerse[],
  18: () => require('./data/verses/ch18.json') as RawVerse[],
};

const cache = new Map<number, Verse[]>();

type ChapterMeta = { id: number; nameSa: string; verseCount: number; colophon: Chapter['colophon'] };
const META = chaptersJson as ChapterMeta[];

export const TOTAL_VERSES = 700;
export const CHAPTER_COUNT = 18;

export const chapters: Chapter[] = CHAPTERS.map((e) => {
  const m = META[e.id - 1];
  return { ...e, nameSa: m.nameSa, verseCount: m.verseCount, colophon: m.colophon };
});

export function getChapter(id: number): Chapter | undefined {
  return chapters[id - 1];
}

export function getVerses(chapter: number): Verse[] {
  const hit = cache.get(chapter);
  if (hit) return hit;
  const load = loaders[chapter];
  if (!load) return [];
  const list = load().map((r) => ({ ...r, id: `${r.c}.${r.v}` }));
  cache.set(chapter, list);
  return list;
}

export function parseVerseId(id: string): { c: number; v: number } | null {
  const m = /^(\d{1,2})\.(\d{1,2})$/.exec(id);
  if (!m) return null;
  const c = Number(m[1]);
  const v = Number(m[2]);
  if (c < 1 || c > 18) return null;
  return { c, v };
}

export function getVerse(id: string): Verse | undefined {
  const p = parseVerseId(id);
  if (!p) return undefined;
  return getVerses(p.c).find((x) => x.v === p.v);
}

/** Reading order across the whole Gita (includes 13.0, which is not counted). */
export function neighbours(id: string): { prev?: string; next?: string } {
  const p = parseVerseId(id);
  if (!p) return {};
  const list = getVerses(p.c);
  const i = list.findIndex((x) => x.v === p.v);
  let prev: string | undefined;
  let next: string | undefined;
  if (i > 0) prev = list[i - 1].id;
  else if (p.c > 1) {
    const before = getVerses(p.c - 1);
    prev = before[before.length - 1]?.id;
  }
  if (i >= 0 && i < list.length - 1) next = list[i + 1].id;
  else if (p.c < 18) next = getVerses(p.c + 1)[0]?.id;
  return { prev, next };
}

/** Lines of the verse body without the speaker labels. */
export function bodyLines(v: RawVerse, field: 'sa' | 'tr'): string[] {
  const skip = new Set(v.spk ?? []);
  return v[field].filter((_, i) => !skip.has(i));
}

export function allVerses(): Verse[] {
  const out: Verse[] = [];
  for (let c = 1; c <= CHAPTER_COUNT; c += 1) out.push(...getVerses(c));
  return out;
}

export { editorialFor };
