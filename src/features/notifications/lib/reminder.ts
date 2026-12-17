import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import { Platform } from 'react-native';

import type { ClockTime } from '@/lib/dates';

/**
 * The daily reminder (R9; task 5.3): one local notification that repeats every day at the
 * person's chosen time on the phone's clock. It's scheduled on the phone, so it works offline
 * and needs no server; `notification_prefs` only remembers the choice for other phones.
 */

/** The one reminder this app schedules; scheduling it again replaces it. */
export const DAILY_REMINDER_ID = 'grow365-daily-reminder';

/** Android notification channels (R9). People can silence each one in the phone's settings. */
export const CHANNELS = {
  reminder: 'daily-reminder',
  groupMessages: 'group-messages',
  groupQuestions: 'group-questions',
  groupPrayer: 'group-prayer',
  // 6.1f: "I did it" shares (notify-group-post's channel for kind 'practice').
  groupPractice: 'group-practice',
  // 6.1ab: a moderator decided on something the person reported (notify-group-post's report_ids).
  reportUpdates: 'report-updates',
  // 6.1ae: a moderator removed the person's post or reply, or their group's picture. Always sent
  // (no switch in the app); people can silence it here in the phone's settings.
  moderatorNotices: 'moderator-notices',
} as const;

const CHANNEL_SETTINGS = [
  {
    id: CHANNELS.reminder,
    name: 'Daily reminder',
    description: 'A reminder to read the day’s study, at the time you choose.',
    importance: AndroidImportance.DEFAULT,
  },
  {
    id: CHANNELS.groupMessages,
    name: 'Group messages',
    description: 'New messages in your groups.',
    importance: AndroidImportance.DEFAULT,
  },
  {
    id: CHANNELS.groupQuestions,
    name: 'Group questions',
    description: 'New questions in your groups.',
    importance: AndroidImportance.DEFAULT,
  },
  {
    id: CHANNELS.groupPrayer,
    name: 'Group prayer requests',
    description: 'New prayer requests in your groups.',
    importance: AndroidImportance.DEFAULT,
  },
  {
    id: CHANNELS.groupPractice,
    name: 'Group “Did it”',
    description: 'When someone in your groups shares how they put a study into practice.',
    importance: AndroidImportance.DEFAULT,
  },
  {
    id: CHANNELS.reportUpdates,
    name: 'Report updates',
    description: 'When a moderator decides on something you reported.',
    importance: AndroidImportance.DEFAULT,
  },
  {
    id: CHANNELS.moderatorNotices,
    name: 'Moderator notices',
    description: 'When a moderator removes your post or your group’s picture.',
    importance: AndroidImportance.DEFAULT,
  },
] as const;

export const REMINDER_CONTENT = {
  title: 'Today’s study is ready',
  body: 'Take a few minutes with it and keep your streak going.',
  data: { kind: 'daily-reminder' },
} as const;

/**
 * Creates the channels (Android; nothing to do on iOS). Android 13 shows the permission prompt
 * only once a channel exists, so this runs before any request.
 */
export async function ensureNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Promise.all(
    CHANNEL_SETTINGS.map(({ id, ...channel }) =>
      Notifications.setNotificationChannelAsync(id, channel),
    ),
  );
}

/**
 * `granted`: notifications may show. `undetermined`: the app may still ask. `denied`: only the
 * phone's settings can turn them on now.
 */
export type NotificationPermission = 'granted' | 'undetermined' | 'denied';

export function toNotificationPermission(
  response: Notifications.NotificationPermissionsStatus,
): NotificationPermission {
  if (response.granted) return 'granted';
  // iOS: provisional (quiet) delivery still shows the reminder in Notification Centre.
  if (response.ios?.status === IosAuthorizationStatus.PROVISIONAL) return 'granted';
  return response.canAskAgain ? 'undetermined' : 'denied';
}

export async function notificationPermission(): Promise<NotificationPermission> {
  return toNotificationPermission(await Notifications.getPermissionsAsync());
}

/**
 * Asks for permission in context (R9: when the person turns the reminder on, or accepts the
 * offer after their first finished study; never at launch). Doesn't ask again once refused.
 */
export async function askForNotificationPermission(): Promise<NotificationPermission> {
  await ensureNotificationChannels();
  const current = await notificationPermission();
  if (current !== 'undetermined') return current;
  const answer = toNotificationPermission(
    await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: false, allowSound: true },
    }),
  );
  if (answer === 'granted') grantedListeners.forEach((listener) => listener());
  return answer;
}

const grantedListeners = new Set<() => void>();

/**
 * Called whenever the person allows notifications from inside the app (task 5.4: the phone then
 * registers for group pushes at once). Returns the unsubscribe function.
 */
export function onNotificationsAllowed(listener: () => void): () => void {
  grantedListeners.add(listener);
  return () => {
    grantedListeners.delete(listener);
  };
}

/** Removes the reminder; fine when none is scheduled. */
export async function cancelDailyReminder(): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(DAILY_REMINDER_ID);
  } catch {
    // Nothing scheduled under that id.
  }
}

function sameDailyTrigger(trigger: unknown, time: ClockTime): boolean {
  if (typeof trigger !== 'object' || trigger === null) return false;
  const t = trigger as Record<string, unknown>;
  return t.type === 'daily' && t.hour === time.hour && t.minute === time.minute;
}

/** Schedules (or moves) the reminder to `time` every day, unless it's already there. */
export async function scheduleDailyReminder(time: ClockTime): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const existing = scheduled.find((request) => request.identifier === DAILY_REMINDER_ID);
  if (existing && sameDailyTrigger(existing.trigger, time)) return;
  await cancelDailyReminder();
  await Notifications.scheduleNotificationAsync({
    identifier: DAILY_REMINDER_ID,
    content: { ...REMINDER_CONTENT, data: { ...REMINDER_CONTENT.data } },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: time.hour,
      minute: time.minute,
      channelId: CHANNELS.reminder,
    },
  });
}

export type ReminderOutcome = 'scheduled' | 'off' | 'blocked';

/**
 * Makes the phone match the settings: the reminder is scheduled only when it's on and the phone
 * allows notifications. `blocked` means it's on in the account but notifications are off on this
 * phone (another phone may still remind them).
 */
export async function syncDailyReminder(settings: {
  enabled: boolean;
  time: ClockTime;
}): Promise<ReminderOutcome> {
  if (!settings.enabled) {
    await cancelDailyReminder();
    return 'off';
  }
  if ((await notificationPermission()) !== 'granted') {
    await cancelDailyReminder();
    return 'blocked';
  }
  await scheduleDailyReminder(settings.time);
  return 'scheduled';
}
