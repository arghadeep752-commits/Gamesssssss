import { router } from 'expo-router';
import React, { useCallback } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Emblem, Hairline, Icon, Tap, Txt } from '../../components';
import { chapters, type Chapter } from '../../content';
import { ChapterRow } from '../../features/reading/ChapterRow';
import { useT } from '../../i18n';
import { useLibrary } from '../../store/library';
import { space, useTheme } from '../../theme';

export default function Read() {
  const { c } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const read = useLibrary((s) => s.read);
  const renderItem = useCallback(
    ({ item }: { item: Chapter }) => <ChapterRow chapter={item} readCount={(read[String(item.id)] ?? []).filter((v) => v > 0).length} />,
    [read],
  );
  return (
    <View style={[styles.fill, { backgroundColor: c.bg }]}>
      <FlatList
        data={chapters}
        keyExtractor={(ch) => String(ch.id)}
        renderItem={renderItem}
        ItemSeparatorComponent={() => <Hairline inset={80} />}
        contentContainerStyle={{ paddingTop: insets.top + space.md, paddingBottom: 170, paddingHorizontal: space.lg }}
        showsVerticalScrollIndicator={false}
        initialNumToRender={8}
        windowSize={7}
        ListHeaderComponent={
          <View style={styles.head}>
            <View style={styles.titleRow}>
              <View style={{ flex: 1 }}>
                <Txt v="overline" tone="gold">
                  श्रीमद्भगवद्गीता
                </Txt>
                <Txt v="display">{t('read.title')}</Txt>
                <Txt v="body" tone="muted">
                  {t('read.subtitle')}
                </Txt>
              </View>
              <Emblem size={56} ring={false} />
            </View>
            <Tap onPress={() => router.push('/search')} label={t('search.placeholder')} shrink={0.99} style={[styles.search, { backgroundColor: c.surface, borderColor: c.line }]}>
              <Icon name="search" size={19} color={c.inkMuted} />
              <Txt v="body" tone="muted">
                {t('search.placeholder')}
              </Txt>
            </Tap>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  head: { gap: space.lg, marginBottom: space.md },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, borderRadius: 25, paddingHorizontal: 16, borderWidth: StyleSheet.hairlineWidth },
});
