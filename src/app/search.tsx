import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chip, EmptyState, Hairline, IconButton, Skeleton, Txt } from '../components';
import { allVerses, getVerse } from '../content';
import { SearchIndex, type SearchHit } from '../content/search';
import { TOPICS } from '../content/topics';
import { VerseRow } from '../features/reading/VerseRow';
import { useT } from '../i18n';
import { usePrefs } from '../store/prefs';
import { fonts, radius, space, useTheme } from '../theme';

let sharedIndex: SearchIndex | null = null;

function useSearchIndex(): SearchIndex | null {
  const [index, setIndex] = useState<SearchIndex | null>(sharedIndex);
  useEffect(() => {
    if (sharedIndex) return;
    // Build after the screen transition so typing never waits on it.
    const timer = setTimeout(() => {
      sharedIndex = new SearchIndex(allVerses());
      setIndex(sharedIndex);
    }, 280);
    return () => clearTimeout(timer);
  }, []);
  return index;
}

export default function Search() {
  const { c } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const lang = usePrefs((s) => s.uiLanguage);
  const index = useSearchIndex();
  // gitazen://search?q=karma opens with the query filled in.
  const params = useLocalSearchParams<{ q?: string }>();
  const initial = typeof params.q === 'string' ? params.q.slice(0, 80) : '';
  const [query, setQuery] = useState(initial);
  const [debounced, setDebounced] = useState(initial);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 180);
    return () => clearTimeout(timer);
  }, [query]);

  const result = useMemo(() => (index && debounced.trim() ? index.search(debounced) : null), [index, debounced]);

  useEffect(() => {
    if (result?.chapter) router.push(`/chapter/${result.chapter}`);
  }, [result?.chapter]);

  const renderItem = ({ item }: { item: SearchHit }) => {
    const v = getVerse(item.id);
    if (!v) return null;
    return <VerseRow verse={v} showChapter snippet={item.field === 'english' || item.field === 'hindi' ? item.snippet : undefined} />;
  };

  return (
    <View style={[styles.fill, { backgroundColor: c.bg, paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <IconButton name="chevronLeft" label={t('common.back')} onPress={() => router.back()} />
        <View style={[styles.input, { backgroundColor: c.surface, borderColor: c.line }]}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            autoFocus
            placeholder={t('search.placeholder')}
            placeholderTextColor={c.inkMuted}
            style={[styles.text, { color: c.ink }]}
            returnKeyType="search"
            accessibilityLabel={t('search.placeholder')}
            autoCorrect={false}
          />
          {query ? <IconButton name="close" size={18} label={t('common.close')} onPress={() => setQuery('')} /> : null}
        </View>
      </View>

      {!query.trim() ? (
        <View style={styles.pad}>
          <Txt v="caption" tone="muted" style={{ marginBottom: space.lg }}>
            {t('search.hint')}
          </Txt>
          <Txt v="overline" tone="gold" style={{ marginBottom: space.md }}>
            {t('search.topics')}
          </Txt>
          <View style={styles.topics}>
            {TOPICS.map((tp) => (
              <Chip key={tp.key} label={lang === 'hi' ? tp.hi : tp.en} onPress={() => setQuery(tp.aliases[0])} />
            ))}
          </View>
        </View>
      ) : !index ? (
        <View style={[styles.pad, { gap: space.md }]}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={52} round={radius.md} />
          ))}
        </View>
      ) : (
        <FlatList
          data={result?.hits ?? []}
          keyExtractor={(h) => h.id}
          renderItem={renderItem}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <Hairline inset={56} />}
          contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: insets.bottom + 40 }}
          initialNumToRender={12}
          ListHeaderComponent={
            result && result.hits.length > 0 ? (
              <View style={{ marginBottom: space.sm }}>
                {result.topic ? (
                  <Txt v="title3" style={{ fontFamily: fonts.display }}>
                    {lang === 'hi' ? result.topic.hi : result.topic.en}
                  </Txt>
                ) : null}
                <Txt v="caption" tone="muted">
                  {t('search.results', { n: result.hits.length })}
                </Txt>
              </View>
            ) : null
          }
          ListEmptyComponent={<EmptyState icon="search" title={t('search.noResults', { q: debounced })} body={t('search.noResultsHint')} />}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, paddingRight: space.lg, paddingVertical: space.sm },
  input: { flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, paddingLeft: 16, minHeight: 48 },
  text: { flex: 1, fontFamily: fonts.ui, fontSize: 16, paddingVertical: 10 },
  pad: { paddingHorizontal: space.lg, paddingTop: space.md },
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
