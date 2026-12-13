import * as Linking from 'expo-linking';
import React, { useState } from 'react';
import { Switch, View } from 'react-native';
import { Button, Chip, Group, Header, ListRow, Screen, Txt, toast } from '../../components';
import { useT } from '../../i18n';
import { cancelDaily, requestPermission, scheduleDaily } from '../../services/notifications';
import { usePrefs } from '../../store/prefs';
import { space, useTheme } from '../../theme';

const TIMES: [number, number][] = [
  [5, 30],
  [6, 0],
  [7, 0],
  [8, 0],
  [12, 0],
  [18, 0],
  [20, 30],
  [21, 30],
];

function label(h: number, m: number) {
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function NotificationSettings() {
  const { c } = useTheme();
  const t = useT();
  const reminders = usePrefs((s) => s.reminders);
  const set = usePrefs((s) => s.set);
  const [blocked, setBlocked] = useState(false);

  const enable = async (on: boolean) => {
    if (!on) {
      await cancelDaily();
      set({ reminders: { ...reminders, enabled: false } });
      return;
    }
    const res = await requestPermission();
    if (res !== 'granted') {
      setBlocked(true);
      return;
    }
    setBlocked(false);
    await scheduleDaily(reminders.hour, reminders.minute);
    set({ reminders: { ...reminders, enabled: true } });
    toast(t('common.saved'), 'check');
  };

  const pick = async (h: number, m: number) => {
    set({ reminders: { ...reminders, hour: h, minute: m } });
    if (reminders.enabled) await scheduleDaily(h, m);
  };

  return (
    <Screen scroll>
      <Header title={t('set.notifications')} />
      <View style={{ gap: space.xl, marginTop: space.sm }}>
        <Group>
          <ListRow
            icon="sun"
            title={t('set.reminder')}
            subtitle={t('set.reminderBody')}
            right={<Switch value={reminders.enabled} onValueChange={(v) => void enable(v)} trackColor={{ true: c.gold, false: c.line }} thumbColor={c.surface} accessibilityLabel={t('set.reminder')} />}
          />
        </Group>
        {blocked ? (
          <View style={{ gap: space.sm }}>
            <Txt v="body" tone="danger">
              {t('set.reminderDenied')}
            </Txt>
            <Button title={t('set.openSettings')} kind="secondary" compact onPress={() => void Linking.openSettings()} />
          </View>
        ) : null}
        <View style={{ gap: space.sm, opacity: reminders.enabled ? 1 : 0.5 }}>
          <Txt v="overline" tone="muted">
            {t('set.reminderTime')}
          </Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {TIMES.map(([h, m]) => (
              <Chip key={`${h}:${m}`} label={label(h, m)} active={reminders.hour === h && reminders.minute === m} onPress={() => void pick(h, m)} />
            ))}
          </View>
        </View>
      </View>
    </Screen>
  );
}
