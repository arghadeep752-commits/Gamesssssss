import React from 'react';
import { Switch, View } from 'react-native';
import { Chip, Group, Header, ListRow, Screen, Txt } from '../../components';
import { useT } from '../../i18n';
import { playback } from '../../services/player';
import { usePrefs } from '../../store/prefs';
import { space, useTheme } from '../../theme';

const RATES = [0.75, 0.9, 1, 1.25, 1.5];

export default function AudioSettings() {
  const { c } = useTheme();
  const t = useT();
  const prefs = usePrefs();
  return (
    <Screen scroll>
      <Header title={t('set.audio')} />
      <View style={{ gap: space.xl, marginTop: space.sm }}>
        <View style={{ gap: space.sm }}>
          <Txt v="overline" tone="muted">
            {t('set.audioRate')}
          </Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {RATES.map((r) => (
              <Chip key={r} label={`${r}×`} active={prefs.audioRate === r} onPress={() => playback.setRate(r)} />
            ))}
          </View>
        </View>
        <Group>
          <ListRow
            title={t('set.autoAdvance')}
            right={<Switch value={prefs.autoAdvance} onValueChange={(v) => prefs.set({ autoAdvance: v })} trackColor={{ true: c.gold, false: c.line }} thumbColor={c.surface} accessibilityLabel={t('set.autoAdvance')} />}
          />
          <ListRow
            title={t('set.aiVoice')}
            subtitle={t('set.aiVoiceBody')}
            right={<Switch value={prefs.aiVoice} onValueChange={(v) => prefs.set({ aiVoice: v })} trackColor={{ true: c.gold, false: c.line }} thumbColor={c.surface} accessibilityLabel={t('set.aiVoice')} />}
          />
        </Group>
        <Txt v="caption" tone="muted">
          {t('listen.sourceNote')}
        </Txt>
        <Txt v="caption" tone="muted">
          {t('exp.narrationNote')}
        </Txt>
      </View>
    </Screen>
  );
}
