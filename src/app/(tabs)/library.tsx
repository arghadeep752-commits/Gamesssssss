import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, EmptyState, Hairline, Icon, ProgressRing, Segmented, Sheet, Tap, Txt, toast } from '../../components';
import { chapters, getVerse, TOTAL_VERSES } from '../../content';
import { useSession } from '../../features/auth/SessionProvider';
import { VerseRow } from '../../features/reading/VerseRow';
import { useT } from '../../i18n';
import { liveCollections, useLibrary } from '../../store/library';
import { fonts, radius, space, useTheme } from '../../theme';

type Tab = 'bookmarks' | 'collections' | 'notes' | 'history';

function timeAgo(ms: number): string {
  const s = Math.max(1, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

function Progress() {
  const { c } = useTheme();
  const t = useT();
  const read = useLibrary((s) => s.read);
  const total = useMemo(() => Object.values(read).reduce((n, l) => n + l.filter((v) => v > 0).length, 0), [read]);
  const done = chapters.filter((ch) => (read[String(ch.id)] ?? []).filter((v) => v > 0).length >= ch.verseCount).length;
  return (
    <View style={[styles.progress, { borderColor: c.line, backgroundColor: c.surface }]}>
      <ProgressRing value={total / TOTAL_VERSES} size={64} stroke={4}>
        <Txt style={{ fontFamily: fonts.display, fontSize: 18, color: c.ink }}>{total}</Txt>
      </ProgressRing>
      <View style={{ flex: 1 }}>
        <Txt v="overline" tone="gold">
          {t('lib.progress')}
        </Txt>
        <Txt v="bodyStrong">{t('home.progress', { read: total, total: TOTAL_VERSES })}</Txt>
        <Txt v="caption" tone="muted">
          {t('lib.chaptersDone', { n: done })}
        </Txt>
        <View style={styles.dots}>
          {chapters.map((ch) => {
            const n = (read[String(ch.id)] ?? []).filter((v) => v > 0).length;
            return <View key={ch.id} style={[styles.chDot, { backgroundColor: n >= ch.verseCount ? c.gold : n > 0 ? c.goldSoft : c.line }]} />;
          })}
        </View>
      </View>
    </View>
  );
}

function SyncRow() {
  const { c } = useTheme();
  const t = useT();
  const { user, syncState, syncNow } = useSession();
  const lastSyncAt = useLibrary((s) => s.lastSyncAt);
  if (!user) {
    return (
      <Tap onPress={() => router.push('/sign-in')} label={t('common.signIn')} style={[styles.sync, { borderColor: c.line }]}>
        <Icon name="refresh" size={18} color={c.goldText} />
        <Txt v="caption" tone="soft" style={{ flex: 1 }}>
          {t('lib.signInToSync')}
        </Txt>
        <Txt v="bodyStrong" tone="gold">
          {t('common.signIn')}
        </Txt>
      </Tap>
    );
  }
  return (
    <Tap onPress={() => void syncNow()} label={t('lib.syncNow')} style={[styles.sync, { borderColor: c.line }]}>
      <Icon name={syncState === 'error' ? 'alert' : 'refresh'} size={18} color={syncState === 'error' ? c.danger : c.goldText} />
      <Txt v="caption" tone={syncState === 'error' ? 'danger' : 'soft'} style={{ flex: 1 }}>
        {syncState === 'syncing' ? t('common.loading') : syncState === 'error' ? t('common.networkError') : lastSyncAt ? t('lib.syncedAt', { time: timeAgo(lastSyncAt) }) : t('lib.syncNow')}
      </Txt>
      <Txt v="bodyStrong" tone="gold">
        {t('lib.syncNow')}
      </Txt>
    </Tap>
  );
}

export default function Library() {
  const { c } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab ?? 'bookmarks');
  useEffect(() => {
    if (params.tab) setTab(params.tab);
  }, [params.tab]);
  const bookmarks = useLibrary((s) => s.bookmarks);
  const notes = useLibrary((s) => s.notes);
  const history = useLibrary((s) => s.history);
  const collectionMap = useLibrary((s) => s.collections);
  // Derive the list outside the selector: a selector that builds a new array on every
  // call makes zustand re-render forever ("Maximum update depth exceeded").
  const collections = useMemo(() => liveCollections(collectionMap), [collectionMap]);
  const clearHistory = useLibrary((s) => s.clearHistory);
  const createCollection = useLibrary((s) => s.createCollection);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');

  const items = useMemo(() => {
    if (tab === 'bookmarks')
      return Object.entries(bookmarks)
        .filter(([, b]) => !b.deleted)
        .sort((a, b) => b[1].createdAt - a[1].createdAt)
        .map(([id]) => ({ key: id, id }));
    if (tab === 'notes')
      return Object.entries(notes)
        .filter(([, n]) => !n.deleted && n.body.trim())
        .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
        .map(([id, n]) => ({ key: id, id, note: n.body }));
    if (tab === 'history') return history.map((h) => ({ key: `${h.id}-${h.at}`, id: h.id, at: h.at }));
    return [];
  }, [tab, bookmarks, notes, history]);

  const header = (
    <View style={{ gap: space.lg, marginBottom: space.md }}>
      <View>
        <Txt v="overline" tone="gold">
          स्वाध्यायः
        </Txt>
        <Txt v="display">{t('lib.title')}</Txt>
      </View>
      <Progress />
      <SyncRow />
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'bookmarks', label: t('lib.bookmarks') },
          { value: 'collections', label: t('lib.collections') },
          { value: 'notes', label: t('lib.notes') },
          { value: 'history', label: t('lib.history') },
        ]}
      />
      {tab === 'collections' ? <Button title={t('lib.newCollection')} icon="plus" kind="secondary" onPress={() => setCreating(true)} /> : null}
      {tab === 'history' && history.length > 0 ? (
        <Tap onPress={clearHistory} label={t('lib.clearHistory')} style={{ alignSelf: 'flex-end' }}>
          <Txt v="bodyStrong" tone="gold">
            {t('lib.clearHistory')}
          </Txt>
        </Tap>
      ) : null}
    </View>
  );

  const empty =
    tab === 'bookmarks' ? (
      <EmptyState icon="bookmark" title={t('lib.bookmarks')} body={t('lib.emptyBookmarks')} action={t('tab.read')} onAction={() => router.push('/read')} />
    ) : tab === 'notes' ? (
      <EmptyState icon="note" title={t('lib.notes')} body={t('lib.emptyNotes')} />
    ) : tab === 'history' ? (
      <EmptyState icon="history" title={t('lib.history')} body={t('lib.emptyHistory')} />
    ) : (
      <EmptyState icon="layers" title={t('lib.collections')} body={t('lib.emptyCollections')} />
    );

  return (
    <View style={[styles.fill, { backgroundColor: c.bg }]}>
      {tab === 'collections' ? (
        <FlatList
          data={collections}
          keyExtractor={(col) => col.id}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          ItemSeparatorComponent={() => <Hairline />}
          contentContainerStyle={{ paddingTop: insets.top + space.md, paddingHorizontal: space.lg, paddingBottom: 170 }}
          renderItem={({ item }) => (
            <Tap onPress={() => router.push(`/collection/${item.id}`)} label={item.name} style={styles.colRow}>
              <View style={[styles.colIcon, { backgroundColor: c.goldSoft }]}>
                <Icon name="layers" size={20} color={c.goldText} />
              </View>
              <View style={{ flex: 1 }}>
                <Txt v="title3">{item.name}</Txt>
                <Txt v="caption" tone="muted">
                  {`${item.verseIds.length} ${t('common.verses')}`}
                </Txt>
              </View>
              <Icon name="chevronRight" size={18} color={c.inkMuted} />
            </Tap>
          )}
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(it) => it.key}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          ItemSeparatorComponent={() => <Hairline inset={56} />}
          contentContainerStyle={{ paddingTop: insets.top + space.md, paddingHorizontal: space.lg, paddingBottom: 170 }}
          initialNumToRender={12}
          renderItem={({ item }) => {
            const v = getVerse(item.id);
            if (!v) return null;
            return <VerseRow verse={v} showChapter snippet={'note' in item ? (item.note as string) : undefined} />;
          }}
        />
      )}
      <Sheet visible={creating} onClose={() => setCreating(false)} title={t('lib.newCollection')}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={t('verse.collectionName')}
          placeholderTextColor={c.inkMuted}
          autoFocus
          maxLength={60}
          style={[styles.input, { color: c.ink, borderColor: c.line, backgroundColor: c.surface }]}
          accessibilityLabel={t('verse.collectionName')}
        />
        <Button
          title={t('common.save')}
          disabled={!name.trim()}
          style={{ marginTop: space.md }}
          onPress={() => {
            createCollection(name);
            setName('');
            setCreating(false);
            toast(t('common.saved'), 'layers');
          }}
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: space.lg, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth },
  dots: { flexDirection: 'row', gap: 3, marginTop: 8, flexWrap: 'wrap' },
  chDot: { width: 10, height: 10, borderRadius: 3 },
  sync: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
  colRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 14 },
  colIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 14, fontFamily: fonts.ui, fontSize: 16 },
});
