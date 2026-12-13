import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { getVerse } from '../content';
import { verseOfTheDay } from '../content/daily';

const CHANNEL = 'daily-wisdom';
const DAILY_ID = 'gitazen-daily-wisdom';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Daily wisdom',
    description: 'One verse a day, at the time you choose.',
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 120],
    lightColor: '#C9A45C',
  });
}

export type PermissionResult = 'granted' | 'denied' | 'blocked';

export async function requestPermission(): Promise<PermissionResult> {
  await ensureChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return 'granted';
  if (!current.canAskAgain) return 'blocked';
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted ? 'granted' : asked.canAskAgain ? 'denied' : 'blocked';
}

/**
 * Schedules the single daily reminder. The verse shown is today's verse at the time of
 * scheduling; the app refreshes the schedule each time it opens, so it stays current.
 */
export async function scheduleDaily(hour: number, minute: number): Promise<void> {
  await ensureChannel();
  await Notifications.cancelScheduledNotificationAsync(DAILY_ID).catch(() => undefined);
  const tomorrow = new Date(Date.now() + 86_400_000);
  const id = verseOfTheDay(tomorrow);
  const verse = getVerse(id);
  const body = verse ? verse.t.siva : 'Open Gitazen for today’s verse.';
  await Notifications.scheduleNotificationAsync({
    identifier: DAILY_ID,
    content: {
      title: `Today’s wisdom · ${id}`,
      body: body.length > 160 ? `${body.slice(0, 157)}…` : body,
      data: { url: `gitazen://verse/${id}` },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: CHANNEL },
  });
}

export async function cancelDaily(): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(DAILY_ID).catch(() => undefined);
}
