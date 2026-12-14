import Slider from '@react-native-community/slider';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeInLeft, FadeInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  EmptyState,
  Emblem,
  Hairline,
  Icon,
  IconButton,
  ListRow,
  OrnamentRule,
  Segmented,
  Sheet,
  Tap,
  Txt,
  toast,
} from '../../components';
import { bodyLines, getChapter, getVerse, neighbours, type Verse } from '../../content';
import packsJson from '../../content/data/packs.json';
import { recitationUrl } from '../../content/media';
import { STATUS_LABEL, TRANSLATIONS } from '../../content/sources';
import { translationOf, type TranslationKey } from '../../features/reading/useTranslation';
import { useT, type StringKey } from '../../i18n';
import { isPackDownloaded, loadPack, useDownloads, type PackInfo } from '../../services/downloads';
import { playback, usePlayer } from '../../services/player';
import { copyText, shareText, shareViewAsImage, verseText } from '../../services/share';
import { speechLanguage } from '../../services/speech';
import { isBookmarked, liveCollections, useLibrary } from '../../store/library';
import { usePrefs } from '../../store/prefs';
import { fonts, radius, space, useTheme } from '../../theme';

const PACKS = packsJson as PackInfo[];

function Collapsible({ title, badge, children, initiallyOpen }: { title: string; badge?: string; children: React.ReactNode; initiallyOpen?: boolean }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(!!initiallyOpen);
  return (
    <View style={[styles.section, { borderColor: c.line }]}>
      <Tap onPress={() => setOpen((o) => !o)} label={title} accessibilityState={{ expanded: open }} shrink={0.99} style={styles.sectionHead}>
        <Txt v="overline" tone="gold" style={{ flex: 1 }}>
          {title}
        </Txt>
        {badge ? (
          <Txt v="caption" tone="muted">
            {badge}
          </Txt>
        ) : null}
        <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
          <Icon name="chevronDown" size={18} color={c.inkMuted} />
        </View>
      </Tap>
      {open ? <Animated.View entering={FadeIn.duration(220)}>{children}</Animated.View> : null}
    </View>
  );
}

function ClassicalCommentaries({ verse }: { verse: Verse }) {
  const { c } = useTheme();
  const t = useT();
  useDownloads((s) => s.version);
  const downloaded = PACKS.filter((p) => isPackDownloaded(p));
  const [texts, setTexts] = useState<Record<string, string | null>>({});
  useEffect(() => {
    let alive = true;
    (async () => {
      const out: Record<string, string | null> = {};
      for (const p of downloaded) {
        const data = await loadPack(p).catch(() => null);
        out[p.id] = data?.verses[verse.id] ?? null;
      }
      if (alive) setTexts(out);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verse.id, downloaded.length]);

  if (downloaded.length === 0) {
    return (
      <Tap onPress={() => router.push('/settings/downloads')} label={t('verse.classicalCommentaries')} style={[styles.packHint, { borderColor: c.line }]}>
        <Icon name="download" size={18} color={c.goldText} />
        <Txt v="caption" tone="soft" style={{ flex: 1 }}>
          {t('verse.packNeeded')}
        </Txt>
      </Tap>
    );
  }
  return (
    <View style={{ gap: space.sm }}>
      {downloaded.map((p) => (
        <Collapsible key={p.id} title={p.author} badge={p.era}>
          <Txt style={{ fontFamily: fonts.sanskrit, fontSize: 17, lineHeight: 30, color: c.ink }} selectable>
            {texts[p.id] ?? '—'}
          </Txt>
        </Collapsible>
      ))}
    </View>
  );
}

function ShareCard({ verse, translation, translator }: { verse: Verse; translation: string; translator: string }) {
  return (
    <View style={styles.shareCard}>
      <Emblem size={54} />
      <View style={{ gap: 2, marginTop: 18 }}>
        {bodyLines(verse, 'sa').map((l, i) => (
          <Txt key={i} center style={{ fontFamily: fonts.sanskrit, fontSize: 21, lineHeight: 36, color: '#F2EADB' }}>
            {l}
          </Txt>
        ))}
      </View>
      <View style={{ height: 1, width: 80, backgroundColor: '#C9A45C', marginVertical: 18 }} />
      <Txt center style={{ fontFamily: fonts.serif, fontSize: 17, lineHeight: 27, color: '#F2EADB' }}>
        {`“${translation}”`}
      </Txt>
      <Txt center style={{ fontFamily: fonts.uiMedium, fontSize: 12, letterSpacing: 1.4, color: '#C9A45C', marginTop: 18 }}>
        {`BHAGAVAD GITA ${verse.id}  ·  ${translator.toUpperCase()}`}
      </Txt>
      <Txt center style={{ fontFamily: fonts.display, fontSize: 18, color: '#C9A45C', marginTop: 14 }}>
        Gitazen
      </Txt>
    </View>
  );
}

export default function VerseScreen() {
  const params = useLocalSearchParams<{ id: string; share?: string }>();
  const id = params.id;
  const verse = getVerse(id);
  const chapter = verse ? getChapter(verse.c) : undefined;
  const { c } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const prefs = usePrefs();
  const markRead = useLibrary((s) => s.markRead);
  const saved = useLibrary((s) => isBookmarked(s.bookmarks, id));
  const toggleBookmark = useLibrary((s) => s.toggleBookmark);
  const note = useLibrary((s) => s.notes[id]);
  const setNote = useLibrary((s) => s.setNote);
  const collectionMap = useLibrary((s) => s.collections);
  // Derive the list outside the selector: a selector that builds a new array on every
  // call makes zustand re-render forever ("Maximum update depth exceeded").
  const collections = useMemo(() => liveCollections(collectionMap), [collectionMap]);
  const toggleInCollection = useLibrary((s) => s.toggleInCollection);
  const createCollection = useLibrary((s) => s.createCollection);
  const [sheet, setSheet] = useState<null | 'menu' | 'note' | 'collections' | 'text'>(null);
  const [draft, setDraft] = useState('');
  const [newName, setNewName] = useState('');
  const [direction, setDirection] = useState<'next' | 'prev' | null>(null);
  const [chrome, setChrome] = useState(true);
  const scroll = useRef<ScrollView>(null);
  const shareRef = useRef<View>(null);
  const { prev, next } = useMemo(() => neighbours(id), [id]);

  const defaultKey: TranslationKey = prefs.contentLanguage === 'hi' && verse?.t.hi ? 'hi' : prefs.translator;
  const [trKey, setTrKey] = useState<TranslationKey>(defaultKey);
  useEffect(() => setTrKey(defaultKey), [defaultKey]);

  useEffect(() => {
    if (verse) markRead(verse.c, verse.v);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [id, verse, markRead]);

  const sharedOnce = useRef(false);
  useEffect(() => {
    if (params.share === '1' && verse && !sharedOnce.current) {
      sharedOnce.current = true;
      const timer = setTimeout(() => setSheet('menu'), 400);
      return () => clearTimeout(timer);
    }
  }, [params.share, verse]);

  // The recitation button doubles as pause while this verse is playing.
  const reciting = usePlayer((s) => s.queue[s.index]?.id === `rec-${verse?.id}` && (s.status === 'playing' || s.status === 'loading'));

  const go = (target?: string, dir?: 'next' | 'prev') => {
    if (!target) return;
    setDirection(dir ?? null);
    router.setParams({ id: target, share: '' });
  };

  const swipe = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-28, 28])
    .failOffsetY([-18, 18])
    .onEnd((e) => {
      if (e.translationX < -80) go(next, 'next');
      else if (e.translationX > 80) go(prev, 'prev');
    });

  if (!verse || !chapter) {
    return (
      <View style={[styles.fill, { backgroundColor: c.bg, paddingTop: insets.top }]}>
        <EmptyState icon="info" title={t('empty.notFound')} action={t('empty.goHome')} onAction={() => router.replace('/')} />
      </View>
    );
  }

  const translation = translationOf(verse, trKey);
  const translator = TRANSLATIONS[trKey];
  const spkSet = new Set(verse.spk ?? []);
  const speakerKey = verse.sp ? (`verse.speaker.${verse.sp}` as StringKey) : null;
  const focus = prefs.focusMode;
  const isHindi = trKey === 'hi';
  const statusLabel = translator.status === 'verified' ? t('verse.status.verified') : translator.status === 'machine_translated' ? t('verse.status.machine') : t('verse.status.review');

  const listen = () =>
    void playback.playQueue(
      [{ id: `rec-${verse.id}`, kind: 'recitation', title: `${chapter.name} · ${verse.id}`, subtitle: t('listen.humanVoice'), url: recitationUrl(verse.id), verseId: verse.id, chapter: chapter.id }],
      0,
      chapter.name,
    );
  const readAloud = () =>
    void playback.playQueue(
      [{ id: `tts-${verse.id}-${trKey}`, kind: 'speech', title: `${verse.id} · ${translator.name}`, subtitle: t('listen.deviceVoice'), speech: { text: translation, language: speechLanguage(isHindi ? 'hi' : 'en') }, verseId: verse.id, chapter: chapter.id }],
      0,
      chapter.name,
    );

  const entering = direction === 'next' ? FadeInRight.duration(260) : direction === 'prev' ? FadeInLeft.duration(260) : FadeIn.duration(220);

  return (
    <View style={[styles.fill, { backgroundColor: focus ? c.bgElevated : c.bg }]}>
      {chrome ? (
        <View style={[styles.header, { paddingTop: insets.top + 2, borderBottomColor: c.line, backgroundColor: focus ? c.bgElevated : c.bg }]}>
          <IconButton name="chevronLeft" label={t('common.back')} onPress={() => router.back()} />
          <Tap onPress={() => router.push(`/chapter/${chapter.id}`)} label={chapter.name} style={{ flex: 1 }} shrink={0.99}>
            <Txt v="overline" tone="gold" numberOfLines={1}>
              {`${t('read.chapterN', { n: chapter.id })} · ${t('common.verse')} ${verse.v}`}
            </Txt>
            <Txt v="heading" numberOfLines={1} style={{ fontFamily: fonts.display, fontSize: 19 }}>
              {chapter.name}
            </Txt>
          </Tap>
          <IconButton name="focus" label={t('verse.focus')} active={focus} onPress={() => prefs.set({ focusMode: !focus })} />
          <IconButton
            name={saved ? 'bookmarkFill' : 'bookmark'}
            label={saved ? t('common.saved') : t('common.bookmark')}
            color={saved ? c.goldText : undefined}
            onPress={() => {
              const nowSaved = toggleBookmark(verse.id);
              toast(nowSaved ? t('common.saved') : t('common.remove'), nowSaved ? 'bookmarkFill' : 'bookmark');
            }}
          />
          <IconButton name="settings" label={t('verse.textSize')} onPress={() => setSheet('menu')} />
        </View>
      ) : null}

      <GestureDetector gesture={swipe}>
        <ScrollView ref={scroll} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 120 }]} showsVerticalScrollIndicator={false}>
          <Animated.View key={id} entering={entering}>
            <Tap onPress={() => focus && setChrome((v) => !v)} shrink={1} label={`Verse ${verse.id}`} accessibilityRole="text">
              {verse.extra ? (
                <View style={[styles.extra, { backgroundColor: c.saffronSoft }]}>
                  <Icon name="info" size={16} color={c.saffron} />
                  <Txt v="caption" tone="saffron" style={{ flex: 1 }}>
                    {t('read.extraVerse')}
                  </Txt>
                </View>
              ) : null}
              {speakerKey && !spkSet.has(0) ? (
                <Txt v="overline" tone="muted" center style={{ marginBottom: space.sm }}>
                  {t(speakerKey)}
                </Txt>
              ) : null}
              <View style={styles.sanskrit}>
                {verse.sa.map((line, i) =>
                  spkSet.has(i) ? (
                    <Txt key={i} center style={{ fontFamily: fonts.sanskrit, fontSize: 16 * prefs.fontScale, lineHeight: 30 * prefs.fontScale, color: c.goldText }}>
                      {line}
                    </Txt>
                  ) : (
                    <Txt key={i} v="sanskrit" reading center selectable>
                      {line}
                    </Txt>
                  ),
                )}
                <Txt v="caption" tone="gold" center style={{ marginTop: 6, fontFamily: fonts.display, fontSize: 16 }}>
                  {`॥ ${verse.c}.${verse.v} ॥`}
                </Txt>
              </View>
              {prefs.showTransliteration ? (
                <View style={styles.translit}>
                  {verse.tr.map((line, i) => (
                    <Txt key={i} v="translit" reading tone={spkSet.has(i) ? 'gold' : 'soft'} center selectable>
                      {line}
                    </Txt>
                  ))}
                </View>
              ) : null}
            </Tap>

            <OrnamentRule />

            <View style={styles.block}>
              <Segmented<TranslationKey>
                value={trKey}
                onChange={(k) => {
                  setTrKey(k);
                  if (k === 'hi') prefs.set({ contentLanguage: 'hi' });
                  else prefs.set({ contentLanguage: 'en', translator: k });
                }}
                options={[
                  { value: 'siva', label: 'Sivananda' },
                  { value: 'purohit', label: 'Purohit' },
                  ...(verse.t.hi ? [{ value: 'hi' as const, label: 'हिन्दी' }] : []),
                ]}
              />
              <Txt v="reading" reading selectable style={[styles.translation, isHindi && { fontFamily: fonts.hindi }]}>
                {translation}
              </Txt>
              <View style={styles.attribution}>
                <Txt v="caption" tone="muted" style={{ flex: 1 }}>
                  {trKey === 'hi' ? t('verse.hindiCredit') : t('verse.translationBy', { name: translator.name })}
                </Txt>
                <View style={[styles.status, { borderColor: translator.status === 'verified' ? c.gold : c.saffron }]}>
                  <Txt v="caption" tone={translator.status === 'verified' ? 'gold' : 'saffron'} style={{ fontSize: 11 }}>
                    {statusLabel}
                  </Txt>
                </View>
              </View>
            </View>

            {!focus && prefs.showWordMeanings && verse.wm.length > 0 ? (
              <Collapsible title={t('verse.wordMeanings')} badge="Swami Sivananda" initiallyOpen>
                <View style={styles.words}>
                  {verse.wm.map(([sa, en], i) => (
                    <View key={i} style={[styles.word, { backgroundColor: c.surface, borderColor: c.line }]}>
                      <Txt style={{ fontFamily: fonts.sanskrit, fontSize: 16 * prefs.fontScale, lineHeight: 26 * prefs.fontScale, color: c.goldText }}>{sa}</Txt>
                      <Txt v="caption" tone="soft" style={{ fontSize: 13 * prefs.fontScale, lineHeight: 18 * prefs.fontScale }}>
                        {en}
                      </Txt>
                    </View>
                  ))}
                </View>
              </Collapsible>
            ) : null}

            {!focus && prefs.showCommentary && verse.cm?.siva ? (
              <Collapsible title={t('verse.commentary')} badge="Swami Sivananda">
                <Txt v="reading" reading selectable style={{ fontSize: 16 * prefs.fontScale }}>
                  {verse.cm.siva}
                </Txt>
              </Collapsible>
            ) : null}

            {!focus ? (
              <Collapsible title={t('verse.classicalCommentaries')} badge="Sanskrit">
                <ClassicalCommentaries verse={verse} />
              </Collapsible>
            ) : null}

            {!focus ? (
              <Tap
                onPress={() => {
                  setDraft(note && !note.deleted ? note.body : '');
                  setSheet('note');
                }}
                label={note && !note.deleted ? t('verse.editNote') : t('verse.addNote')}
                style={[styles.noteBox, { borderColor: c.lineStrong, backgroundColor: note && !note.deleted ? c.goldSoft : 'transparent' }]}
              >
                <Icon name="note" size={18} color={c.goldText} />
                <View style={{ flex: 1 }}>
                  <Txt v="bodyStrong">{note && !note.deleted ? t('verse.note') : t('verse.addNote')}</Txt>
                  {note && !note.deleted ? (
                    <Txt v="body" tone="soft" numberOfLines={4}>
                      {note.body}
                    </Txt>
                  ) : null}
                </View>
              </Tap>
            ) : null}
          </Animated.View>
        </ScrollView>
      </GestureDetector>

      {chrome ? (
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 8, backgroundColor: focus ? c.bgElevated : c.bg, borderTopColor: c.line }]}>
          <IconButton name="chevronLeft" label={t('common.previous')} onPress={() => go(prev, 'prev')} color={prev ? c.ink : c.line} />
          <Tap onPress={reciting ? () => playback.pause() : listen} label={reciting ? t('common.pause') : t('verse.recitation')} style={[styles.listenBtn, { backgroundColor: c.primary }]}>
            <Icon name={reciting ? 'pause' : 'play'} size={16} color={c.onPrimary} />
            <Txt v="button" color={c.onPrimary}>
              {reciting ? t('common.pause') : t('verse.recitation')}
            </Txt>
          </Tap>
          <IconButton name="volume" label={t('verse.readAloud')} onPress={readAloud} />
          <IconButton name="chevronRight" label={t('common.next')} onPress={() => go(next, 'next')} color={next ? c.ink : c.line} />
        </View>
      ) : null}

      {/* Off-screen card used for "Share as image". */}
      <View style={styles.offscreen} pointerEvents="none">
        <View ref={shareRef} collapsable={false}>
          <ShareCard verse={verse} translation={translation} translator={translator.name} />
        </View>
      </View>

      <Sheet visible={sheet === 'menu'} onClose={() => setSheet(null)} title={`${t('common.verse')} ${verse.id}`}>
        <ListRow icon="layers" title={t('verse.addToCollection')} onPress={() => setSheet('collections')} />
        <ListRow icon="note" title={note && !note.deleted ? t('verse.editNote') : t('verse.addNote')} onPress={() => { setDraft(note && !note.deleted ? note.body : ''); setSheet('note'); }} />
        <ListRow icon="image" title={t('verse.shareImage')} onPress={async () => { setSheet(null); const ok = await shareViewAsImage(shareRef, `Bhagavad Gita ${verse.id}`).catch(() => false); if (!ok) toast(t('common.error'), 'alert'); }} />
        <ListRow icon="share" title={t('verse.shareText')} onPress={() => { setSheet(null); void shareText(verseText(verse, translation, translator.name)); }} />
        <ListRow icon="copy" title={t('common.copy')} onPress={async () => { await copyText(verseText(verse, translation, translator.name)); setSheet(null); toast(t('common.copied'), 'copy'); }} />
        <ListRow icon="textSize" title={t('verse.textSize')} onPress={() => setSheet('text')} />
      </Sheet>

      <Sheet visible={sheet === 'text'} onClose={() => setSheet(null)} title={t('verse.textSize')}>
        <Txt v="caption" tone="muted">{`${Math.round(prefs.fontScale * 100)}%`}</Txt>
        <Slider minimumValue={0.85} maximumValue={1.5} step={0.05} value={prefs.fontScale} onValueChange={(v) => prefs.set({ fontScale: v })} minimumTrackTintColor={c.gold} maximumTrackTintColor={c.line} thumbTintColor={c.gold} accessibilityLabel={t('verse.textSize')} />
        <Txt v="caption" tone="muted" style={{ marginTop: space.md }}>{t('verse.lineSpacing')}</Txt>
        <Slider minimumValue={0.9} maximumValue={1.4} step={0.05} value={prefs.lineSpacing} onValueChange={(v) => prefs.set({ lineSpacing: v })} minimumTrackTintColor={c.gold} maximumTrackTintColor={c.line} thumbTintColor={c.gold} accessibilityLabel={t('verse.lineSpacing')} />
        <Button title={t('common.done')} onPress={() => setSheet(null)} style={{ marginTop: space.lg }} />
      </Sheet>

      <Sheet visible={sheet === 'note'} onClose={() => setSheet(null)} title={t('verse.note')}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={t('verse.notePlaceholder')}
          placeholderTextColor={c.inkMuted}
          multiline
          maxLength={5000}
          autoFocus
          style={[styles.noteInput, { color: c.ink, borderColor: c.line, backgroundColor: c.surface }]}
          accessibilityLabel={t('verse.note')}
        />
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
          {note && !note.deleted ? <Button title={t('common.delete')} kind="secondary" onPress={() => { setNote(verse.id, ''); setSheet(null); }} style={{ flex: 1 }} /> : null}
          <Button title={t('common.save')} onPress={() => { setNote(verse.id, draft); setSheet(null); toast(t('common.saved'), 'note'); }} style={{ flex: 1 }} />
        </View>
      </Sheet>

      <Sheet visible={sheet === 'collections'} onClose={() => setSheet(null)} title={t('verse.addToCollection')}>
        <ScrollView style={{ maxHeight: 300 }}>
          {collections.map((col) => {
            const has = col.verseIds.includes(verse.id);
            return (
              <View key={col.id}>
                <ListRow icon="layers" title={col.name} subtitle={`${col.verseIds.length} ${t('common.verses')}`} onPress={() => toggleInCollection(col.id, verse.id)} right={has ? <Icon name="check" size={20} color={c.goldText} /> : undefined} chevron={false} />
                <Hairline />
              </View>
            );
          })}
        </ScrollView>
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md, alignItems: 'center' }}>
          <TextInput
            value={newName}
            onChangeText={setNewName}
            placeholder={t('verse.collectionName')}
            placeholderTextColor={c.inkMuted}
            maxLength={60}
            style={[styles.newCol, { color: c.ink, borderColor: c.line, backgroundColor: c.surface }]}
            accessibilityLabel={t('verse.collectionName')}
          />
          <Button
            title={t('verse.newCollection')}
            compact
            disabled={!newName.trim()}
            onPress={() => {
              createCollection(newName, verse.id);
              setNewName('');
              toast(t('common.saved'), 'layers');
            }}
          />
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth, gap: 2 },
  content: { paddingHorizontal: space.lg, paddingTop: space.xl },
  extra: { flexDirection: 'row', gap: 8, alignItems: 'center', padding: 12, borderRadius: radius.md, marginBottom: space.lg },
  sanskrit: { gap: 2, marginBottom: space.lg },
  translit: { gap: 2, marginBottom: space.lg },
  block: { gap: space.md, marginTop: space.lg },
  translation: { marginTop: space.xs },
  attribution: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  status: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  section: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: space.md, marginTop: space.lg, gap: space.md },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 36 },
  words: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  word: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 10, paddingVertical: 6, maxWidth: '100%' },
  packHint: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: space.md, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
  noteBox: { flexDirection: 'row', gap: space.md, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', marginTop: space.xl },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.md, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  listenBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 46, paddingHorizontal: 18, borderRadius: radius.pill },
  offscreen: { position: 'absolute', left: -2000, top: 0, width: 1080 / 2.5 },
  shareCard: { width: 1080 / 2.5, padding: 32, alignItems: 'center', backgroundColor: '#0B1424' },
  noteInput: { minHeight: 160, borderWidth: 1, borderRadius: radius.md, padding: space.md, fontFamily: fonts.serif, fontSize: 16, lineHeight: 24, textAlignVertical: 'top' },
  newCol: { flex: 1, minHeight: 44, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 14, fontFamily: fonts.ui, fontSize: 15 },
});
