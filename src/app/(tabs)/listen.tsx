import { router } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChapterArt, Hairline, Icon, IconButton, ProgressRing, Segmented, Tap, Txt, toast } from '../../components';
import { chapters, getVerses, type Chapter } from '../../content';
import { NARRATIONS } from '../../content/media.generated';
import { narrationUrl, recitationUrl } from '../../content/media';
import { useT } from '../../i18n';
import { chapterAudioState, deleteChapterAudio, downloadChapterAudio, useDownloads } from '../../services/downloads';
import { useOnline } from '../../services/network';
import { playback } from '../../services/player';
import { speechLanguage } from '../../services/speech';
import type { Track } from '../../store/listening';
import { useListening } from '../../store/listening';
import { usePrefs } from '../../store/prefs';
import { fonts, radius, space, useTheme } from '../../theme';

type Mode = 'recitation' | 'intro' | 'aloud';

function recitationQueue(ch: Chapter, label: string): Track[] {
  return getVerses(ch.id).map((v) => ({ id: `rec-${v.id}`, kind: 'recitation' as const, title: `${ch.name} · ${v.id}`, subtitle: label, url: recitationUrl(v.id), verseId: v.id, chapter: ch.id }));
}

function introQueue(lang: 'en' | 'hi', voiceLabel: string, deviceLabel: string): Track[] {
  return chapters.map((ch) => {
    const url = lang === 'en' ? narrationUrl(ch.id) : undefined;
    return url
      ? { id: `intro-${ch.id}`, kind: 'narration' as const, title: `${ch.id}. ${ch.name}`, subtitle: voiceLabel, url, chapter: ch.id }
      : { id: `intro-tts-${ch.id}-${lang}`, kind: 'speech' as const, title: `${ch.id}. ${ch.name}`, subtitle: deviceLabel, speech: { text: lang === 'hi' ? ch.introHi : ch.intro, language: speechLanguage(lang) }, chapter: ch.id };
  });
}

function aloudQueue(ch: Chapter, lang: 'en' | 'hi', translator: 'siva' | 'purohit', label: string): Track[] {
  return getVerses(ch.id).map((v) => ({
    id: `aloud-${v.id}-${lang}`,
    kind: 'speech' as const,
    title: `${ch.name} · ${v.id}`,
    subtitle: label,
    speech: { text: lang === 'hi' && v.t.hi ? v.t.hi : v.t[translator], language: speechLanguage(lang) },
    verseId: v.id,
    chapter: ch.id,
  }));
}

function DownloadButton({ chapter }: { chapter: number }) {
  const { c } = useTheme();
  const t = useT();
  const online = useOnline();
  useDownloads((s) => s.version);
  const progress = useDownloads((s) => s.progress[`audio-${chapter}`]);
  const state = chapterAudioState(chapter);
  const complete = state.downloaded === state.total;
  if (progress !== undefined) {
    return (
      <View style={styles.dl}>
        <ProgressRing value={progress} size={32} stroke={2.5} />
      </View>
    );
  }
  return (
    <IconButton
      name={complete ? 'check' : 'download'}
      label={complete ? t('common.downloaded') : t('common.download')}
      color={complete ? c.goldText : c.inkSoft}
      size={20}
      onPress={() => {
        if (complete) {
          deleteChapterAudio(chapter);
          toast(t('common.remove'), 'trash');
          return;
        }
        if (online === false) {
          toast(t('common.networkError'), 'wifiOff');
          return;
        }
        downloadChapterAudio(chapter).then(
          () => toast(t('common.downloaded'), 'download'),
          () => toast(t('common.networkError'), 'alert'),
        );
      }}
    />
  );
}

export default function Listen() {
  const { c } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode>('recitation');
  const recent = useListening((s) => s.recent);
  const lastQueue = useListening((s) => s.lastQueue);
  const contentLanguage = usePrefs((s) => s.contentLanguage);
  const translator = usePrefs((s) => s.translator);
  const hasNarrations = Object.keys(NARRATIONS).length > 0;

  const play = (ch: Chapter) => {
    if (mode === 'recitation') void playback.playQueue(recitationQueue(ch, t('listen.humanVoice')), 0, ch.name);
    else if (mode === 'aloud') void playback.playQueue(aloudQueue(ch, contentLanguage, translator, t('listen.deviceVoice')), 0, ch.name);
    else void playback.playQueue(introQueue(contentLanguage, t('listen.aiVoice'), t('listen.deviceVoice')), ch.id - 1, t('listen.narrations'));
  };

  return (
    <View style={[styles.fill, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.md, paddingHorizontal: space.lg, paddingBottom: 190 }} showsVerticalScrollIndicator={false}>
        <Txt v="overline" tone="gold">
          श्रवणम्
        </Txt>
        <Txt v="display">{t('listen.title')}</Txt>

        {lastQueue ? (
          <Tap onPress={() => void playback.resumeLast()} label={t('listen.continue')} style={[styles.resume, { backgroundColor: c.primary }]}>
            <Icon name="play" size={20} color={c.onPrimary} />
            <View style={{ flex: 1 }}>
              <Txt v="overline" color={c.onPrimary} style={{ opacity: 0.8 }}>
                {t('listen.continue')}
              </Txt>
              <Txt v="bodyStrong" color={c.onPrimary} numberOfLines={1}>
                {lastQueue.tracks[lastQueue.index]?.title ?? lastQueue.title}
              </Txt>
            </View>
          </Tap>
        ) : null}

        <View style={{ marginTop: space.xl }}>
          <Segmented<Mode>
            value={mode}
            onChange={setMode}
            options={[
              { value: 'recitation', label: t('listen.modeRecitation') },
              { value: 'intro', label: t('listen.modeIntros') },
              { value: 'aloud', label: t('listen.modeAloud') },
            ]}
          />
        </View>
        <Txt v="caption" tone="muted" style={{ marginTop: space.md }}>
          {mode === 'recitation'
            ? t('listen.recitationsBody')
            : mode === 'intro'
              ? `${t('listen.narrationsBody')} · ${hasNarrations && contentLanguage === 'en' ? t('listen.aiVoice') : t('listen.deviceVoice')}`
              : t('listen.readAloudBody')}
        </Txt>

        <View style={{ marginTop: space.md }}>
          {chapters.map((ch, i) => (
            <View key={ch.id}>
              {i > 0 ? <Hairline inset={64} /> : null}
              <View style={styles.row}>
                <Tap onPress={() => play(ch)} label={`${t('listen.playChapter')} ${ch.name}`} shrink={0.99} style={styles.rowMain}>
                  <ChapterArt chapter={ch.id} motif={ch.motif} accent={ch.accent} height={48} radius={12} style={{ width: 48 }} />
                  <View style={{ flex: 1 }}>
                    <Txt v="bodyStrong" numberOfLines={1} style={{ fontFamily: fonts.display, fontSize: 18 }}>
                      {`${ch.id}. ${ch.name}`}
                    </Txt>
                    <Txt v="caption" tone="muted" numberOfLines={1}>
                      {mode === 'intro' ? (contentLanguage === 'hi' ? ch.meaningHi : ch.meaning) : `${ch.verseCount} ${t('common.verses')}`}
                    </Txt>
                  </View>
                  <View style={[styles.playSmall, { borderColor: c.lineStrong }]}>
                    <Icon name="play" size={14} color={c.goldText} />
                  </View>
                </Tap>
                {mode === 'recitation' ? <DownloadButton chapter={ch.id} /> : null}
              </View>
            </View>
          ))}
        </View>

        {recent.length > 0 ? (
          <View style={{ marginTop: space.xl }}>
            <Txt v="overline" tone="gold" style={{ marginBottom: space.sm }}>
              {t('listen.recent')}
            </Txt>
            {recent.slice(0, 6).map((tr) => (
              <Tap key={tr.id} onPress={() => void playback.playQueue([tr], 0, tr.title)} label={tr.title} style={styles.recent}>
                <Icon name={tr.kind === 'speech' ? 'volume' : 'listen'} size={18} color={c.goldText} />
                <View style={{ flex: 1 }}>
                  <Txt v="body" numberOfLines={1}>
                    {tr.title}
                  </Txt>
                  <Txt v="caption" tone="muted">
                    {tr.subtitle}
                  </Txt>
                </View>
              </Tap>
            ))}
          </View>
        ) : null}

        <Tap onPress={() => router.push('/settings/sources')} label={t('set.sources')} style={[styles.note, { borderColor: c.line }]}>
          <Icon name="info" size={16} color={c.inkMuted} />
          <Txt v="caption" tone="muted" style={{ flex: 1 }}>
            {t('listen.sourceNote')}
          </Txt>
        </Tap>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  resume: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: 22, marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10 },
  playSmall: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  dl: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  recent: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10 },
  note: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: space.xl, padding: space.md, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
});
