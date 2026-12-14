import { router, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions, type TextStyle } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  FadeOut,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, ChapterArt, EmptyState, Icon, Motif, Tap, Txt } from '../../components';
import { bodyLines, getChapter, getVerse } from '../../content';
import type { Lesson, Scene } from '../../content/lessons';
import { findLesson, useLessons } from '../../features/lessons/useLessons';
import { useT } from '../../i18n';
import { playback } from '../../services/player';
import { speechLanguage } from '../../services/speech';
import { useListening } from '../../store/listening';
import { usePrefs, type ContentLanguage } from '../../store/prefs';
import { fonts, radius, space, useTheme } from '../../theme';

// Lessons always play on the night palette, like a small theatre.
const INK = '#F2EADB';
const SOFT = '#CBC2B1';
const GOLD = '#D4AE63';
const BG = '#0B1424';

function narrationFor(scene: Scene, lang: ContentLanguage, lesson: Lesson): string {
  const ch = getChapter(lesson.chapter);
  switch (scene.kind) {
    case 'title':
      return lang === 'hi' ? `अध्याय ${scene.chapter}। ${ch?.name ?? ''}। ${ch?.meaningHi ?? ''}।` : `Chapter ${scene.chapter}. ${ch?.name ?? ''}. ${ch?.meaning ?? ''}.`;
    case 'context':
    case 'practice': {
      const text = lang === 'hi' ? scene.text.hi : scene.text.en;
      return scene.kind === 'practice' ? (lang === 'hi' ? `आज का अभ्यास। ${text}` : `Today's practice. ${text}`) : text;
    }
    case 'teaching':
      return lang === 'hi' ? scene.text.hi : scene.text.en;
    case 'verse': {
      const v = getVerse(scene.ref);
      if (!v) return '';
      return lang === 'hi' && v.t.hi ? v.t.hi : v.t.siva;
    }
    case 'recap':
      return (lang === 'hi' ? 'याद रखें। ' : 'To remember. ') + scene.points.map((p) => (lang === 'hi' ? p.hi : p.en)).join(' ');
    default:
      return '';
  }
}

function estimateMs(text: string, rate: number): number {
  const words = text.split(/\s+/).length;
  return Math.max(5200, (words / 2.5) * 1000 + 1600) / rate;
}

function KenBurns({ lesson, duration, playing, height }: { lesson: Lesson; duration: number; playing: boolean; height: number }) {
  const { reduceMotion } = useTheme();
  const v = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    if (playing) v.value = withTiming(1, { duration, easing: Easing.inOut(Easing.quad) });
    else cancelAnimation(v);
  }, [playing, duration, reduceMotion, v]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: 1.02 + 0.1 * v.value }, { translateX: -12 * v.value }] }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <ChapterArt chapter={lesson.chapter} motif={lesson.motif} accent={lesson.accent} height={height} radius={0} artKey={`lesson${String(lesson.chapter).padStart(2, '0')}`} />
    </Animated.View>
  );
}

/** Centres a scene and lets it scroll when the text is longer than the screen. */
function Fit({ children, align = 'center' }: { children: React.ReactNode; align?: 'center' | 'stretch' }) {
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={[styles.fit, align === 'stretch' && { alignItems: 'stretch' }]}
      showsVerticalScrollIndicator={false}
      bounces={false}
    >
      {children}
    </ScrollView>
  );
}

/** Illustration on top, narration below; long narration scrolls instead of running under the controls. */
function ContextScene({
  lesson,
  narration,
  captions,
  duration,
  playing,
  textStyle,
  maxCaption,
}: {
  lesson: Lesson;
  narration: string;
  captions: boolean;
  duration: number;
  playing: boolean;
  textStyle?: TextStyle;
  maxCaption: number;
}) {
  const [artH, setArtH] = useState(0);
  return (
    <View style={{ flex: 1, overflow: 'hidden' }}>
      <View style={{ flex: 1, minHeight: 120, overflow: 'hidden' }} onLayout={(e) => setArtH(Math.round(e.nativeEvent.layout.height))}>
        {artH > 0 ? <KenBurns lesson={lesson} duration={duration} playing={playing} height={artH} /> : null}
        <View style={styles.fadeBottom} />
      </View>
      {captions ? (
        <Animated.View entering={FadeInDown.delay(300).duration(600)} style={[styles.caption, { maxHeight: maxCaption }]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: space.sm }}>
            <Txt v="reading" color={INK} style={[{ fontSize: 19, lineHeight: 31 }, textStyle]}>
              {narration}
            </Txt>
          </ScrollView>
        </Animated.View>
      ) : null}
    </View>
  );
}

function SceneView({ scene, lesson, lang, captions, duration, playing }: { scene: Scene; lesson: Lesson; lang: ContentLanguage; captions: boolean; duration: number; playing: boolean }) {
  const t = useT();
  const { height } = useWindowDimensions();
  const ch = getChapter(lesson.chapter);
  const narration = narrationFor(scene, lang, lesson);
  const textStyle = lang === 'hi' ? { fontFamily: fonts.hindi } : undefined;

  if (scene.kind === 'title') {
    return (
      <View style={styles.center}>
        <Animated.View entering={FadeIn.duration(900)} style={{ width: '100%', height: height * 0.32 }}>
          <Motif motif={lesson.motif} accent={lesson.accent} animate />
        </Animated.View>
        <Animated.View entering={FadeInUp.delay(400).duration(700)} style={{ alignItems: 'center', gap: 6 }}>
          <Txt v="overline" color={GOLD}>
            {t('read.chapterN', { n: lesson.chapter })}
          </Txt>
          <Txt center style={{ fontFamily: fonts.sanskrit, fontSize: 30, lineHeight: 48, color: INK }}>
            {ch?.nameSa}
          </Txt>
          <Txt v="title1" center color={INK}>
            {lesson.title}
          </Txt>
          <Txt v="body" center color={SOFT} style={textStyle}>
            {lang === 'hi' ? ch?.meaningHi : lesson.subtitle}
          </Txt>
        </Animated.View>
      </View>
    );
  }

  if (scene.kind === 'context') {
    return <ContextScene lesson={lesson} narration={narration} captions={captions} duration={duration} playing={playing} textStyle={textStyle} maxCaption={height * 0.42} />;
  }

  if (scene.kind === 'verse') {
    const v = getVerse(scene.ref);
    if (!v) return null;
    return (
      <Fit>
        <Txt v="overline" color={GOLD}>
          {`${t('exp.verse')} · ${v.id}`}
        </Txt>
        <View style={{ gap: 2, marginTop: space.lg }}>
          {bodyLines(v, 'sa').map((l, i) => (
            <Animated.View key={i} entering={FadeInDown.delay(300 + i * 700).duration(700)}>
              <Txt center style={{ fontFamily: fonts.sanskrit, fontSize: 24, lineHeight: 42, color: INK }}>
                {l}
              </Txt>
            </Animated.View>
          ))}
        </View>
        <Animated.View entering={FadeIn.delay(300 + bodyLines(v, 'sa').length * 700).duration(800)} style={{ marginTop: space.md }}>
          {bodyLines(v, 'tr').map((l, i) => (
            <Txt key={i} v="translit" center color={SOFT}>
              {l}
            </Txt>
          ))}
        </Animated.View>
        {captions ? (
          <Animated.View entering={FadeInUp.delay(1600).duration(700)} style={{ marginTop: space.xl }}>
            <Txt v="reading" center color={INK} style={textStyle}>
              {narration}
            </Txt>
          </Animated.View>
        ) : null}
      </Fit>
    );
  }

  if (scene.kind === 'teaching') {
    return (
      <Fit>
        <Txt v="overline" color={GOLD}>
          {t('exp.teaching')}
        </Txt>
        <Animated.View entering={FadeIn.duration(800)} style={{ width: '100%', height: height * 0.3, marginVertical: space.lg }}>
          <Motif motif={scene.motif} accent={lesson.accent} animate />
        </Animated.View>
        {captions ? (
          <Animated.View entering={FadeInUp.delay(500).duration(700)}>
            <Txt center style={[{ fontFamily: fonts.display, fontSize: 28, lineHeight: 36, color: INK }, lang === 'hi' && { fontFamily: fonts.hindi, fontSize: 24, lineHeight: 40 }]}>
              {`“${narration}”`}
            </Txt>
          </Animated.View>
        ) : null}
        <Txt v="caption" color={GOLD} style={{ marginTop: space.md }}>
          {`Bhagavad Gita ${scene.ref}`}
        </Txt>
      </Fit>
    );
  }

  if (scene.kind === 'practice') {
    return (
      <Fit>
        <Animated.View entering={FadeIn.duration(800)} style={{ width: '70%', height: height * 0.22 }}>
          <Motif motif="lamp" accent={lesson.accent} animate />
        </Animated.View>
        <Txt v="overline" color={GOLD} style={{ marginTop: space.lg }}>
          {lang === 'hi' ? 'आज का अभ्यास' : "Today's practice"}
        </Txt>
        {captions ? (
          <Animated.View entering={FadeInUp.delay(400).duration(700)}>
            <Txt v="title2" center color={INK} style={[{ marginTop: space.md }, lang === 'hi' && { fontFamily: fonts.hindi, fontSize: 21, lineHeight: 36 }]}>
              {lang === 'hi' ? scene.text.hi : scene.text.en}
            </Txt>
          </Animated.View>
        ) : null}
      </Fit>
    );
  }

  if (scene.kind === 'recap') {
    return (
      <Fit align="stretch">
        <Txt v="overline" color={GOLD} center>
          {t('exp.recap')}
        </Txt>
        <View style={{ gap: space.md, marginTop: space.lg }}>
          {scene.points.map((p, i) => (
            <Animated.View key={p.ref} entering={FadeInDown.delay(300 + i * 600).duration(600)} style={styles.recapRow}>
              <View style={styles.recapRef}>
                <Txt v="caption" color={BG} style={{ fontFamily: fonts.uiBold }}>
                  {p.ref}
                </Txt>
              </View>
              <Txt v="body" color={INK} style={[{ flex: 1, fontSize: 16, lineHeight: 24 }, lang === 'hi' && { fontFamily: fonts.ui }]}>
                {lang === 'hi' ? p.hi : p.en}
              </Txt>
            </Animated.View>
          ))}
        </View>
      </Fit>
    );
  }
  return null;
}

function Segment({ state, duration, playing }: { state: 'done' | 'current' | 'todo'; duration: number; playing: boolean }) {
  const v = useSharedValue(state === 'done' ? 1 : 0);
  useEffect(() => {
    if (state === 'done') v.value = 1;
    else if (state === 'todo') v.value = 0;
    else if (playing) v.value = withTiming(1, { duration: duration * (1 - v.value), easing: Easing.linear });
    else cancelAnimation(v);
  }, [state, duration, playing, v]);
  const style = useAnimatedStyle(() => ({ width: `${v.value * 100}%` }));
  return (
    <View style={styles.segTrack}>
      <Animated.View style={[styles.segFill, style]} />
    </View>
  );
}

export default function LessonPlayer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lessons = useLessons();
  const lesson = findLesson(lessons, id);
  const t = useT();
  const insets = useSafeAreaInsets();
  const prefs = usePrefs();
  const saved = useListening((s) => (lesson ? s.lessons[lesson.id] : undefined));
  const saveLesson = useListening((s) => s.saveLesson);
  const [index, setIndex] = useState(() => (saved && !saved.done ? saved.scene : 0));
  const [playing, setPlaying] = useState(true);
  const [ended, setEnded] = useState(false);
  const [rate, setRate] = useState(1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const token = useRef(0);
  const lang = prefs.lessonLanguage;
  const captions = prefs.lessonSubtitles;

  const scene = lesson?.scenes[index];
  const narration = useMemo(() => (scene && lesson ? narrationFor(scene, lang, lesson) : ''), [scene, lang, lesson]);
  const duration = useMemo(() => estimateMs(narration, rate), [narration, rate]);

  const clear = () => {
    token.current += 1;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    void Speech.stop();
  };

  const advance = useCallback(() => {
    if (!lesson) return;
    if (index < lesson.scenes.length - 1) setIndex((i) => i + 1);
    else {
      setEnded(true);
      setPlaying(false);
      saveLesson(lesson.id, lesson.scenes.length - 1, true);
    }
  }, [index, lesson, saveLesson]);

  // Play the current scene: narrate it, then move on.
  useEffect(() => {
    if (!lesson || !scene) return;
    saveLesson(lesson.id, index, false);
    clear();
    if (!playing || ended) return;
    const my = token.current;
    let spoke = false;
    const fallback = setTimeout(() => {
      if (my === token.current && !spoke) advance();
    }, duration + 1200);
    timer.current = fallback;
    Speech.speak(narration, {
      language: speechLanguage(lang),
      rate: rate * 0.95,
      onStart: () => {
        spoke = true;
      },
      onDone: () => {
        if (my !== token.current) return;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => my === token.current && advance(), 900);
      },
      onError: () => undefined,
    });
    return clear;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, playing, ended, lang, rate, lesson?.id]);

  useEffect(() => {
    void playback.pause();
    return () => clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!lesson || !scene) {
    return (
      <View style={{ flex: 1, backgroundColor: BG, paddingTop: insets.top }}>
        <EmptyState icon="info" title={t('empty.notFound')} action={t('empty.goHome')} onAction={() => router.replace('/')} />
      </View>
    );
  }

  const nextLesson = lessons[lessons.findIndex((l) => l.id === lesson.id) + 1];
  const prevLesson = lessons[lessons.findIndex((l) => l.id === lesson.id) - 1];

  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      <StatusBar style="light" />
      <View style={[styles.top, { paddingTop: insets.top + 6 }]}>
        <View style={styles.segments}>
          {lesson.scenes.map((_, i) => (
            <Segment key={`${i}-${index}-${playing}`} state={i < index ? 'done' : i === index && !ended ? 'current' : ended ? 'done' : 'todo'} duration={duration} playing={playing && i === index} />
          ))}
        </View>
        <View style={styles.topRow}>
          <Tap onPress={() => router.back()} label={t('common.close')} style={styles.ctrl}>
            <Icon name="close" size={22} color={INK} />
          </Tap>
          <View style={{ flex: 1 }}>
            <Txt v="overline" color={GOLD} numberOfLines={1}>
              {t('exp.lesson', { n: lesson.number })}
            </Txt>
            <Txt v="bodyStrong" color={INK} numberOfLines={1}>
              {lesson.title}
            </Txt>
          </View>
          <Tap onPress={() => prefs.set({ lessonLanguage: lang === 'hi' ? 'en' : 'hi' })} label={t('exp.language')} style={[styles.chip, { borderColor: GOLD }]}>
            <Txt v="caption" color={GOLD} style={{ fontFamily: fonts.uiBold }}>
              {lang === 'hi' ? 'हिन्दी' : 'EN'}
            </Txt>
          </Tap>
          <Tap onPress={() => prefs.set({ lessonSubtitles: !captions })} label={t('exp.subtitles')} accessibilityState={{ checked: captions }} style={styles.ctrl}>
            <Icon name="subtitles" size={22} color={captions ? GOLD : SOFT} />
          </Tap>
        </View>
      </View>

      <Animated.View key={`${index}-${lang}-${ended}`} entering={FadeIn.duration(500)} exiting={FadeOut.duration(250)} style={{ flex: 1, overflow: 'hidden' }}>
        {ended ? (
          <View style={styles.center}>
            <Txt v="overline" color={GOLD}>
              {t('read.completed')}
            </Txt>
            <Txt v="title1" center color={INK} style={{ marginTop: space.sm }}>
              {lesson.title}
            </Txt>
            <View style={{ gap: space.md, marginTop: space.xl, alignSelf: 'stretch' }}>
              {nextLesson ? <Button title={t('exp.nextLesson')} onPress={() => router.replace(`/lesson/${nextLesson.id}`)} /> : null}
              <Button
                title={t('exp.replay')}
                kind="secondary"
                onPress={() => {
                  setEnded(false);
                  setIndex(0);
                  setPlaying(true);
                }}
              />
              <Button title={t('read.startChapter')} kind="quiet" onPress={() => router.replace(`/chapter/${lesson.chapter}`)} />
            </View>
          </View>
        ) : (
          <SceneView scene={scene} lesson={lesson} lang={lang} captions={captions} duration={duration} playing={playing} />
        )}
      </Animated.View>

      {!ended ? (
        <View style={[styles.bottom, { paddingBottom: insets.bottom + space.md }]}>
          <Tap onPress={() => (prevLesson && index === 0 ? router.replace(`/lesson/${prevLesson.id}`) : setIndex((i) => Math.max(0, i - 1)))} label={t('common.previous')} style={styles.ctrl}>
            <Icon name="prev" size={24} color={INK} />
          </Tap>
          <Tap onPress={() => setPlaying((p) => !p)} label={playing ? 'Pause' : t('exp.play')} style={styles.playBtn}>
            <Icon name={playing ? 'pause' : 'play'} size={28} color={BG} />
          </Tap>
          <Tap onPress={advance} label={t('common.next')} style={styles.ctrl}>
            <Icon name="next" size={24} color={INK} />
          </Tap>
          <Tap onPress={() => setRate((r) => (r === 1 ? 1.25 : r === 1.25 ? 0.8 : 1))} label={t('exp.speed')} style={[styles.chip, { borderColor: SOFT, position: 'absolute', right: space.lg }]}>
            <Txt v="caption" color={SOFT} style={{ fontFamily: fonts.uiBold }}>
              {`${rate}×`}
            </Txt>
          </Tap>
        </View>
      ) : null}
      <Txt v="caption" color={SOFT} center style={{ paddingBottom: insets.bottom + 6, opacity: 0.7, fontSize: 11 }}>
        {t('exp.narrationNote')}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: space.md, gap: space.sm },
  segments: { flexDirection: 'row', gap: 4, paddingHorizontal: space.xs },
  segTrack: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(242,234,219,0.22)', overflow: 'hidden' },
  segFill: { height: 3, backgroundColor: GOLD },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  ctrl: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, minHeight: 30, justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl },
  fit: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl, paddingVertical: space.lg },
  caption: { paddingHorizontal: space.xl, paddingTop: space.lg },
  fadeBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 80, backgroundColor: 'rgba(11,20,36,0.55)' },
  recapRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  recapRef: { backgroundColor: GOLD, borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 3, minWidth: 52, alignItems: 'center' },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xl, paddingTop: space.md },
  playBtn: { width: 66, height: 66, borderRadius: 33, backgroundColor: GOLD, alignItems: 'center', justifyContent: 'center' },
});
