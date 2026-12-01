import {
  DEFAULT_PREFS,
  toNotificationPrefs,
  toPrefsColumns,
} from '@/features/notifications/api/prefs';

// Task 5.3: notification_prefs rows ↔ the app's settings (R9).
describe('notification settings rows', () => {
  it('no row yet means the R9 defaults', () => {
    expect(toNotificationPrefs(null)).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS).toEqual({
      reminderEnabled: false,
      reminderTime: { hour: 7, minute: 0 },
      groupMessages: true,
      groupQuestions: true,
      groupPrayer: true,
    });
  });

  it('reads a saved row, with the time as a clock time', () => {
    expect(
      toNotificationPrefs({
        daily_reminder_enabled: true,
        daily_reminder_time: '21:15:00',
        group_messages: false,
        group_questions: true,
        group_prayer: false,
      }),
    ).toEqual({
      reminderEnabled: true,
      reminderTime: { hour: 21, minute: 15 },
      groupMessages: false,
      groupQuestions: true,
      groupPrayer: false,
    });
  });

  it('refuses a row of the wrong shape', () => {
    expect(() => toNotificationPrefs({ daily_reminder_enabled: 'yes' })).toThrow();
  });

  it('sends only what changed', () => {
    expect(toPrefsColumns({ reminderTime: { hour: 6, minute: 5 } })).toEqual({
      daily_reminder_time: '06:05',
    });
    expect(toPrefsColumns({ reminderEnabled: false, groupQuestions: false })).toEqual({
      daily_reminder_enabled: false,
      group_questions: false,
    });
    expect(toPrefsColumns({ groupPrayer: false })).toEqual({ group_prayer: false });
    expect(toPrefsColumns({})).toEqual({});
  });
});
