/// <reference types="node" />
// Content integrity tests. Run with `npm test` (node --test via tsx).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DAILY_VERSES, verseOfTheDay } from '../src/content/daily';
import { CHAPTERS } from '../src/content/editorial';
import { allVerses, chapters, getChapter, getVerse, getVerses, neighbours, parseVerseId, TOTAL_VERSES } from '../src/content/index';
import { LESSONS } from '../src/content/lessons';
import { foldDevanagari, foldLatin, SearchIndex } from '../src/content/search';
import { TOPICS } from '../src/content/topics';
import { bn } from '../src/i18n/bn';
import { en } from '../src/i18n/en';
import { hi } from '../src/i18n/hi';

const counted = () => allVerses().filter((v) => !v.extra);
const exists = (id: string) => getVerse(id) !== undefined;

test('18 chapters with the standard 700 verses', () => {
  assert.equal(chapters.length, 18);
  assert.equal(CHAPTERS.length, 18);
  assert.equal(TOTAL_VERSES, 700);
  assert.equal(counted().length, 700);
  const expected = [47, 72, 43, 42, 29, 47, 30, 28, 34, 42, 55, 20, 34, 27, 20, 24, 28, 78];
  chapters.forEach((ch, i) => {
    const vs = getVerses(ch.id).filter((v) => !v.extra);
    assert.equal(vs.length, expected[i], `chapter ${ch.id}`);
    assert.equal(ch.verseCount, expected[i], `chapter ${ch.id} meta`);
    vs.forEach((v, j) => assert.equal(v.v, j + 1, `chapter ${ch.id} numbering`));
  });
});

test('only 13.0 is an extra (uncounted) verse', () => {
  const extras = allVerses().filter((v) => v.extra);
  assert.deepEqual(
    extras.map((v) => v.id),
    ['13.0'],
  );
  assert.match(getVerses(13).find((v) => v.v === 1)!.tr.join(' '), /idaṃ śarīraṃ/);
});

test('verse ids are unique and resolvable', () => {
  const ids = allVerses().map((v) => v.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) {
    assert.ok(parseVerseId(id), id);
    assert.equal(getVerse(id)?.id, id);
  }
  assert.equal(getVerse('19.1'), undefined);
  assert.equal(getVerse('2.73'), undefined);
  assert.equal(parseVerseId('abc'), null);
});

test('every verse carries Sanskrit, transliteration and both English translations', () => {
  for (const v of allVerses()) {
    assert.ok(v.sa.length > 0 && v.sa.every((l) => l.trim().length > 0), `${v.id} sanskrit`);
    assert.equal(v.tr.length, v.sa.length, `${v.id} transliteration lines`);
    assert.ok(v.t.siva.trim().length > 10, `${v.id} sivananda`);
    assert.ok(v.t.purohit.trim().length > 10, `${v.id} purohit`);
    assert.ok(!/[A-Za-z]/.test(v.sa.join('')), `${v.id} latin in sanskrit`);
    assert.ok(!/[क-ह]्ि|ृ़/.test(v.sa.join('')), `${v.id} legacy encoding`);
    assert.ok(!/Revised:/i.test(v.t.siva + v.t.purohit), `${v.id} edited translation`);
  }
});

test('Hindi translation present for all counted verses', () => {
  const missing = counted().filter((v) => !v.t.hi || !/[ऀ-ॿ]/.test(v.t.hi));
  assert.deepEqual(
    missing.map((v) => v.id),
    [],
  );
  for (const v of counted()) assert.ok(!/(।।|॥)\s*[०-९0-9]/.test(v.t.hi!), `${v.id} OCR remnant`);
});

test('no "qu" loss left in the Sivananda text', () => {
  const bad = /\b(eal|eally|conered|eanimity|uestion|uestions|uite|uality|ualities|liuid|uiet|uickly|reuire|reuired)\b/i;
  for (const v of allVerses()) {
    const text = [v.t.siva, v.cm?.siva ?? '', ...v.wm.map((w) => w[1])].join(' ');
    assert.ok(!bad.test(text), `${v.id}: ${bad.exec(text)?.[0]}`);
  }
});

test('speaker labels point at real lines', () => {
  for (const v of allVerses()) {
    for (const i of v.spk ?? []) assert.ok(i >= 0 && i < v.sa.length, `${v.id} speaker line ${i}`);
  }
});

test('editorial teachings, topics, daily verses and lessons reference real verses', () => {
  for (const ch of CHAPTERS) {
    for (const tch of ch.teachings) {
      assert.ok(exists(tch.ref), `teaching ${tch.ref} (chapter ${ch.id})`);
      assert.equal(parseVerseId(tch.ref)!.c, ch.id, `teaching ${tch.ref} belongs to chapter ${ch.id}`);
    }
  }
  for (const tp of TOPICS) for (const r of tp.refs) assert.ok(exists(r), `topic ${tp.key} → ${r}`);
  assert.ok(DAILY_VERSES.length >= 30);
  for (const r of DAILY_VERSES) {
    assert.ok(exists(r), `daily ${r}`);
    assert.ok(!getVerse(r)!.extra, `daily ${r} counted`);
  }
  assert.equal(LESSONS.length, 18);
  for (const l of LESSONS) {
    for (const s of l.scenes) {
      if (s.kind === 'verse' || s.kind === 'teaching') assert.ok(exists(s.ref), `lesson ${l.id} → ${s.ref}`);
    }
    for (const r of l.verseRefs) assert.ok(exists(r), `lesson ${l.id} ref ${r}`);
  }
});

test('verse of the day is stable for a date and always valid', () => {
  const d = new Date(2026, 11, 13);
  assert.equal(verseOfTheDay(d), verseOfTheDay(new Date(2026, 11, 13, 22)));
  for (let i = 0; i < 400; i++) assert.ok(exists(verseOfTheDay(new Date(2026, 0, 1 + i))));
});

test('neighbours walk across chapter boundaries', () => {
  assert.equal(neighbours('1.47').next, '2.1');
  assert.equal(neighbours('2.1').prev, '1.47');
  assert.equal(neighbours('1.1').prev, undefined);
  assert.equal(neighbours('18.78').next, undefined);
});

test('search finds verses by reference, Sanskrit, transliteration, English and topic', () => {
  const idx = new SearchIndex(allVerses());
  assert.equal(idx.search('2.47').hits[0]?.id, '2.47');
  assert.equal(idx.search('2:47').hits[0]?.id, '2.47');
  assert.equal(idx.search('chapter 12').chapter, 12);
  assert.ok(idx.search('कर्मण्येवाधिकारस्ते').hits.some((h) => h.id === '2.47'));
  assert.ok(idx.search('karmanye vadhikaraste').hits.some((h) => h.id === '2.47'));
  assert.ok(idx.search('Kurukshetra').hits.some((h) => h.id === '1.1'));
  const anger = idx.search('anger');
  assert.equal(anger.topic?.key, 'anger');
  assert.ok(anger.hits.length > 0);
  assert.equal(idx.search('   ').hits.length, 0);
  assert.equal(foldLatin('Kṛṣṇa'), 'krsna');
  assert.equal(foldDevanagari('कृष्ण'), foldDevanagari('कृष्ण'));
});

test('getChapter returns editorial and text metadata', () => {
  const ch2 = getChapter(2)!;
  assert.equal(ch2.verseCount, 72);
  assert.ok(ch2.nameSa.length > 0);
  assert.ok(ch2.colophon && ch2.colophon.sa.length > 0);
  assert.ok(ch2.intro.length > 100);
});

test('interface translations use known keys and keep placeholders', () => {
  const keys = Object.keys(en) as (keyof typeof en)[];
  for (const [name, dict] of [
    ['hi', hi],
    ['bn', bn],
  ] as const) {
    for (const [k, value] of Object.entries(dict)) {
      assert.ok(k in en, `${name}: unknown key ${k}`);
      const want = (en[k as keyof typeof en].match(/\{\w+\}/g) ?? []).sort().join();
      const got = ((value as string).match(/\{\w+\}/g) ?? []).sort().join();
      assert.equal(got, want, `${name}: placeholders in ${k}`);
    }
    const coverage = Object.keys(dict).length / keys.length;
    assert.ok(coverage > 0.95, `${name} covers ${(coverage * 100).toFixed(0)}% of strings`);
  }
});
