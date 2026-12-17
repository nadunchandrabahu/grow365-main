import * as Notifications from 'expo-notifications';
import { IosAuthorizationStatus } from 'expo-notifications';
import { Platform } from 'react-native';

import { notificationTarget } from '@/features/notifications/lib/notificationTarget';
import {
  CHANNELS,
  DAILY_REMINDER_ID,
  askForNotificationPermission,
  cancelDailyReminder,
  ensureNotificationChannels,
  scheduleDailyReminder,
  syncDailyReminder,
  toNotificationPermission,
} from '@/features/notifications/lib/reminder';

// Task 5.3 (R9): the daily reminder is a local notification. expo-notifications is the boundary
// (a stateful stand-in, src/test/notificationsMock.js); scheduling rules run as written.
type NotificationsMock = typeof Notifications & {
  __mock: {
    setPermission: (permission: string, canAskAgain?: boolean) => void;
    answerPromptWith: (answer: string) => void;
    scheduled: () => { identifier: string; content: Record<string, unknown>; trigger: unknown }[];
    channels: () => Record<string, { id: string; name: string }>;
  };
};
const mock = (Notifications as NotificationsMock).__mock;

describe('channels', () => {
  it('creates the reminder, messages, questions, prayer, “Did it”, report and moderator channels on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await ensureNotificationChannels();
    expect(Object.keys(mock.channels()).sort()).toEqual(
      [
        CHANNELS.reminder,
        CHANNELS.groupMessages,
        CHANNELS.groupQuestions,
        CHANNELS.groupPrayer,
        CHANNELS.groupPractice,
        CHANNELS.reportUpdates,
        CHANNELS.moderatorNotices,
      ].sort(),
    );
    expect(mock.channels()[CHANNELS.reminder].name).toBe('Daily reminder');
    // notify-group-post sends "I did it" pushes on this channel (6.1f).
    expect(CHANNELS.groupPractice).toBe('group-practice');
    expect(mock.channels()[CHANNELS.groupPractice].name).toBe('Group “Did it”');
    // 6.1ab: notify-group-post sends "A moderator reviewed your report" on this channel.
    expect(CHANNELS.reportUpdates).toBe('report-updates');
    expect(mock.channels()[CHANNELS.reportUpdates].name).toBe('Report updates');
    // 6.1ae: notify-group-post sends "A moderator removed your post" on this channel. Without it
    // Android wouldn't show that push at all.
    expect(CHANNELS.moderatorNotices).toBe('moderator-notices');
    expect(mock.channels()[CHANNELS.moderatorNotices].name).toBe('Moderator notices');
  });

  it('has nothing to create on iOS', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await ensureNotificationChannels();
    expect(Notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
  });
});

describe('permission (asked in context only, R9)', () => {
  it('asks once when undecided and reports the answer', async () => {
    mock.answerPromptWith('granted');
    await expect(askForNotificationPermission()).resolves.toBe('granted');
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('reports a refusal, and doesn’t ask again once the phone says it can’t', async () => {
    mock.answerPromptWith('denied');
    await expect(askForNotificationPermission()).resolves.toBe('denied');
    await expect(askForNotificationPermission()).resolves.toBe('denied');
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('doesn’t ask when notifications are already allowed', async () => {
    mock.setPermission('granted');
    await expect(askForNotificationPermission()).resolves.toBe('granted');
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('creates the Android channels before asking (Android 13 needs one for the prompt)', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await askForNotificationPermission();
    const channelOrder = jest.mocked(Notifications.setNotificationChannelAsync).mock
      .invocationCallOrder[0];
    const askOrder = jest.mocked(Notifications.requestPermissionsAsync).mock.invocationCallOrder[0];
    expect(channelOrder).toBeLessThan(askOrder);
  });

  it('counts iOS provisional delivery as allowed', () => {
    expect(
      toNotificationPermission({
        status: Notifications.PermissionStatus.UNDETERMINED,
        granted: false,
        canAskAgain: true,
        expires: 'never',
        ios: { status: IosAuthorizationStatus.PROVISIONAL },
      } as Notifications.NotificationPermissionsStatus),
    ).toBe('granted');
  });
});

describe('the daily reminder', () => {
  beforeEach(() => mock.setPermission('granted'));

  it('repeats every day at the chosen time on the reminder channel, opening today’s study', async () => {
    await scheduleDailyReminder({ hour: 6, minute: 30 });
    expect(mock.scheduled()).toEqual([
      {
        identifier: DAILY_REMINDER_ID,
        content: expect.objectContaining({
          title: 'Today’s study is ready',
          data: { kind: 'daily-reminder' },
        }),
        trigger: { type: 'daily', hour: 6, minute: 30, channelId: CHANNELS.reminder },
      },
    ]);
  });

  it('moves to a new time instead of adding a second reminder', async () => {
    await scheduleDailyReminder({ hour: 6, minute: 30 });
    await scheduleDailyReminder({ hour: 21, minute: 15 });
    expect(mock.scheduled()).toHaveLength(1);
    expect(mock.scheduled()[0].trigger).toMatchObject({ hour: 21, minute: 15 });
  });

  it('leaves an identical reminder alone', async () => {
    await scheduleDailyReminder({ hour: 7, minute: 0 });
    await scheduleDailyReminder({ hour: 7, minute: 0 });
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  });

  it('cancels cleanly, also when nothing is scheduled', async () => {
    await cancelDailyReminder();
    await scheduleDailyReminder({ hour: 7, minute: 0 });
    await cancelDailyReminder();
    expect(mock.scheduled()).toEqual([]);
  });
});

describe('matching the phone to the settings', () => {
  it('schedules when the reminder is on and notifications are allowed', async () => {
    mock.setPermission('granted');
    await expect(syncDailyReminder({ enabled: true, time: { hour: 8, minute: 5 } })).resolves.toBe(
      'scheduled',
    );
    expect(mock.scheduled()[0].trigger).toMatchObject({ hour: 8, minute: 5 });
  });

  it('removes the reminder when it’s turned off', async () => {
    mock.setPermission('granted');
    await scheduleDailyReminder({ hour: 8, minute: 5 });
    await expect(syncDailyReminder({ enabled: false, time: { hour: 8, minute: 5 } })).resolves.toBe(
      'off',
    );
    expect(mock.scheduled()).toEqual([]);
  });

  it('removes it, and never prompts, when this phone doesn’t allow notifications', async () => {
    mock.setPermission('granted');
    await scheduleDailyReminder({ hour: 8, minute: 5 });
    mock.setPermission('denied', false);
    await expect(syncDailyReminder({ enabled: true, time: { hour: 8, minute: 5 } })).resolves.toBe(
      'blocked',
    );
    expect(mock.scheduled()).toEqual([]);
    mock.setPermission('undetermined');
    await syncDailyReminder({ enabled: true, time: { hour: 8, minute: 5 } });
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });
});

describe('what a tapped notification opens', () => {
  it('reads our two kinds and nothing else', () => {
    const group = '00000000-0000-4000-8000-000000000001';
    expect(notificationTarget({ kind: 'daily-reminder' })).toEqual({ kind: 'daily-reminder' });
    expect(notificationTarget({ kind: 'group-post', groupId: group })).toEqual({
      kind: 'group-post',
      groupId: group,
    });
    for (const bad of [null, {}, { kind: 'group-post', groupId: 'not-a-uuid' }, { kind: 'url' }]) {
      expect(notificationTarget(bad)).toBeNull();
    }
  });

  it('opens the group on the push’s tab; an unknown tab still opens the group', () => {
    const group = '00000000-0000-4000-8000-000000000001';
    expect(notificationTarget({ kind: 'group-post', groupId: group, tab: 'prayer' })).toEqual({
      kind: 'group-post',
      groupId: group,
      tab: 'prayer',
    });
    expect(notificationTarget({ kind: 'group-post', groupId: group, tab: 'poll' })).toEqual({
      kind: 'group-post',
      groupId: group,
    });
  });
});
