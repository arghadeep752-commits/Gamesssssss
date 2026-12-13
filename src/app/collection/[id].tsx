import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, FlatList, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, EmptyState, Hairline, Header, IconButton, Sheet, Txt } from '../../components';
import { getVerse } from '../../content';
import { VerseRow } from '../../features/reading/VerseRow';
import { useT } from '../../i18n';
import { useLibrary } from '../../store/library';
import { fonts, radius, space, useTheme } from '../../theme';

export default function CollectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const col = useLibrary((s) => s.collections[id]);
  const rename = useLibrary((s) => s.renameCollection);
  const remove = useLibrary((s) => s.deleteCollection);
  const toggle = useLibrary((s) => s.toggleInCollection);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(col?.name ?? '');

  if (!col || col.deleted) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
        <Header />
        <EmptyState icon="layers" title={t('empty.notFound')} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
      <Header
        title={col.name}
        subtitle={`${col.verseIds.length} ${t('common.verses')}`}
        right={
          <>
            <IconButton name="note" label={t('common.edit')} onPress={() => setEditing(true)} />
            <IconButton
              name="trash"
              label={t('common.delete')}
              onPress={() =>
                Alert.alert(col.name, t('common.delete') + '?', [
                  { text: t('common.cancel'), style: 'cancel' },
                  {
                    text: t('common.delete'),
                    style: 'destructive',
                    onPress: () => {
                      remove(col.id);
                      router.back();
                    },
                  },
                ])
              }
            />
          </>
        }
      />
      <FlatList
        data={col.verseIds}
        keyExtractor={(v) => v}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: insets.bottom + 40 }}
        ItemSeparatorComponent={() => <Hairline inset={56} />}
        ListEmptyComponent={<EmptyState icon="layers" title={col.name} body={t('lib.emptyCollections')} />}
        renderItem={({ item }) => {
          const v = getVerse(item);
          if (!v) return null;
          return (
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <VerseRow verse={v} showChapter />
              </View>
              <IconButton name="close" size={18} label={t('common.remove')} onPress={() => toggle(col.id, item)} />
            </View>
          );
        }}
      />
      <Sheet visible={editing} onClose={() => setEditing(false)} title={t('verse.collectionName')}>
        <TextInput
          value={name}
          onChangeText={setName}
          maxLength={60}
          autoFocus
          style={[styles.input, { color: c.ink, borderColor: c.line, backgroundColor: c.surface }]}
          accessibilityLabel={t('verse.collectionName')}
        />
        <Button
          title={t('common.save')}
          style={{ marginTop: space.md }}
          onPress={() => {
            rename(col.id, name);
            setEditing(false);
          }}
        />
        <Txt v="caption" tone="muted" style={{ marginTop: space.sm }}>
          {' '}
        </Txt>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 14, fontFamily: fonts.ui, fontSize: 16 },
});
