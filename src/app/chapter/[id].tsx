import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, ChapterArt, EmptyState, Hairline, Icon, IconButton, OrnamentRule, Tap, Txt } from '../../components';
import { getChapter, getVerses, type Verse } from '../../content';
import { LESSONS } from '../../content/lessons';
import { recitationUrl } from '../../content/media';
import { foldDevanagari, foldLatin } from '../../content/search';
import { VerseRow } from '../../features/reading/VerseRow';
import { useT } from '../../i18n';
import { playback } from '../../services/player';
import { useLibrary } from '../../store/library';
import { usePrefs } from '../../store/prefs';
import { fonts, radius, space, useTheme } from '../../theme';

export default function ChapterScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const chapterId = Number(id);
  const chapter = getChapter(chapterId);
  const { c } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const lang = usePrefs((s) => s.uiLanguage);
  const readList = useLibrary((s) => s.read[String(chapterId)]);
  const history = useLibrary((s) => s.history);
  const [query, setQuery] = useState('');
  const verses = useMemo(() => (chapter ? getVerses(chapterId) : []), [chapter, chapterId]);
  const read = useMemo(() => new Set(readList ?? []), [readList]);

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return verses;
    if (/^\d{1,2}$/.test(q)) return verses.filter((v) => String(v.v).startsWith(q));
    const deva = /[ऀ-ॿ]/.test(q);
    const needle = deva ? foldDevanagari(q) : foldLatin(q);
    return verses.filter((v) =>
      deva
        ? foldDevanagari(v.sa.join(' ') + ' ' + (v.t.hi ?? '')).includes(needle)
        : foldLatin(`${v.t.siva} ${v.t.purohit} ${v.tr.join(' ')}`).includes(needle),
    );
  }, [query, verses]);

  const resume = useMemo(() => history.find((h) => h.id.startsWith(`${chapterId}.`)), [history, chapterId]);
  const lesson = LESSONS.find((l) => l.chapter === chapterId);

  const playChapter = useCallback(() => {
    if (!chapter) return;
    void playback.playQueue(
      verses.map((v) => ({ id: `rec-${v.id}`, kind: 'recitation' as const, title: `${chapter.name} · ${v.id}`, subtitle: t('listen.humanVoice'), url: recitationUrl(v.id), verseId: v.id, chapter: chapter.id })),
      0,
      chapter.name,
    );
  }, [chapter, verses, t]);

  const renderItem = useCallback(
    ({ item }: { item: Verse }) => (
      <View style={{ paddingHorizontal: space.lg }}>
        <VerseRow verse={item} read={read.has(item.v)} />
      </View>
    ),
    [read],
  );

  if (!chapter) {
    return (
      <View style={[styles.fill, { backgroundColor: c.bg, paddingTop: insets.top }]}>
        <EmptyState icon="info" title={t('empty.notFound')} action={t('empty.goHome')} onAction={() => router.replace('/')} />
      </View>
    );
  }

  const header = (
    <View>
      <View>
        <ChapterArt chapter={chapter.id} motif={chapter.motif} accent={chapter.accent} height={260 + insets.top} radius={0} animate />
        <View style={[styles.topActions, { top: insets.top + 4 }]}>
          <IconButton name="chevronLeft" label={t('common.back')} onPress={() => router.back()} style={[styles.round, { backgroundColor: c.bg }]} />
          <IconButton name="search" label={t('read.searchChapter')} onPress={() => router.push('/search')} style={[styles.round, { backgroundColor: c.bg }]} />
        </View>
      </View>
      <Animated.View entering={FadeIn.duration(400)} style={[styles.intro, { backgroundColor: c.bg }]}>
        <Txt v="overline" tone="gold" center>
          {t('read.chapterN', { n: chapter.id })}
        </Txt>
        <Txt center style={{ fontFamily: fonts.sanskrit, fontSize: 26, lineHeight: 42, color: c.ink }}>
          {chapter.nameSa}
        </Txt>
        <Txt v="title1" center>
          {chapter.name}
        </Txt>
        <Txt v="body" tone="soft" center>
          {lang === 'hi' ? chapter.meaningHi : chapter.meaning}
        </Txt>
        <View style={styles.cta}>
          <Button
            title={resume ? t('read.resumeChapter', { v: resume.id.split('.')[1] }) : t('read.startChapter')}
            onPress={() => router.push(`/verse/${resume?.id ?? verses[0]?.id ?? `${chapter.id}.1`}`)}
            style={{ flex: 1 }}
          />
          <IconButton name="listen" label={t('listen.playChapter')} onPress={playChapter} style={[styles.ctaIcon, { borderColor: c.lineStrong }]} />
          {lesson ? <IconButton name="experience" label={t('exp.play')} onPress={() => router.push(`/lesson/${lesson.id}`)} style={[styles.ctaIcon, { borderColor: c.lineStrong }]} /> : null}
        </View>

        <OrnamentRule />
        <Txt v="overline" tone="muted">
          {t('read.introduction')} · Gitazen notes
        </Txt>
        <Txt v="reading" reading style={lang === 'hi' ? { fontFamily: fonts.hindi } : undefined}>
          {lang === 'hi' ? chapter.introHi : chapter.intro}
        </Txt>

        <Txt v="overline" tone="muted" style={{ marginTop: space.lg }}>
          {t('read.keyTeachings')}
        </Txt>
        <View style={{ gap: 2 }}>
          {chapter.teachings.map((k) => (
            <Tap key={k.ref} onPress={() => router.push(`/verse/${k.ref}`)} label={k.en} shrink={0.99} style={[styles.teaching, { borderColor: c.line }]}>
              <View style={[styles.refBadge, { backgroundColor: c.goldSoft }]}>
                <Txt v="caption" tone="gold" style={{ fontFamily: fonts.uiBold }}>
                  {k.ref}
                </Txt>
              </View>
              <Txt v="body" style={{ flex: 1 }}>
                {lang === 'hi' ? k.hi : k.en}
              </Txt>
              <Icon name="chevronRight" size={16} color={c.inkMuted} />
            </Tap>
          ))}
        </View>

        <View style={styles.versesHead}>
          <Txt v="title2">{t('read.allVerses')}</Txt>
          <Txt v="caption" tone="muted">
            {`${read.size > 0 ? `${[...read].filter((n) => n > 0).length}/` : ''}${chapter.verseCount}`}
          </Txt>
        </View>
        <View style={[styles.filter, { backgroundColor: c.surface, borderColor: c.line }]}>
          <Icon name="search" size={18} color={c.inkMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('read.searchChapter')}
            placeholderTextColor={c.inkMuted}
            style={[styles.filterInput, { color: c.ink }]}
            accessibilityLabel={t('read.searchChapter')}
            returnKeyType="search"
          />
          {query ? <IconButton name="close" size={18} label={t('common.close')} onPress={() => setQuery('')} /> : null}
        </View>
      </Animated.View>
    </View>
  );

  return (
    <View style={[styles.fill, { backgroundColor: c.bg }]}>
      <FlatList
        data={filtered}
        keyExtractor={(v) => v.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ItemSeparatorComponent={() => <View style={{ paddingLeft: space.lg + 56, paddingRight: space.lg }}><Hairline /></View>}
        contentContainerStyle={{ paddingBottom: insets.bottom + 140 }}
        style={{ flex: 1 }}
        initialNumToRender={10}
        windowSize={9}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<EmptyState icon="search" title={t('search.noResults', { q: query })} body={t('search.noResultsHint')} />}
        ListFooterComponent={
          chapter.colophon && !query ? (
            <View style={styles.colophon}>
              <OrnamentRule />
              <Txt v="overline" tone="muted" center>
                {t('read.colophon')}
              </Txt>
              {chapter.colophon.sa.map((l, i) => (
                <Txt key={i} v="sanskrit" center style={{ fontSize: 17, lineHeight: 30 }}>
                  {l}
                </Txt>
              ))}
            </View>
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  topActions: { position: 'absolute', left: space.sm, right: space.sm, flexDirection: 'row', justifyContent: 'space-between' },
  round: { opacity: 0.92 },
  intro: { marginTop: -28, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: space.lg, paddingTop: space.xl, gap: space.sm },
  cta: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginVertical: space.lg },
  ctaIcon: { borderWidth: 1, width: 52, height: 52, borderRadius: 26 },
  teaching: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  refBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.sm, minWidth: 48, alignItems: 'center' },
  versesHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: space.xl },
  filter: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, paddingLeft: 14, minHeight: 46, marginBottom: space.sm },
  filterInput: { flex: 1, fontFamily: fonts.ui, fontSize: 15, paddingVertical: 8 },
  colophon: { paddingHorizontal: space.lg, paddingTop: space.xl, gap: 6 },
});
