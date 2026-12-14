#!/usr/bin/env python3
"""Builds Gitazen's scripture content from pinned public sources.

Nothing here writes or rewrites scripture. The script:
  * takes the Sanskrit text from the IIT Kanpur Gita Supersite edition as packaged by
    vedicscriptures/bhagavad-gita-data (the scripture itself is public domain) and checks
    it letter by letter against a second edition (github.com/gita/gita);
  * takes Swami Sivananda's and Shri Purohit Swami's translations exactly as published in
    the Gita Initiative's dataset (github.com/gita/gita, The Unlicense), using its
    *original* translation file (archive/translation_old.json), not the grammar-"corrected"
    one that dataset now ships;
  * repairs only mechanical artifacts of how that text was scraped (verse-number prefixes,
    lost colons/dashes shown as double spaces, the "qu" letter pair dropped from Swami
    Sivananda's English, "?" used as a list separator) and records every repair;
  * transliterates Devanagari to IAST with translit.py and checks it against an independent
    IAST transliteration of every verse (vedicscriptures/bhagavad-gita-data);
  * cross-checks the Sanskrit of both sources and of the Hindi dataset letter by letter;
  * renumbers chapter 13 to the standard 700-verse count (Arjuna's opening question, found
    only in some recensions, is kept as 13.0 and marked as not counted);
  * fails if there are not exactly 18 chapters and 700 counted verses.

Usage: build_content.py --gita <gita/gita checkout> --vs <bhagavad-gita-data checkout>
                         [--hindi content-sources/jdhruv14/geeta_dataset.csv]
                         --out src/content/data [--packs build/packs]
"""
from __future__ import annotations

import argparse
import csv
import difflib
import glob
import gzip
import hashlib
import json
import os
import re
import sys
import unicodedata
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(__file__))
from translit import to_iast  # noqa: E402

EXPECTED_COUNTS = [47, 72, 43, 42, 29, 47, 30, 28, 34, 42, 55, 20, 34, 27, 20, 24, 28, 78]
DEVANAGARI = re.compile(r'[ऀ-ॿ]')
SPEAKERS = [
    (re.compile(r'^धृतराष्ट्र\s*उवाच'), 'dhritarashtra'),
    (re.compile(r'^स[ञं]\s*जय\s*उवाच|^सञ्जय\s*उवाच|^संजय\s*उवाच'), 'sanjaya'),
    (re.compile(r'^अर्जुन\s*उवाच'), 'arjuna'),
    (re.compile(r'^श्री\s*भगवानुवाच'), 'krishna'),
]
SANSKRIT_COMMENTATORS = {
    'Sri Shankaracharya': ('shankara', 'Ādi Śaṅkarācārya', '8th c.'),
    'Sri Ramanujacharya': ('ramanuja', 'Śrī Rāmānujācārya', '11th–12th c.'),
    'Sri Madhavacharya': ('madhva', 'Śrī Madhvācārya', '13th c.'),
    'Sri Abhinavgupta': ('abhinavagupta', 'Abhinavagupta', '10th–11th c.'),
    'Sri Sridhara Swami': ('sridhara', 'Śrīdhara Svāmī', '14th c.'),
    'Sri Madhusudan Saraswati': ('madhusudana', 'Madhusūdana Sarasvatī', '16th c.'),
    'Sri Vallabhacharya': ('vallabha', 'Śrī Vallabhācārya', '15th–16th c.'),
    'Sri Anandgiri': ('anandagiri', 'Ānandagiri', '13th c.'),
    'Sri Jayatritha': ('jayatirtha', 'Jayatīrtha', '14th c.'),
    'Sri Neelkanth': ('nilakantha', 'Nīlakaṇṭha Caturdhara', '17th c.'),
    'Sri Dhanpati': ('dhanapati', 'Dhanapati Sūri', '18th c.'),
    'Sri Purushottamji': ('purushottama', 'Puruṣottama', '17th c.'),
    'Sri Vedantadeshikacharya Venkatanatha': ('vedantadeshika', 'Vedānta Deśika (Veṅkaṭanātha)', '13th–14th c.'),
}

repairs: Counter = Counter()
QU_LOG: Counter = Counter()
repair_examples: dict[str, list[str]] = defaultdict(list)


def note(kind: str, example: str) -> None:
    repairs[kind] += 1
    if len(repair_examples[kind]) < 6:
        repair_examples[kind].append(example)


def letters(s: str) -> str:
    """Devanagari letters only, for comparing two editions of the same verse."""
    s = unicodedata.normalize('NFC', s)
    s = re.sub(r'[।॥|0-9०-९.\-\s‌‍]', '', s)
    return ''.join(ch for ch in s if DEVANAGARI.match(ch))


# ---------------------------------------------------------------- English cleanup

# Common "qu" words that the vocabulary texts happen not to contain.
EXTRA_QU_WORDS = {
    'quarter', 'quarters', 'quench', 'quenched', 'quest', 'quiver', 'quivering', 'quake', 'quaking',
    'equipoise', 'equable', 'quell', 'quelled', 'vanquish', 'vanquished', 'liquid', 'liquids',
    'adequate', 'inadequate', 'eloquent', 'eloquence', 'square', 'squander', 'query', 'queries',
    'inquiry', 'inquire', 'enquire', 'enquiry', 'requite', 'quintessence', 'equitable', 'iniquity',
    'iniquities', 'antiquity', 'ubiquitous', 'quality', 'qualities', 'quiescent', 'quiescence',
}


class QuRestorer:
    """Swami Sivananda's English in the source lost every "qu" ("eal" for "equal",
    "conered" for "conquered"). A word is repaired only when it is not an English word
    seen in the other translations and inserting "qu" at exactly one place yields one."""

    def __init__(self, corpus: list[str], qu_corpus: list[str]):
        words = Counter(w.lower() for t in corpus for w in re.findall(r"[A-Za-z]+", t))
        more = Counter(w.lower() for t in qu_corpus for w in re.findall(r"[A-Za-z]+", t))
        self.vocab = set(words)
        self.qu = {w for w in list(words) + list(more) if 'qu' in w} | EXTRA_QU_WORDS

    def word(self, w: str) -> str:
        lw = w.lower()
        if lw in self.vocab or len(lw) < 2:
            return w
        cands = {lw[:i] + 'qu' + lw[i:] for i in range(len(lw) + 1)} & self.qu
        if len(cands) != 1:
            return w
        fixed = cands.pop()
        if w[0].isupper():
            fixed = fixed[0].upper() + fixed[1:]
        note('restored "qu"', f'{w} → {fixed}')
        QU_LOG[f'{w} → {fixed}'] += 1
        return fixed

    def text(self, t: str) -> str:
        return re.sub(r"[A-Za-z]+", lambda m: self.word(m.group(0)), t)


def strip_verse_prefix(t: str) -> str:
    t = t.strip()
    t = re.sub(r'^English Commentary By Swami Sivananda\s*', '', t)
    t = re.sub(r'^\d+\.\d+(?:\s*[-–]\s*\d+\.\d+)?\.?\s*', '', t)
    return t.strip()


def fix_spacing(t: str, kind: str) -> str:
    # A lost colon after "said/asked/replied" shows up as two spaces.
    t2 = re.sub(r'\b(said|asked|replied|spoke)\s{2,}(?=\S)', r'\1: ', t)
    if t2 != t:
        note('restored ":" after a speaker', kind)
    t = t2
    t = re.sub(r'\s*\n\s*', ' ', t)  # hard line wraps inside a sentence
    # A lost em dash between two clauses shows up as exactly two spaces.
    t2 = re.sub(r'(?<=[A-Za-z)])  (?=[a-z(])', ' — ', t)
    if t2 != t:
        note('restored "—" between clauses', kind)
    t = re.sub(r'\s{2,}', ' ', t2)
    return t.strip()


def clean_purohit(t: str) -> str:
    t = strip_verse_prefix(t)
    t = re.sub(r'\s+', ' ', t).strip()
    if t.count('"') % 2 == 1:
        if t.startswith('"'):
            t = t[1:]
        elif t.endswith('"'):
            t = t[:-1]
        note('removed an unmatched quotation mark (Purohit)', t[:60])
    return t.strip()


def parse_sivananda_commentary(raw: str, qu: QuRestorer):
    """Returns (word_meanings: list[[sa, en]], commentary: str | None)."""
    t = strip_verse_prefix(raw)
    if not t or 'did not comment on this sloka' in t:
        return [], None
    m = re.search(r'\.?\s*(No\s+[Cc]ommentary\.?|Commentary\b:?)', t)
    words_part, comm = (t[:m.start()], t[m.end():]) if m else (t, '')
    pairs: list[list[str]] = []
    for seg in words_part.split('?'):
        seg = seg.strip()
        if not seg:
            continue
        mm = re.match(r'^([ऀ-ॿ‌‍]+(?:\s+[ऀ-ॿ‌‍]+)*)\s*(.*)$', seg)
        if mm and mm.group(1):
            pairs.append([mm.group(1).strip(), qu.text(mm.group(2).strip().rstrip('.').strip())])
        elif pairs:
            pairs[-1][1] = (pairs[-1][1] + ', ' + qu.text(seg)).strip(', ')
            note('joined a word-meaning fragment', seg[:40])
    comm = comm.strip()
    if comm and not re.search(r'[A-Za-z\u0900-\u097F]', comm):
        comm = ''
    if comm:
        comm = re.sub(r'(?<=[a-z\)])\.(?=[A-Z])', '. ', comm)
        comm = re.sub(r'\?\s+(?=[a-z])', ', ', comm)  # "?" stood in for a comma
        comm = qu.text(fix_spacing(comm, 'Sivananda commentary'))
    return pairs, (comm or None)


# The second edition divides these verses differently (it moves "हृषीकेशं तदा वाक्यमिदमाह
# महीपते" into 1.21 and the "अर्जुन उवाच" label of 1.28 to the front). The Supersite division
# is kept because every translation used here follows it; build_content checks the pair.
DIVISION_DIFFERENCES = {
    (1, 20): 'second edition ends 1.20 before "हृषीकेशं तदा वाक्यमिदमाह महीपते" (Supersite division kept)',
    (1, 21): 'second edition starts 1.21 with "हृषीकेशं तदा वाक्यमिदमाह महीपते" (Supersite division kept)',
    (1, 28): 'second edition places "अर्जुन उवाच" before the first half-line (Supersite placement kept)',
}

# Where the Supersite text prints a variant in brackets, keep the reading of the common
# printed text (which the second edition also has) and drop the bracket.
VARIANT_READINGS = {
    (1, 19): ('तुमुलोऽभ्यनुनादयन्', 'तुमुलो व्यनुनादयन्'),
    (1, 44): ('नरके नियतं', 'नरकेऽनियतं'),
    (2, 64): ('विमुक्तैस्तु', 'वियुक्तैस्तु'),
    (8, 7): ('संशयः', 'संशयम्'),
}


def vs_sanskrit(slok: str, key):
    """Supersite verse text -> (lines, indices of speaker-label lines)."""
    t = unicodedata.normalize('NFC', slok)
    t = re.sub(r'\|\|[०-९\-]+\|\|', '', t)
    if key in VARIANT_READINGS:
        old, new = VARIANT_READINGS[key]
        assert old in t, (key, old)
        t = t.replace(old, new, 1)
        note('variant reading: kept the common printed text', f'{key[0]}.{key[1]} {new}')
    t = re.sub(r'\s*\((?:or|var)(?![A-Za-z])[^)]*\)', '', t)
    raw = [ln.strip() for ln in t.split('\n') if ln.strip()]
    content_idx = [i for i, ln in enumerate(raw) if not is_speaker_label(ln.rstrip('| '))]
    lines, spk = [], []
    for i, ln in enumerate(raw):
        body = re.sub(r'\s+', ' ', ln.rstrip('| ')).strip()
        if is_speaker_label(body):
            spk.append(len(lines))
            lines.append(body)
        elif content_idx and i == content_idx[-1]:
            lines.append(body + ' ॥')
        elif ln.endswith('|'):
            lines.append(body + ' ।')
        else:
            lines.append(body)
    return lines, spk


def is_speaker_label(body: str) -> bool:
    return len(body) <= 24 and any(rx.match(body) for rx, _ in SPEAKERS) and body.endswith(('उवाच', 'वाच'))


def fix_legacy_devanagari(t: str) -> str:
    """Repairs a legacy-font conversion bug in the second edition (only used for the
    cross-check): an i-sign typed after a virama belongs after the whole conjunct."""
    t = unicodedata.normalize('NFC', t).replace('ृ़', 'ॄ').replace('़ऽ', 'ऽ')
    cons = '[\u0915-\u0939\u0958-\u095F]'
    return re.sub(f'(्)ि((?:{cons}्)*{cons})', r'\1\2ि', t)


def speaker_of(line: str | None):
    if not line:
        return None
    for rx, who in SPEAKERS:
        if rx.match(line):
            return who
    return None


def iast_line(dev: str) -> str:
    s = to_iast(dev).replace("''", '')  # ऽऽ marks a merged long vowel; IAST writes nothing
    return re.sub(r'\s+', ' ', s).strip()


# ---------------------------------------------------------------- Hindi

def load_hindi(path: str):
    rows = {}
    with open(path, newline='', encoding='utf-8-sig') as f:
        for r in csv.DictReader(f):
            rows[(int(r['chapter']), int(r['verse']))] = r
    return rows


def clean_hindi(t: str, key) -> str:
    t0 = unicodedata.normalize('NFC', t).strip()
    t = t0.replace('|', '।')
    # OCR leftovers of the printed verse number, e.g. "।। २७व" or "।। २८वेंका उत्तरार्ध और २९"
    t = re.sub(r'\s*(?:।।|॥)\s*[०-९0-9].*$', '', t)
    t = re.sub(r'\s*।\s*$', '', t)
    t = re.sub(r'\s+', ' ', t).strip()
    t = t + '।' if t and not t.endswith(('।', '?', '!')) else t
    if t.rstrip('।') != t0.replace('|', '।').strip().rstrip('।').strip():
        note('Hindi: removed an OCR verse-number remnant or stray danda', f'{key[0]}.{key[1]}')
    return t


# ---------------------------------------------------------------- main

def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--gita', required=True)
    ap.add_argument('--vs', required=True)
    ap.add_argument('--hindi')
    ap.add_argument('--out', required=True)
    ap.add_argument('--packs')
    ap.add_argument('--report', default='content-sources/REPORT.md')
    args = ap.parse_args()

    G = lambda *p: os.path.join(args.gita, *p)  # noqa: E731
    verses_src = json.load(open(G('data', 'verse.json')))
    trans_old = json.load(open(G('archive', 'translation_old.json')))
    commentary = json.load(open(G('data', 'commentary.json')))
    chapters_src = {c['chapter_number']: c for c in json.load(open(G('data', 'chapters.json')))}

    vs = {}
    for f in glob.glob(os.path.join(args.vs, 'slok', '*.json')):
        d = json.load(open(f))
        vs[(d['chapter'], d['verse'])] = d

    by_author = defaultdict(dict)
    for x in trans_old:
        by_author[(x['authorName'], 'translation')][x['verse_id']] = x['description']
    for x in commentary:
        by_author[(x['authorName'], 'commentary')][x['verse_id']] = x['description']

    # Vocabulary for the "qu" repair comes only from texts that kept their "qu": Purohit and
    # Prabhupada (both scraped from other sites) and the dataset's re-typed translation file.
    corpus = [x['description'] for x in trans_old if x['authorName'] == 'Shri Purohit Swami']
    qu_corpus = [x['description'] for x in json.load(open(G('data', 'translation.json'))) if x['lang'] == 'english']
    for d in vs.values():
        if isinstance(d.get('prabhu'), dict):
            corpus += [v for k, v in d['prabhu'].items() if k in ('et', 'ec') and isinstance(v, str)]
    qu = QuRestorer(corpus, qu_corpus)

    hindi = load_hindi(args.hindi) if args.hindi and os.path.exists(args.hindi) else None

    problems: list[str] = []
    report: list[str] = []
    chapters_out = []
    all_verses = []
    packs = defaultdict(dict)

    for ch in range(1, 19):
        src_rows = sorted((v for v in verses_src if v['chapter_number'] == ch), key=lambda v: v['verse_number'])
        current_speaker = None
        out_rows = []
        for v in src_rows:
            sv = v['verse_number']
            vnum = sv - 1 if ch == 13 else sv
            extra = ch == 13 and sv == 1
            vid = v['id']
            ref = vs.get((ch, sv))
            if ref is None:
                problems.append(f'{ch}.{sv}: missing in the Supersite edition')
                continue
            lines, spk = vs_sanskrit(ref['slok'], (ch, sv))
            first_speaker = current_speaker
            for i in spk:
                current_speaker = speaker_of(lines[i]) or current_speaker
                if i == 0:
                    first_speaker = current_speaker
            # cross-check against the second edition
            a = letters(''.join(lines))
            b = letters(fix_legacy_devanagari(re.sub(r'।।\s*\d+\.\d+\s*।।', '', v['text'])))
            ratio = difflib.SequenceMatcher(None, a, b).ratio()
            if (ch, sv) in DIVISION_DIFFERENCES:
                report.append(f'- {ch}.{vnum}: {DIVISION_DIFFERENCES[(ch, sv)]}')
            elif ratio < 0.9:
                problems.append(f'{ch}.{sv}: the two Sanskrit editions disagree ({ratio:.3f})')
            elif a != b:
                report.append(f'- {ch}.{vnum}: orthographic difference between editions ({ratio:.3f})')
            # transliteration check against the reference IAST
            mine = re.sub(r"[|.\s']", '', ''.join(iast_line(ln) for ln in lines))
            theirs = unicodedata.normalize('NFC', re.sub(r'\|\|[\d\-]+\|\|', '', ref['iast']))
            theirs = re.sub(r"\s*\((?:or|var)(?![A-Za-z])[^)]*\)", '', theirs)
            theirs = re.sub(r"[|.\s'’]", '', theirs.replace('ṁ', 'ṃ').replace('r̥', 'ṛ').replace('l̥', 'ḷ'))
            if (ch, sv) not in VARIANT_READINGS and mine != theirs:
                problems.append(f'{ch}.{sv}: IAST disagrees with the reference transliteration')

            siva_t = by_author[('Swami Sivananda', 'translation')].get(vid, '')
            pur_t = by_author[('Shri Purohit Swami', 'translation')].get(vid, '')
            siva_c = by_author[('Swami Sivananda', 'commentary')].get(vid, '')
            siva = qu.text(fix_spacing(strip_verse_prefix(siva_t), 'Sivananda translation'))
            pur = clean_purohit(pur_t)
            wm, comm = parse_sivananda_commentary(siva_c, qu)
            if not siva:
                problems.append(f'{ch}.{vnum}: missing Sivananda translation')
            if not pur:
                problems.append(f'{ch}.{vnum}: missing Purohit translation')

            row = {
                'c': ch,
                'v': vnum,
                'sp': first_speaker,
                'sa': lines,
                'tr': [iast_line(ln) for ln in lines],
                't': {'siva': siva, 'purohit': pur},
                'wm': wm,
            }
            if spk:
                row['spk'] = spk
            if comm:
                row['cm'] = {'siva': comm}
            if extra:
                row['extra'] = True

            if hindi is not None:
                h = hindi.get((ch, sv))
                if h is None:
                    problems.append(f'{ch}.{sv}: no Hindi row')
                else:
                    ratio = difflib.SequenceMatcher(None, letters(re.sub(r'\([^)]*\)', '', h['sanskrit'])), letters(''.join(lines))).ratio()
                    if ratio < 0.9:
                        problems.append(f'{ch}.{sv}: Hindi row belongs to a different verse ({ratio:.2f})')
                    else:
                        row['t']['hi'] = clean_hindi(h['hindi'], (ch, vnum))

            for author, (key, _name, _era) in SANSKRIT_COMMENTATORS.items():
                txt = by_author[(author, 'commentary')].get(vid)
                if txt and 'did not comment' not in txt and len(letters(txt)) > 20:
                    packs[key][f'{ch}.{vnum}'] = unicodedata.normalize('NFC', txt.strip())

            out_rows.append(row)
        if ch == 1:
            g1 = {v['verse_number']: v['text'] for v in src_rows}
            mine = letters(''.join(''.join(r['sa']) for r in out_rows if r['v'] in (20, 21)))
            theirs = letters(fix_legacy_devanagari(re.sub(r'।।\s*\d+\.\d+\s*।।', '', g1[20] + g1[21])))
            if difflib.SequenceMatcher(None, sorted(mine), sorted(theirs)).ratio() < 0.95:
                problems.append('1.20–1.21: the editions disagree beyond the verse division')
            mine = letters(''.join(next(r['sa'] for r in out_rows if r['v'] == 28)))
            theirs = letters(fix_legacy_devanagari(re.sub(r'।।\s*\d+\.\d+\s*।।', '', g1[28])))
            if difflib.SequenceMatcher(None, sorted(mine), sorted(theirs)).ratio() < 0.95:
                problems.append('1.28: the editions disagree beyond the speaker placement')
        counted = [r for r in out_rows if not r.get('extra')]
        if len(counted) != EXPECTED_COUNTS[ch - 1]:
            problems.append(f'chapter {ch}: {len(counted)} verses, expected {EXPECTED_COUNTS[ch - 1]}')
        nums = [r['v'] for r in counted]
        if nums != list(range(1, len(counted) + 1)):
            problems.append(f'chapter {ch}: verse numbers are not 1..n')
        all_verses += counted

        colo = vs.get((ch, max(k[1] for k in vs if k[0] == ch)))
        colophon = None
        if colo and 'ध्यायः' in colo['slok']:
            c_lines = [re.sub(r'\|\|[०-९]+\|\|', '', ln).strip() for ln in colo['slok'].split('\n') if ln.strip()]
            colophon = {'sa': c_lines, 'tr': [iast_line(ln) for ln in c_lines]}
        meta = chapters_src[ch]
        chapters_out.append({'id': ch, 'nameSa': meta['name'], 'verseCount': len(counted), 'colophon': colophon})

        os.makedirs(os.path.join(args.out, 'verses'), exist_ok=True)
        with open(os.path.join(args.out, 'verses', f'ch{ch:02d}.json'), 'w', encoding='utf-8') as f:
            json.dump(out_rows, f, ensure_ascii=False, separators=(',', ':'))

    if len(all_verses) != 700:
        problems.append(f'{len(all_verses)} counted verses, expected 700')
    ids = [f"{r['c']}.{r['v']}" for r in all_verses]
    if len(set(ids)) != len(ids):
        problems.append('duplicate verse ids')
    if hindi is not None:
        missing_hi = [i for i, r in zip(ids, all_verses) if not r['t'].get('hi')]
        if missing_hi:
            problems.append(f'Hindi missing for {len(missing_hi)} verses: {missing_hi[:10]}')

    with open(os.path.join(args.out, 'chapters.json'), 'w', encoding='utf-8') as f:
        json.dump(chapters_out, f, ensure_ascii=False, indent=1)

    # Downloadable commentary packs (not bundled with the app).
    catalog = []
    if args.packs:
        os.makedirs(args.packs, exist_ok=True)
        for author, (key, name, era) in SANSKRIT_COMMENTATORS.items():
            body = json.dumps({'id': key, 'author': name, 'era': era, 'language': 'sa', 'verses': packs[key]},
                              ensure_ascii=False, separators=(',', ':')).encode('utf-8')
            gz = gzip.compress(body, mtime=0)
            fname = f'commentary-{key}.json.gz'
            open(os.path.join(args.packs, fname), 'wb').write(gz)
            catalog.append({'id': f'commentary-{key}', 'kind': 'commentary', 'author': name, 'era': era,
                            'language': 'sa', 'file': fname, 'bytes': len(gz), 'rawBytes': len(body),
                            # Checksum of the uncompressed JSON: gzip bytes differ between zlib
                            # builds, the content does not. 'bytes' is the approximate download size.
                            'sha256': hashlib.sha256(body).hexdigest(), 'verses': len(packs[key])})
        with open(os.path.join(args.out, 'packs.json'), 'w', encoding='utf-8') as f:
            json.dump(catalog, f, ensure_ascii=False, indent=1)

    # Validation report
    lines = ['# Gitazen content build report', '',
             f'- Chapters: {len(chapters_out)}', f'- Counted verses: {len(all_verses)} (plus 13.0, kept but not counted)',
             f'- Hindi translations: {"included" if hindi is not None else "not included (source not fetched)"}',
             f'- Problems: {len(problems)}', '']
    lines += ['## Problems', ''] + ([f'- {p}' for p in problems] or ['- None']) + ['']
    lines += ['## Mechanical repairs', '']
    for k, n in repairs.most_common():
        lines.append(f'- **{k}**: {n} (e.g. ' + '; '.join(repair_examples[k][:4]) + ')')
    lines += ['', '### Every "qu" repair', '', ', '.join(f'{k} ×{n}' for k, n in sorted(QU_LOG.items()))]
    lines += ['', '## Edition differences (Sanskrit)', ''] + (report[:200] or ['- None'])
    os.makedirs(os.path.dirname(args.report), exist_ok=True)
    open(args.report, 'w', encoding='utf-8').write('\n'.join(lines) + '\n')

    print('\n'.join(lines[:8]))
    if problems:
        print('\n'.join(problems[:40]))
        sys.exit(1)


if __name__ == '__main__':
    main()
