import { router } from 'expo-router';
import { Image } from 'expo-image';
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChapterArt, Icon, IconButton, Mandala, OfflineBanner, OrnamentRule, ProgressRing, SectionHeader, Tap, Txt, toast } from '../../components';
import { bodyLines, chapters, getChapter, getVerse, TOTAL_VERSES } from '../../content';
import { verseOfTheDay } from '../../content/daily';
import { LESSONS } from '../../content/lessons';
import { recitationUrl } from '../../content/media';
import { displayName, useSession } from '../../features/auth/SessionProvider';
import { usePreferredTranslation } from '../../features/reading/useTranslation';
import { useT } from '../../i18n';
import { useOnline } from '../../services/network';
import { playback } from '../../services/player';
import { isBookmarked, useLibrary } from '../../store/library';
import { useListening } from '../../store/listening';
import { usePrefs } from '../../store/prefs';
import { fonts, radius, space, useTheme } from '../../theme';

function greetingKey(h: number) {
  if (h < 5) return 'home.greeting.night' as const;
  if (h < 12) return 'home.greeting.morning' as const;
  if (h < 17) return 'home.greeting.afternoon' as const;
  if (h < 21) return 'home.greeting.evening' as const;
  return 'home.greeting.night' as const;
}

function Avatar() {
  const { c } = useTheme();
  const { profile, user } = useSession();
  const name = displayName(profile, user);
  return (
    <Tap onPress={() => router.push('/settings')} label="Profile and settings" shrink={0.9} style={[styles.avatar, { borderColor: c.lineStrong, backgroundColor: c.surface }]}>
      {profile?.avatar_url ? (
        <Image source={{ uri: profile.avatar_url }} style={styles.avatarImg} contentFit="cover" />
      ) : name ? (
        <Txt style={{ fontFamily: fonts.display, fontSize: 20, color: c.goldText }}>{name[0]?.toUpperCase()}</Txt>
      ) : (
        <Icon name="user" size={20} color={c.goldText} />
      )}
    </Tap>
  );
}

function DailyWisdom() {
  const { c } = useTheme();
  const t = useT();
  const id = verseOfTheDay();
  const verse = getVerse(id);
  const chapter = verse ? getChapter(verse.c) : undefined;
  const tr = usePreferredTranslation(verse);
  const saved = useLibrary((s) => isBookmarked(s.bookmarks, id));
  const toggle = useLibrary((s) => s.toggleBookmark);
  if (!verse || !chapter) return null;
  return (
    <Animated.View entering={FadeInDown.duration(500)} style={[styles.daily, { backgroundColor: c.surface, borderColor: c.line }]}>
      <View style={styles.dailyMandala} pointerEvents="none">
        <Mandala size={260} opacity={0.08} />
      </View>
      <Txt v="overline" tone="gold">
        {t('home.daily')}
      </Txt>
      <Tap onPress={() => router.push(`/verse/${id}`)} label={`Verse ${id}`} shrink={0.99} style={{ gap: space.md, marginTop: space.md }}>
        <View>
          {bodyLines(verse, 'sa').map((l, i) => (
            <Txt key={i} v="sanskrit" center style={{ fontSize: 20, lineHeight: 34 }}>
              {l}
            </Txt>
          ))}
        </View>
        <View>
          {bodyLines(verse, 'tr').map((l, i) => (
            <Txt key={i} v="translit" tone="muted" center>
              {l}
            </Txt>
          ))}
        </View>
        <OrnamentRule width={140} />
        <Txt v="reading" center style={tr.key === 'hi' ? { fontFamily: fonts.hindi, fontSize: 18, lineHeight: 31 } : undefined}>
          {tr.text}
        </Txt>
        <Txt v="caption" tone="muted" center>
          {`Bhagavad Gita ${id} · ${chapter.name}`}
        </Txt>
      </Tap>
      <View style={styles.dailyActions}>
        <Tap
          onPress={() => void playback.playQueue([{ id: `rec-${id}`, kind: 'recitation', title: `Verse ${id}`, subtitle: chapter.name, url: recitationUrl(id), verseId: id, chapter: chapter.id }], 0, t('home.daily'))}
          label={t('common.listen')}
          style={[styles.pill, { backgroundColor: c.primary }]}
        >
          <Icon name="play" size={16} color={c.onPrimary} />
          <Txt v="button" color={c.onPrimary}>
            {t('common.listen')}
          </Txt>
        </Tap>
        <IconButton name="share" label={t('common.share')} onPress={() => router.push({ pathname: '/verse/[id]', params: { id, share: '1' } })} />
        <IconButton
          name={saved ? 'bookmarkFill' : 'bookmark'}
          label={saved ? t('common.saved') : t('common.bookmark')}
          color={saved ? c.goldText : undefined}
          onPress={() => {
            const now = toggle(id);
            toast(now ? t('common.saved') : t('common.remove'), now ? 'bookmarkFill' : 'bookmark');
          }}
        />
      </View>
    </Animated.View>
  );
}

function ContinueReading() {
  const { c } = useTheme();
  const t = useT();
  const lastRead = useLibrary((s) => s.lastRead);
  const read = useLibrary((s) => s.read);
  const total = useMemo(() => Object.values(read).reduce((n, l) => n + l.filter((v) => v > 0).length, 0), [read]);
  const v = lastRead ? getVerse(lastRead.id) : undefined;
  const chapter = v ? getChapter(v.c) : undefined;
  return (
    <Tap
      onPress={() => router.push(v ? `/verse/${v.id}` : '/verse/1.1')}
      label={t('home.continue')}
      shrink={0.99}
      style={[styles.continue, { borderColor: c.line, backgroundColor: c.bgElevated }]}
    >
      <ProgressRing value={total / TOTAL_VERSES} size={52}>
        <Txt v="caption" style={{ fontFamily: fonts.uiBold }}>{`${Math.round((total / TOTAL_VERSES) * 100)}%`}</Txt>
      </ProgressRing>
      <View style={{ flex: 1 }}>
        <Txt v="overline" tone="gold">
          {v ? t('home.continue') : t('home.startReading')}
        </Txt>
        <Txt v="title3" numberOfLines={1}>
          {chapter ? `${chapter.name} · ${v?.id}` : 'Arjuna Vishada Yoga · 1.1'}
        </Txt>
        <Txt v="caption" tone="muted">
          {t('home.progress', { read: total, total: TOTAL_VERSES })}
        </Txt>
      </View>
      <Icon name="chevronRight" size={20} color={c.inkMuted} />
    </Tap>
  );
}

function QuickAccess() {
  const { c } = useTheme();
  const t = useT();
  const items = [
    { icon: 'bookmark' as const, label: t('home.bookmarks'), go: () => router.push({ pathname: '/library', params: { tab: 'bookmarks' } }) },
    { icon: 'history' as const, label: t('home.history'), go: () => router.push({ pathname: '/library', params: { tab: 'history' } }) },
    { icon: 'download' as const, label: t('home.downloads'), go: () => router.push('/settings/downloads') },
    { icon: 'search' as const, label: t('home.search'), go: () => router.push('/search') },
  ];
  return (
    <View style={styles.quick}>
      {items.map((it) => (
        <Tap key={it.label} onPress={it.go} label={it.label} style={styles.quickItem}>
          <View style={[styles.quickIcon, { borderColor: c.lineStrong }]}>
            <Icon name={it.icon} size={22} color={c.goldText} />
          </View>
          <Txt v="caption" tone="soft" numberOfLines={1}>
            {it.label}
          </Txt>
        </Tap>
      ))}
    </View>
  );
}

export default function Home() {
  const { c } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const lang = usePrefs((s) => s.uiLanguage);
  const { profile, user } = useSession();
  const name = displayName(profile, user);
  const lastQueue = useListening((s) => s.lastQueue);
  const now = new Date();
  const date = now.toLocaleDateString(lang === 'en' ? 'en-IN' : lang === 'hi' ? 'hi-IN' : lang === 'bn' ? 'bn-IN' : undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <View style={[styles.fill, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.sm, paddingBottom: 170 }} showsVerticalScrollIndicator={false}>
        <View style={styles.pad}>
          <View style={styles.topbar}>
            <View style={{ flex: 1 }}>
              <Txt v="caption" tone="muted">
                {date}
              </Txt>
              <Txt v="title1" numberOfLines={1}>
                {name ? `${t(greetingKey(now.getHours()))}, ${name}` : t(greetingKey(now.getHours()))}
              </Txt>
            </View>
            <IconButton name="search" label={t('home.search')} onPress={() => router.push('/search')} />
            <Avatar />
          </View>
          {online === false ? <OfflineBanner /> : null}
          <DailyWisdom />
          <View style={{ height: space.lg }} />
          <ContinueReading />
          <QuickAccess />
          <SectionHeader overline={t('read.subtitle')} title={t('home.explore')} action={t('common.seeAll')} onAction={() => router.push('/read')} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
          {chapters.map((ch) => (
            <Tap key={ch.id} onPress={() => router.push(`/chapter/${ch.id}`)} label={ch.name} shrink={0.97} style={styles.tile}>
              <ChapterArt chapter={ch.id} motif={ch.motif} accent={ch.accent} height={150} radius={radius.lg} />
              <Txt v="overline" tone="gold" style={{ marginTop: 10 }}>
                {t('read.chapterN', { n: ch.id })}
              </Txt>
              <Txt v="heading" numberOfLines={1} style={{ fontFamily: fonts.display, fontSize: 19 }}>
                {ch.name}
              </Txt>
              <Txt v="caption" tone="muted" numberOfLines={2}>
                {`${ch.verseCount} ${t('common.verses')} · ${lang === 'hi' ? ch.meaningHi : ch.meaning}`}
              </Txt>
            </Tap>
          ))}
        </ScrollView>
        <View style={styles.pad}>
          <SectionHeader overline={t('exp.title')} title={t('home.learn')} action={t('common.seeAll')} onAction={() => router.push('/experience')} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
          {LESSONS.slice(0, 6).map((l) => (
            <Tap key={l.id} onPress={() => router.push(`/lesson/${l.id}`)} label={l.title} shrink={0.97} style={styles.lessonTile}>
              <ChapterArt chapter={l.chapter} motif={l.motif} accent={l.accent} height={130} radius={radius.lg} artKey={`lesson${String(l.chapter).padStart(2, '0')}`} />
              <View style={[styles.playBadge, { backgroundColor: c.primary }]}>
                <Icon name="play" size={14} color={c.onPrimary} />
              </View>
              <Txt v="overline" tone="gold" style={{ marginTop: 10 }}>
                {t('exp.lesson', { n: l.number })}
              </Txt>
              <Txt v="bodyStrong" numberOfLines={2}>
                {l.subtitle}
              </Txt>
            </Tap>
          ))}
        </ScrollView>
        <View style={styles.pad}>
          <SectionHeader overline={t('tab.listen')} title={t('home.listen')} action={t('common.seeAll')} onAction={() => router.push('/listen')} />
          {lastQueue ? (
            <Tap onPress={() => void playback.resumeLast()} label={t('listen.continue')} style={[styles.listenRow, { borderColor: c.line }]}>
              <View style={[styles.listenIcon, { backgroundColor: c.goldSoft }]}>
                <Icon name="play" size={18} color={c.goldText} />
              </View>
              <View style={{ flex: 1 }}>
                <Txt v="bodyStrong">{t('listen.continue')}</Txt>
                <Txt v="caption" tone="muted" numberOfLines={1}>
                  {lastQueue.tracks[lastQueue.index]?.title ?? lastQueue.title}
                </Txt>
              </View>
            </Tap>
          ) : null}
          <Tap onPress={() => router.push('/listen')} label={t('listen.recitations')} style={[styles.listenRow, { borderColor: c.line }]}>
            <View style={[styles.listenIcon, { backgroundColor: c.goldSoft }]}>
              <Icon name="listen" size={18} color={c.goldText} />
            </View>
            <View style={{ flex: 1 }}>
              <Txt v="bodyStrong">{t('listen.recitations')}</Txt>
              <Txt v="caption" tone="muted">
                {t('listen.recitationsBody')}
              </Txt>
            </View>
            <Icon name="chevronRight" size={18} color={c.inkMuted} />
          </Tap>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pad: { paddingHorizontal: space.lg },
  topbar: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: space.lg },
  avatar: { width: 42, height: 42, borderRadius: 21, borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginLeft: 4 },
  avatarImg: { width: 42, height: 42 },
  daily: { borderRadius: 26, borderWidth: StyleSheet.hairlineWidth, padding: space.xl, overflow: 'hidden', marginTop: space.md },
  dailyMandala: { position: 'absolute', right: -90, top: -90 },
  dailyActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, marginTop: space.lg },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, minHeight: 44, borderRadius: radius.pill },
  continue: { flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: space.lg, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth },
  quick: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.xl },
  quickItem: { alignItems: 'center', gap: 6, width: 76 },
  quickIcon: { width: 56, height: 56, borderRadius: 28, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  rail: { paddingHorizontal: space.lg, gap: space.md },
  tile: { width: 150 },
  lessonTile: { width: 210 },
  playBadge: { position: 'absolute', right: 10, top: 96, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  listenRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  listenIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
