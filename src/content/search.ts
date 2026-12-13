import type { Verse } from './index';
import { TOPICS, type Topic } from './topics';

export type SearchHit = {
  id: string;
  score: number;
  field: 'ref' | 'topic' | 'english' | 'hindi' | 'sanskrit' | 'transliteration' | 'words';
  snippet: string;
};

export type SearchResult = { hits: SearchHit[]; topic?: Topic; chapter?: number };

type Doc = {
  id: string;
  en: string;
  enRaw: string;
  hi: string;
  hiRaw: string;
  sa: string;
  tr: string;
  words: string;
  extra: boolean;
};

const DEVANAGARI = /[ऀ-ॿ]/;

/** Lower-case ASCII with IAST diacritics removed: "Kṛṣṇa" → "krsna". */
export function foldLatin(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Devanagari without punctuation, nukta-insensitive, anusvara-insensitive. */
export function foldDevanagari(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[।॥|0-9०-९.,;:!?'"“”‘’()\-—–]/g, ' ')
    .replace(/़/g, '')
    .replace(/[ंँ]/g, 'ं')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Simple phonetic folding so "krishna", "krsna" and "kṛṣṇa" meet. */
function phonetic(s: string): string {
  return s
    .replace(/sh/g, 's')
    .replace(/ri/g, 'r')
    .replace(/aa/g, 'a')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/w/g, 'v');
}

export class SearchIndex {
  private docs: Doc[];

  constructor(verses: Verse[]) {
    this.docs = verses.map((v) => {
      const enRaw = `${v.t.siva} ${v.t.purohit} ${v.cm?.siva ?? ''}`;
      return {
        id: v.id,
        enRaw,
        en: foldLatin(enRaw),
        hiRaw: v.t.hi ?? '',
        hi: foldDevanagari(v.t.hi ?? ''),
        sa: foldDevanagari(v.sa.join(' ')),
        tr: phonetic(foldLatin(v.tr.join(' '))).replace(/\s+/g, ''),
        words: foldLatin(v.wm.map((w) => w[1]).join(' ')),
        extra: !!v.extra,
      };
    });
  }

  search(query: string, limit = 120): SearchResult {
    const q = query.trim();
    if (!q) return { hits: [] };

    const ref = /^(\d{1,2})\s*[.:,\s-]\s*(\d{1,2})$/.exec(q);
    if (ref) {
      const id = `${Number(ref[1])}.${Number(ref[2])}`;
      const doc = this.docs.find((d) => d.id === id);
      return { hits: doc ? [{ id, score: 1000, field: 'ref', snippet: snippetAround(doc.enRaw, '') }] : [] };
    }
    const chapterOnly = /^(?:ch(?:apter)?\s*)?(\d{1,2})$/i.exec(q);
    if (chapterOnly && Number(chapterOnly[1]) >= 1 && Number(chapterOnly[1]) <= 18) {
      return { hits: [], chapter: Number(chapterOnly[1]) };
    }

    const topic = matchTopic(q);
    const scores = new Map<string, SearchHit>();
    const add = (hit: SearchHit) => {
      const prev = scores.get(hit.id);
      if (!prev || prev.score < hit.score) scores.set(hit.id, hit);
    };

    if (topic) {
      topic.refs.forEach((id, i) => {
        const doc = this.docs.find((d) => d.id === id);
        if (doc) add({ id, score: 500 - i, field: 'topic', snippet: snippetAround(doc.enRaw, '') });
      });
    }

    if (DEVANAGARI.test(q)) {
      const needle = foldDevanagari(q);
      for (const d of this.docs) {
        const inSa = d.sa.indexOf(needle);
        const inHi = d.hi.indexOf(needle);
        if (inSa >= 0) add({ id: d.id, score: 200 + wordBoundaryBonus(d.sa, inSa, needle), field: 'sanskrit', snippet: '' });
        else if (inHi >= 0) add({ id: d.id, score: 150 + wordBoundaryBonus(d.hi, inHi, needle), field: 'hindi', snippet: snippetAround(d.hiRaw, q) });
      }
    } else {
      const terms = foldLatin(q).split(' ').filter((t) => t.length > 1);
      if (terms.length === 0) return { hits: [...scores.values()], topic };
      const translitNeedle = phonetic(terms.join(''));
      for (const d of this.docs) {
        let score = 0;
        let field: SearchHit['field'] = 'english';
        const allInEnglish = terms.every((t) => d.en.includes(t));
        if (allInEnglish) {
          score = 60;
          for (const t of terms) {
            const re = new RegExp(`\\b${escapeRe(t)}\\b`);
            if (re.test(d.en)) score += 25;
            else if (new RegExp(`\\b${escapeRe(t)}`).test(d.en)) score += 12;
          }
        }
        if (translitNeedle.length >= 3 && d.tr.includes(translitNeedle)) {
          const s = 120 + translitNeedle.length;
          if (s > score) {
            score = s;
            field = 'transliteration';
          }
        }
        if (!score && terms.every((t) => d.words.includes(t))) {
          score = 40;
          field = 'words';
        }
        if (score) add({ id: d.id, score: score - (d.extra ? 5 : 0), field, snippet: field === 'english' ? snippetAround(d.enRaw, terms[0]) : snippetAround(d.enRaw, '') });
      }
    }

    const hits = [...scores.values()].sort((a, b) => b.score - a.score || compareIds(a.id, b.id)).slice(0, limit);
    return { hits, topic };
  }
}

export function matchTopic(q: string): Topic | undefined {
  const latin = foldLatin(q);
  const deva = foldDevanagari(q);
  return TOPICS.find((t) =>
    t.aliases.some((a) => (DEVANAGARI.test(a) ? foldDevanagari(a) === deva : foldLatin(a) === latin)),
  );
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function wordBoundaryBonus(hay: string, at: number, needle: string): number {
  const before = at === 0 || hay[at - 1] === ' ';
  const after = at + needle.length >= hay.length || hay[at + needle.length] === ' ';
  return (before ? 20 : 0) + (after ? 10 : 0);
}

export function compareIds(a: string, b: string): number {
  const [ac, av] = a.split('.').map(Number);
  const [bc, bv] = b.split('.').map(Number);
  return ac - bc || av - bv;
}

export function snippetAround(text: string, term: string, radius = 70): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!term) return clean.length > radius * 2 ? `${clean.slice(0, radius * 2).trimEnd()}…` : clean;
  const i = clean.toLowerCase().indexOf(term.toLowerCase());
  if (i < 0) return clean.length > radius * 2 ? `${clean.slice(0, radius * 2).trimEnd()}…` : clean;
  const start = Math.max(0, i - radius);
  const end = Math.min(clean.length, i + term.length + radius);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end).trim()}${end < clean.length ? '…' : ''}`;
}
