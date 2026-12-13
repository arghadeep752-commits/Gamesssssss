import { router } from 'expo-router';
import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { ChapterArt, ProgressBar, Tap, Txt } from '../../components';
import type { Chapter } from '../../content';
import { useT } from '../../i18n';
import { usePrefs } from '../../store/prefs';
import { fonts, space, useTheme } from '../../theme';

export const ChapterRow = memo(function ChapterRow({ chapter, readCount }: { chapter: Chapter; readCount: number }) {
  const { c } = useTheme();
  const t = useT();
  const lang = usePrefs((s) => s.uiLanguage);
  const done = readCount >= chapter.verseCount;
  return (
    <Tap onPress={() => router.push(`/chapter/${chapter.id}`)} label={`${t('read.chapterN', { n: chapter.id })} ${chapter.name}`} shrink={0.99} style={styles.row}>
      <ChapterArt chapter={chapter.id} motif={chapter.motif} accent={chapter.accent} height={64} radius={16} style={{ width: 64 }} />
      <View style={{ flex: 1, gap: 1 }}>
        <View style={styles.top}>
          <Txt v="overline" tone="gold">
            {t('read.chapterN', { n: chapter.id })}
          </Txt>
          <Txt v="caption" tone="muted">
            {done ? t('read.completed') : `${chapter.verseCount} ${t('common.verses')}`}
          </Txt>
        </View>
        <Txt v="title3" numberOfLines={1}>
          {chapter.name}
        </Txt>
        <Txt v="caption" tone="soft" numberOfLines={1} style={lang === 'hi' ? { fontFamily: fonts.ui } : undefined}>
          {lang === 'hi' ? chapter.meaningHi : chapter.meaning}
        </Txt>
        {readCount > 0 && !done ? (
          <View style={{ marginTop: 6 }}>
            <ProgressBar value={readCount / chapter.verseCount} height={3} />
          </View>
        ) : null}
      </View>
    </Tap>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingVertical: space.md },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
