import Slider from '@react-native-community/slider';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, ChapterArt, Chip, EmptyState, Icon, IconButton, Sheet, Tap, Txt } from '../components';
import { getChapter } from '../content';
import { useT } from '../i18n';
import { downloadSingle, localFileFor } from '../services/downloads';
import { playback, usePlayer } from '../services/player';
import { fonts, radius, space, useTheme } from '../theme';

function fmt(s: number): string {
  if (!Number.isFinite(s) || s < 0) return '0:00';
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, '0')}`;
}

const RATES = [0.75, 1, 1.25, 1.5];
const SLEEP = [15, 30, 45, 60];

export default function Player() {
  const { c } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { queue, index, status, position, duration, rate, sleep, error, title } = usePlayer();
  const track = queue[index];
  const chapter = track?.chapter ? getChapter(track.chapter) : undefined;
  const [seeking, setSeeking] = useState<number | null>(null);
  const [sheet, setSheet] = useState<null | 'queue' | 'sleep'>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (sleep.kind !== 'at') return;
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, [sleep.kind]);

  if (!track) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
        <View style={{ alignItems: 'flex-start', padding: space.sm }}>
          <IconButton name="chevronDown" label={t('common.close')} onPress={() => router.back()} />
        </View>
        <EmptyState icon="listen" title={t('listen.title')} body={t('listen.recitationsBody')} action={t('tab.listen')} onAction={() => router.replace('/listen')} />
      </View>
    );
  }

  const isSpeech = track.kind === 'speech';
  const voice = track.kind === 'recitation' ? t('listen.humanVoice') : track.kind === 'narration' ? t('listen.aiVoice') : t('listen.deviceVoice');
  const downloaded = track.url ? !!localFileFor(track.url) : false;
  const sleepLabel =
    sleep.kind === 'off' ? t('listen.sleepOff') : sleep.kind === 'end' ? t('listen.sleepEnd') : `${Math.max(1, Math.round((sleep.at - now) / 60_000))} ${t('common.minutes')}`;

  return (
    <View style={[styles.fill, { backgroundColor: c.bg, paddingTop: insets.top, paddingBottom: insets.bottom + space.lg }]}>
      <View style={styles.top}>
        <IconButton name="chevronDown" label={t('common.close')} onPress={() => router.back()} />
        <Txt v="overline" tone="muted" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>
          {title}
        </Txt>
        <IconButton name="layers" label={t('listen.queue')} onPress={() => setSheet('queue')} />
      </View>

      <View style={styles.artWrap}>
        <ChapterArt chapter={chapter?.id ?? 1} motif={chapter?.motif ?? 'conch'} accent={chapter?.accent ?? '#C79A4A'} height={300} radius={30} animate={status === 'playing'} />
      </View>

      <View style={styles.meta}>
        <View style={[styles.voice, { borderColor: track.kind === 'recitation' ? c.gold : c.saffron }]}>
          <Txt v="caption" tone={track.kind === 'recitation' ? 'gold' : 'saffron'} style={{ fontSize: 11 }}>
            {voice}
          </Txt>
        </View>
        <Txt v="title2" center numberOfLines={2}>
          {track.title}
        </Txt>
        {track.verseId ? (
          <Tap onPress={() => router.push(`/verse/${track.verseId}`)} label={t('tab.read')}>
            <Txt v="bodyStrong" tone="gold">
              {`${t('tab.read')} ${track.verseId}`}
            </Txt>
          </Tap>
        ) : null}
      </View>

      {status === 'error' ? (
        <View style={[styles.error, { backgroundColor: c.saffronSoft }]}>
          <Txt v="body" tone="danger" center>
            {t('listen.unavailable')}
          </Txt>
          {error ? (
            <Txt v="caption" tone="muted" center>
              {error}
            </Txt>
          ) : null}
          <Button title={t('common.retry')} kind="secondary" compact onPress={() => playback.play()} />
        </View>
      ) : null}

      <View style={styles.progress}>
        {isSpeech ? (
          <View style={[styles.speechBar, { backgroundColor: status === 'playing' ? c.gold : c.line }]} />
        ) : (
          <>
            <Slider
              minimumValue={0}
              maximumValue={Math.max(duration, 1)}
              value={seeking ?? position}
              onValueChange={setSeeking}
              onSlidingComplete={(v) => {
                setSeeking(null);
                void playback.seekTo(v);
              }}
              minimumTrackTintColor={c.gold}
              maximumTrackTintColor={c.line}
              thumbTintColor={c.gold}
              accessibilityLabel="Position"
            />
            <View style={styles.times}>
              <Txt v="caption" tone="muted">
                {fmt(seeking ?? position)}
              </Txt>
              <Txt v="caption" tone="muted">
                {fmt(duration)}
              </Txt>
            </View>
          </>
        )}
      </View>

      <View style={styles.controls}>
        <IconButton name="prev" label={t('common.previous')} size={26} onPress={() => playback.previous()} />
        {!isSpeech ? <IconButton name="back10" label="Back 10 seconds" size={26} onPress={() => void playback.seekBy(-10)} /> : null}
        <Tap onPress={() => playback.toggle()} label={status === 'playing' ? 'Pause' : 'Play'} shrink={0.92} style={[styles.play, { backgroundColor: c.primary }]}>
          <Icon name={status === 'playing' ? 'pause' : 'play'} size={30} color={c.onPrimary} />
        </Tap>
        {!isSpeech ? <IconButton name="fwd10" label="Forward 10 seconds" size={26} onPress={() => void playback.seekBy(10)} /> : null}
        <IconButton name="next" label={t('common.next')} size={26} onPress={() => playback.next()} />
      </View>

      <View style={styles.extras}>
        <View style={styles.rates}>
          {RATES.map((r) => (
            <Chip key={r} label={`${r}×`} active={rate === r} onPress={() => playback.setRate(r)} />
          ))}
        </View>
        <View style={styles.rates}>
          <Chip icon="timer" label={`${t('listen.sleepTimer')} · ${sleepLabel}`} active={sleep.kind !== 'off'} onPress={() => setSheet('sleep')} />
          {track.url && !downloaded ? (
            <Chip
              icon="download"
              label={t('common.download')}
              onPress={() => {
                if (track.url) void downloadSingle(track.url);
              }}
            />
          ) : null}
        </View>
      </View>

      <Sheet visible={sheet === 'sleep'} onClose={() => setSheet(null)} title={t('listen.sleepTimer')}>
        <View style={styles.rates}>
          <Chip label={t('listen.sleepOff')} active={sleep.kind === 'off'} onPress={() => { playback.setSleep(null); setSheet(null); }} />
          {SLEEP.map((m) => (
            <Chip key={m} label={`${m} ${t('common.minutes')}`} onPress={() => { playback.setSleep(m); setSheet(null); }} />
          ))}
          <Chip label={t('listen.sleepEnd')} active={sleep.kind === 'end'} onPress={() => { playback.setSleep('end'); setSheet(null); }} />
        </View>
      </Sheet>

      <Sheet visible={sheet === 'queue'} onClose={() => setSheet(null)} title={t('listen.queue')}>
        <FlatList
          data={queue}
          keyExtractor={(q) => q.id}
          style={{ maxHeight: 420 }}
          initialScrollIndex={Math.max(0, Math.min(index, queue.length - 1))}
          getItemLayout={(_, i) => ({ length: 56, offset: 56 * i, index: i })}
          renderItem={({ item, index: i }) => (
            <Tap onPress={() => { playback.jumpTo(i); setSheet(null); }} label={item.title} style={[styles.qRow, i === index && { backgroundColor: c.goldSoft }]}>
              <Txt v="caption" tone={i === index ? 'gold' : 'muted'} style={{ width: 28, fontFamily: fonts.uiBold }}>
                {i + 1}
              </Txt>
              <Txt v="body" numberOfLines={1} style={{ flex: 1 }}>
                {item.title}
              </Txt>
              {i === index ? <Icon name="volume" size={16} color={c.goldText} /> : null}
            </Tap>
          )}
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm },
  artWrap: { paddingHorizontal: space.xl, marginTop: space.md },
  meta: { alignItems: 'center', gap: 6, paddingHorizontal: space.xl, marginTop: space.lg },
  voice: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 2 },
  error: { marginHorizontal: space.xl, marginTop: space.md, padding: space.md, borderRadius: radius.md, gap: 6, alignItems: 'center' },
  progress: { paddingHorizontal: space.lg, marginTop: space.lg, minHeight: 56, justifyContent: 'center' },
  speechBar: { height: 3, borderRadius: 2, marginHorizontal: space.md },
  times: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.md },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.md, marginTop: space.sm },
  play: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  extras: { gap: space.sm, marginTop: 'auto', paddingHorizontal: space.lg },
  rates: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  qRow: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 56, paddingHorizontal: 8, borderRadius: radius.md },
});
