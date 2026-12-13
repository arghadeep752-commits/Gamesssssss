import Slider from '@react-native-community/slider';
import React from 'react';
import { Switch, View } from 'react-native';
import { Group, Header, ListRow, Screen, Segmented, Txt } from '../../components';
import { useT } from '../../i18n';
import { usePrefs, type MotionPref, type Translator } from '../../store/prefs';
import { space, useTheme } from '../../theme';

export default function ReadingSettings() {
  const { c } = useTheme();
  const t = useT();
  const prefs = usePrefs();
  const toggle = (value: boolean, onChange: (v: boolean) => void, label: string) => (
    <Switch value={value} onValueChange={onChange} trackColor={{ true: c.gold, false: c.line }} thumbColor={c.surface} accessibilityLabel={label} />
  );
  return (
    <Screen scroll>
      <Header title={t('set.reading')} />
      <View style={{ gap: space.xl, marginTop: space.sm }}>
        <View style={{ gap: space.sm }}>
          <Txt v="overline" tone="muted">
            {t('set.translator')}
          </Txt>
          <Segmented<Translator>
            value={prefs.translator}
            onChange={(v) => prefs.set({ translator: v })}
            options={[
              { value: 'siva', label: 'Swami Sivananda' },
              { value: 'purohit', label: 'Shri Purohit Swami' },
            ]}
          />
        </View>
        <Group>
          <ListRow title={t('set.showTranslit')} right={toggle(prefs.showTransliteration, (v) => prefs.set({ showTransliteration: v }), t('set.showTranslit'))} />
          <ListRow title={t('set.showWords')} right={toggle(prefs.showWordMeanings, (v) => prefs.set({ showWordMeanings: v }), t('set.showWords'))} />
          <ListRow title={t('set.showCommentary')} right={toggle(prefs.showCommentary, (v) => prefs.set({ showCommentary: v }), t('set.showCommentary'))} />
          <ListRow title={t('verse.focus')} right={toggle(prefs.focusMode, (v) => prefs.set({ focusMode: v }), t('verse.focus'))} />
        </Group>
        <View style={{ gap: space.xs }}>
          <Txt v="overline" tone="muted">{`${t('verse.textSize')} · ${Math.round(prefs.fontScale * 100)}%`}</Txt>
          <Slider minimumValue={0.85} maximumValue={1.5} step={0.05} value={prefs.fontScale} onValueChange={(v) => prefs.set({ fontScale: v })} minimumTrackTintColor={c.gold} maximumTrackTintColor={c.line} thumbTintColor={c.gold} accessibilityLabel={t('verse.textSize')} />
          <Txt v="sanskrit" reading center>
            कर्मण्येवाधिकारस्ते मा फलेषु कदाचन ।
          </Txt>
          <Txt v="reading" reading center>
            Thy right is to work only, but never with its fruits.
          </Txt>
        </View>
        <View style={{ gap: space.xs }}>
          <Txt v="overline" tone="muted">
            {t('verse.lineSpacing')}
          </Txt>
          <Slider minimumValue={0.9} maximumValue={1.4} step={0.05} value={prefs.lineSpacing} onValueChange={(v) => prefs.set({ lineSpacing: v })} minimumTrackTintColor={c.gold} maximumTrackTintColor={c.line} thumbTintColor={c.gold} accessibilityLabel={t('verse.lineSpacing')} />
        </View>
        <View style={{ gap: space.sm }}>
          <Txt v="overline" tone="muted">
            {t('set.motion')}
          </Txt>
          <Segmented<MotionPref>
            value={prefs.motion}
            onChange={(v) => prefs.set({ motion: v })}
            options={[
              { value: 'system', label: t('set.motionSystem') },
              { value: 'reduce', label: t('set.motionReduce') },
              { value: 'full', label: t('set.motionFull') },
            ]}
          />
        </View>
      </View>
    </Screen>
  );
}
