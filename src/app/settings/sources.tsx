import * as Linking from 'expo-linking';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Header, Screen, Tap, Txt } from '../../components';
import { SOURCES, STATUS_LABEL } from '../../content/sources';
import { useT } from '../../i18n';
import { radius, space, useTheme } from '../../theme';

export default function Sources() {
  const { c } = useTheme();
  const t = useT();
  return (
    <Screen scroll>
      <Header title={t('set.sources')} />
      <Txt v="body" tone="soft" style={{ marginVertical: space.md }}>
        Gitazen never generates or rewrites scripture. Every text below says where it comes from, under what licence, and how far it has been checked. Translations and commentaries are always kept apart from the Sanskrit and from our own notes.
      </Txt>
      <View style={{ gap: space.md }}>
        {SOURCES.map((s) => (
          <View key={s.key} style={[styles.card, { borderColor: c.line, backgroundColor: c.surface }]}>
            <View style={styles.head}>
              <Txt v="overline" tone="gold" style={{ flex: 1 }}>
                {s.title}
              </Txt>
              <View style={[styles.badge, { borderColor: s.status === 'verified' ? c.gold : c.saffron }]}>
                <Txt v="caption" tone={s.status === 'verified' ? 'gold' : 'saffron'} style={{ fontSize: 11 }}>
                  {STATUS_LABEL[s.status]}
                </Txt>
              </View>
            </View>
            <Txt v="bodyStrong">{s.author}</Txt>
            <Txt v="body" tone="soft">
              {s.detail}
            </Txt>
            <Txt v="caption" tone="muted">{`Licence: ${s.license}`}</Txt>
            {s.url ? (
              <Tap onPress={() => void Linking.openURL(s.url!)} label={s.url}>
                <Txt v="caption" tone="gold" style={{ textDecorationLine: 'underline' }}>
                  {s.url}
                </Txt>
              </Tap>
            ) : null}
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.lg, gap: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
});
