import { router } from 'expo-router';
import React from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChapterArt, Icon, ProgressBar, Tap, Txt } from '../../components';
import type { Lesson } from '../../content/lessons';
import { useLessons } from '../../features/lessons/useLessons';
import { useT } from '../../i18n';
import { useListening } from '../../store/listening';
import { usePrefs } from '../../store/prefs';
import { radius, space, useTheme } from '../../theme';

function Featured({ lesson }: { lesson: Lesson }) {
  const { c } = useTheme();
  const t = useT();
  const progress = useListening((s) => s.lessons[lesson.id]);
  return (
    <Tap onPress={() => router.push(`/lesson/${lesson.id}`)} label={lesson.title} shrink={0.99} style={styles.featured}>
      <ChapterArt chapter={lesson.chapter} motif={lesson.motif} accent={lesson.accent} height={230} radius={26} animate artKey={`lesson${String(lesson.chapter).padStart(2, '0')}`} />
      <View style={[styles.featuredBar, { backgroundColor: c.surface, borderColor: c.line }]}>
        <View style={{ flex: 1 }}>
          <Txt v="overline" tone="gold">
            {t('exp.lesson', { n: lesson.number })}
          </Txt>
          <Txt v="title3" numberOfLines={1}>
            {lesson.title}
          </Txt>
          <Txt v="caption" tone="muted" numberOfLines={1}>
            {lesson.subtitle}
          </Txt>
        </View>
        <View style={[styles.play, { backgroundColor: c.primary }]}>
          <Icon name="play" size={20} color={c.onPrimary} />
        </View>
      </View>
      {progress && !progress.done ? (
        <View style={{ marginTop: 8 }}>
          <ProgressBar value={(progress.scene + 1) / lesson.scenes.length} height={3} />
        </View>
      ) : null}
    </Tap>
  );
}

export default function Experience() {
  const { c } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const lessons = useLessons();
  const progress = useListening((s) => s.lessons);
  const lang = usePrefs((s) => s.uiLanguage);
  const inProgress = lessons.find((l) => progress[l.id] && !progress[l.id].done) ?? lessons.find((l) => !progress[l.id]) ?? lessons[0];

  return (
    <View style={[styles.fill, { backgroundColor: c.bg }]}>
      <FlatList
        data={lessons}
        keyExtractor={(l) => l.id}
        numColumns={2}
        columnWrapperStyle={{ gap: space.md }}
        contentContainerStyle={{ paddingTop: insets.top + space.md, paddingHorizontal: space.lg, paddingBottom: 170, gap: space.lg }}
        showsVerticalScrollIndicator={false}
        initialNumToRender={6}
        ListHeaderComponent={
          <View style={{ gap: space.lg, marginBottom: space.sm }}>
            <View>
              <Txt v="overline" tone="gold">
                {t('exp.offline')}
              </Txt>
              <Txt v="display">{t('exp.title')}</Txt>
              <Txt v="body" tone="muted">
                {t('exp.subtitle')}
              </Txt>
            </View>
            {inProgress ? <Featured lesson={inProgress} /> : null}
          </View>
        }
        renderItem={({ item }) => {
          const p = progress[item.id];
          return (
            <Tap onPress={() => router.push(`/lesson/${item.id}`)} label={item.title} shrink={0.97} style={{ flex: 1 }}>
              <ChapterArt chapter={item.chapter} motif={item.motif} accent={item.accent} height={130} radius={radius.lg} artKey={`lesson${String(item.chapter).padStart(2, '0')}`} />
              {p?.done ? (
                <View style={[styles.done, { backgroundColor: c.primary }]}>
                  <Icon name="check" size={14} color={c.onPrimary} />
                </View>
              ) : null}
              <Txt v="overline" tone="gold" style={{ marginTop: 8 }}>
                {t('exp.lesson', { n: item.number })}
              </Txt>
              <Txt v="bodyStrong" numberOfLines={2}>
                {lang === 'hi' && !item.remote ? item.title : item.subtitle}
              </Txt>
            </Tap>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  featured: {},
  featuredBar: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: -36, marginHorizontal: space.md, padding: space.md, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth },
  play: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  done: { position: 'absolute', top: 8, right: 8, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
