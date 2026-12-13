import Constants from 'expo-constants';
import React from 'react';
import { View } from 'react-native';
import { Emblem, Header, Mandala, OrnamentRule, Screen, Txt } from '../../components';
import { useT } from '../../i18n';
import { space } from '../../theme';

export default function About() {
  const t = useT();
  const version = Constants.expoConfig?.version ?? '1.0.0';
  return (
    <Screen scroll>
      <Header title={t('set.about')} />
      <View style={{ alignItems: 'center', marginTop: space.lg }}>
        <View style={{ position: 'absolute', top: -40 }}>
          <Mandala size={260} opacity={0.1} />
        </View>
        <Emblem size={110} />
        <Txt v="display" center style={{ marginTop: space.md }}>
          Gitazen
        </Txt>
        <Txt v="overline" tone="gold" center>
          The eternal wisdom, in your pocket
        </Txt>
        <Txt v="caption" tone="muted" center style={{ marginTop: 4 }}>
          {t('set.version', { v: version })}
        </Txt>
      </View>
      <OrnamentRule />
      <Txt v="reading" style={{ marginTop: space.md }}>
        Gitazen brings the complete Shrimad Bhagavad Gita — all eighteen chapters and seven hundred verses — to your phone, in the original Sanskrit with transliteration, word-by-word meanings and published translations. You can listen to every verse, learn each chapter through short illustrated lessons, and keep your own library of bookmarks, collections and notes.
      </Txt>
      <Txt v="reading" style={{ marginTop: space.md }}>
        The scripture is never generated or rewritten. Every text names its source, and our own notes are always marked as such. Reading works fully offline, with no ads and no tracking.
      </Txt>
      <Txt v="sanskrit" center style={{ marginTop: space.xl }}>
        सर्वधर्मान्परित्यज्य मामेकं शरणं व्रज ।
      </Txt>
      <Txt v="translit" tone="muted" center>
        sarvadharmānparityajya māmekaṃ śaraṇaṃ vraja · 18.66
      </Txt>
    </Screen>
  );
}
