import React, { useMemo, useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import { Hairline, Header, Icon, Screen, Segmented, Tap, Txt } from '../../components';
import { UI_LANGUAGES, useT } from '../../i18n';
import { LANGUAGES, type Language } from '../../i18n/languages';
import { usePrefs, type ContentLanguage } from '../../store/prefs';
import { fonts, radius, space, useTheme } from '../../theme';

export default function LanguageSettings() {
  const { c } = useTheme();
  const t = useT();
  const prefs = usePrefs();
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return LANGUAGES.filter((l) => !s || l.name.toLowerCase().includes(s) || l.native.toLowerCase().includes(s) || l.code === s);
  }, [q]);

  const status = (l: Language) => (l.content ? t('set.lang.available') : l.ui || UI_LANGUAGES.includes(l.code) ? t('set.lang.uiOnly') : t('set.lang.planned'));

  return (
    <Screen padded={false}>
      <Header title={t('set.language')} />
      <FlatList
        data={list}
        keyExtractor={(l) => l.code}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 80 }}
        ItemSeparatorComponent={() => <Hairline />}
        ListHeaderComponent={
          <View style={{ gap: space.lg, marginBottom: space.md }}>
            <View style={{ gap: space.sm }}>
              <Txt v="overline" tone="muted">
                {t('set.contentLanguage')}
              </Txt>
              <Segmented<ContentLanguage>
                value={prefs.contentLanguage}
                onChange={(v) => prefs.set({ contentLanguage: v })}
                options={[
                  { value: 'en', label: 'English' },
                  { value: 'hi', label: 'हिन्दी' },
                ]}
              />
              <Txt v="caption" tone="muted">
                {t('set.lang.note')}
              </Txt>
            </View>
            <Txt v="overline" tone="muted">
              {t('set.uiLanguage')}
            </Txt>
            <View style={[styles.search, { backgroundColor: c.surface, borderColor: c.line }]}>
              <Icon name="search" size={18} color={c.inkMuted} />
              <TextInput value={q} onChangeText={setQ} placeholder={t('set.languageSearch')} placeholderTextColor={c.inkMuted} style={[styles.input, { color: c.ink }]} accessibilityLabel={t('set.languageSearch')} />
            </View>
          </View>
        }
        renderItem={({ item }) => {
          const selectable = UI_LANGUAGES.includes(item.code);
          const on = prefs.uiLanguage === item.code;
          return (
            <Tap
              onPress={selectable ? () => prefs.set({ uiLanguage: item.code }) : undefined}
              label={`${item.name} ${status(item)}`}
              accessibilityState={{ selected: on, disabled: !selectable }}
              shrink={selectable ? 0.99 : 1}
              style={[styles.row, !selectable && { opacity: 0.55 }]}
            >
              <View style={{ flex: 1 }}>
                <Txt v="bodyStrong" style={item.rtl ? { writingDirection: 'rtl' } : undefined}>
                  {item.native}
                </Txt>
                <Txt v="caption" tone="muted">
                  {`${item.name} · ${status(item)}`}
                </Txt>
              </View>
              {on ? <Icon name="check" size={20} color={c.goldText} /> : null}
            </Tap>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, minHeight: 46 },
  input: { flex: 1, fontFamily: fonts.ui, fontSize: 15, paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, minHeight: 56 },
});
