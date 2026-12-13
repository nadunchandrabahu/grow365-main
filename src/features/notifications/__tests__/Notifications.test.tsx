import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { Linking, Platform } from 'react-native';

import * as dates from '@/lib/dates';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// Task 5.3 (R9): Profile → Notifications, the reminder on the phone, the one-time offer on Home,
// what a tapped notification opens, and sign-out. Env, the Supabase client and expo-notifications
// (a stateful stand-in, jest.setup.js) are the boundaries; screens, hooks and rules are real.
jest.mock('@/lib/env', () => ({
  ...jest.requireActual('@/lib/env'),
  getEnv: jest.fn(),
  requireEnv: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({
  ...jest.requireActual('@/lib/supabase'),
  getSupabase: jest.fn(),
}));

const VALID_ENV: EnvResult = {
  ok: true,
  env: {
    supabaseUrl: 'http://10.0.2.2:54321',
    supabasePublishableKey: 'sb_publishable_test',
    appEnv: 'local',
    googleWebClientId: null,
    googleIosClientId: null,
    sentryDsn: null,
  },
};

const USER_ID = fakeSession().user.id;
const OFFLINE = { message: 'TypeError: Network request failed', code: '' };
const TODAY_ID = '00000000-0000-4000-8000-000000000002';
const GROUP_ID = '00000000-0000-4000-8000-000000000099';

type NotificationsMock = typeof Notifications & {
  __mock: {
    setPermission: (permission: string, canAskAgain?: boolean) => void;
    answerPromptWith: (answer: string) => void;
    scheduled: () => { identifier: string; trigger: Record<string, unknown> }[];
    tap: (data: unknown, options?: { launched?: boolean }) => void;
  };
};
const phone = (Notifications as NotificationsMock).__mock;

let fake: ReturnType<typeof createFakeSupabase>;

function prefsUpserts() {
  return fake.upserts.mock.calls
    .map(([call]) => call)
    .filter((c) => c.table === 'notification_prefs')
    .map((c) => c.row);
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  jest.spyOn(dates, 'now').mockReturnValue(new Date('2026-11-28T20:30:00Z'));
  jest.spyOn(dates, 'deviceTimeZone').mockReturnValue('Australia/Sydney');
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  fake.rpcResults.home_studies = {
    data: [
      {
        id: TODAY_ID,
        study_date: '2026-11-29',
        relative_day: 0,
        title: 'Walking in the Light',
        cover_path: null,
        express_url: 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh',
        scripture_ref: '1 John 1:5-10',
      },
    ],
    error: null,
  };
  fake.rpcResults.get_study = {
    data: [
      {
        id: TODAY_ID,
        study_date: '2026-11-29',
        title: 'Walking in the Light',
        cover_path: null,
        express_url: 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh',
        scripture_ref: '1 John 1:5-10',
        reader_mode: 'page',
      },
    ],
    error: null,
  };
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

afterEach(() => jest.restoreAllMocks());

async function openSettings() {
  await renderRouter(APP_ROUTES, { initialUrl: '/profile/notifications' });
  return await screen.findByRole('switch', { name: 'Daily reminder' });
}

describe('Profile → Notifications (R9)', () => {
  it('opens from Profile, whose row says the reminder is off', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    const row = await screen.findByRole('link', { name: 'Notifications: Reminder off' });
    await fireEvent.press(row);
    expect(await screen.findByTestId('notifications-screen')).toBeOnTheScreen();
    expect(screen).toHavePathname('/profile/notifications');
  });

  it('starts from the R9 defaults: reminder off, group messages and questions on', async () => {
    const reminder = await openSettings();
    expect(reminder).not.toBeChecked();
    expect(screen.getByRole('switch', { name: 'New messages' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'New questions' })).toBeChecked();
    expect(screen.queryByTestId('notifications-reminder-time')).toBeNull();
  });

  it('never asks for permission at launch, only when the reminder is turned on', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await screen.findByTestId('home-screen');
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('turning the reminder on asks, saves it and schedules it for 7:00 every day', async () => {
    phone.answerPromptWith('granted');
    const reminder = await openSettings();
    await fireEvent.press(reminder);

    await waitFor(() =>
      expect(prefsUpserts()).toEqual([{ user_id: USER_ID, daily_reminder_enabled: true }]),
    );
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('switch', { name: 'Daily reminder' })).toBeChecked();
    // iOS (Jest's default platform): the compact clock sits in the row, set to 7:00.
    const clock = screen.getByTestId('notifications-reminder-time-picker');
    expect(dates.clockTimeOf(clock.props.value)).toEqual({ hour: 7, minute: 0 });
    await waitFor(() =>
      expect(phone.scheduled()).toEqual([
        expect.objectContaining({
          identifier: 'grow365-daily-reminder',
          trigger: expect.objectContaining({ type: 'daily', hour: 7, minute: 0 }),
        }),
      ]),
    );
    expect(fake.upserts.mock.calls[0][0].options).toEqual({ onConflict: 'user_id' });
  });

  it('when the person refuses, the reminder stays off and the phone settings are offered', async () => {
    phone.answerPromptWith('denied');
    const openSettingsSpy = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    const reminder = await openSettings();
    await fireEvent.press(reminder);

    expect(await screen.findByTestId('notifications-blocked')).toHaveTextContent(
      /turned off for Grow365 on this phone/,
    );
    expect(screen.getByRole('switch', { name: 'Daily reminder' })).not.toBeChecked();
    expect(prefsUpserts()).toEqual([]);
    expect(phone.scheduled()).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: 'Open phone settings' }));
    expect(openSettingsSpy).toHaveBeenCalled();
  });

  it('changes the time with the clock, then moves the reminder', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    phone.setPermission('granted');
    fake.prefsRow.current = {
      daily_reminder_enabled: true,
      daily_reminder_time: '07:00:00',
      group_messages: true,
      group_questions: true,
      group_prayer: true,
    };
    await openSettings();
    await fireEvent.press(await screen.findByRole('button', { name: /^Reminder time: 7:00/ }));
    const picker = screen.getByTestId('notifications-reminder-time-picker');
    expect(picker.props.mode).toBe('time');
    expect(dates.clockTimeOf(picker.props.value)).toEqual({ hour: 7, minute: 0 });

    const picked = new Date(2026, 10, 29, 6, 30);
    await act(async () => picker.props.onValueChange({ nativeEvent: {} }, picked));

    await waitFor(() =>
      expect(prefsUpserts()).toEqual([{ user_id: USER_ID, daily_reminder_time: '06:30' }]),
    );
    expect(await screen.findByRole('button', { name: /^Reminder time: 6:30/ })).toBeOnTheScreen();
    expect(screen.queryByTestId('notifications-reminder-time-picker')).toBeNull();
    await waitFor(() =>
      expect(phone.scheduled()[0]?.trigger).toMatchObject({ hour: 6, minute: 30 }),
    );
  });

  it('closing the clock without choosing changes nothing', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    phone.setPermission('granted');
    fake.prefsRow.current = {
      daily_reminder_enabled: true,
      daily_reminder_time: '07:00:00',
      group_messages: true,
      group_questions: true,
      group_prayer: true,
    };
    await openSettings();
    await fireEvent.press(await screen.findByRole('button', { name: /^Reminder time: 7:00/ }));
    await act(async () =>
      screen.getByTestId('notifications-reminder-time-picker').props.onDismiss(),
    );
    expect(screen.queryByTestId('notifications-reminder-time-picker')).toBeNull();
    expect(prefsUpserts()).toEqual([]);
  });

  it('on iOS the system’s compact time button sits in the row', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    phone.setPermission('granted');
    fake.prefsRow.current = {
      daily_reminder_enabled: true,
      daily_reminder_time: '07:00:00',
      group_messages: true,
      group_questions: true,
      group_prayer: true,
    };
    await openSettings();
    const picker = await screen.findByTestId('notifications-reminder-time-picker');
    expect(picker.props).toMatchObject({ mode: 'time', display: 'compact' });
    await act(async () =>
      picker.props.onValueChange({ nativeEvent: {} }, new Date(2026, 10, 29, 5, 50)),
    );
    await waitFor(() =>
      expect(prefsUpserts()).toEqual([{ user_id: USER_ID, daily_reminder_time: '05:50' }]),
    );
  });

  it('turning the reminder off saves that and removes it from the phone', async () => {
    phone.setPermission('granted');
    fake.prefsRow.current = {
      daily_reminder_enabled: true,
      daily_reminder_time: '21:15:00',
      group_messages: true,
      group_questions: true,
      group_prayer: true,
    };
    const reminder = await openSettings();
    await waitFor(() => expect(phone.scheduled()).toHaveLength(1));
    await fireEvent.press(reminder);
    await waitFor(() =>
      expect(prefsUpserts()).toEqual([{ user_id: USER_ID, daily_reminder_enabled: false }]),
    );
    await waitFor(() => expect(phone.scheduled()).toEqual([]));
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('saves the group toggles one at a time', async () => {
    await openSettings();
    await fireEvent.press(screen.getByRole('switch', { name: 'New messages' }));
    await fireEvent.press(screen.getByRole('switch', { name: 'New questions' }));
    await fireEvent.press(screen.getByRole('switch', { name: 'New prayer requests' }));
    // 6.1f: "I did it" shares.
    expect(screen.getByRole('switch', { name: '“I did it”' })).toBeChecked();
    await fireEvent.press(screen.getByRole('switch', { name: '“I did it”' }));
    await waitFor(() =>
      expect(prefsUpserts()).toEqual([
        { user_id: USER_ID, group_messages: false },
        { user_id: USER_ID, group_questions: false },
        { user_id: USER_ID, group_prayer: false },
        { user_id: USER_ID, group_practice: false },
      ]),
    );
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'New messages' })).not.toBeChecked(),
    );
    expect(screen.getByRole('switch', { name: 'New questions' })).not.toBeChecked();
    expect(screen.getByRole('switch', { name: 'New prayer requests' })).not.toBeChecked();
    expect(screen.getByRole('switch', { name: '“I did it”' })).not.toBeChecked();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('puts a switch back and says why when the save fails offline', async () => {
    fake.upsertResults.notification_prefs = () => ({ data: null, error: OFFLINE });
    await openSettings();
    await fireEvent.press(screen.getByRole('switch', { name: 'New messages' }));
    expect(await screen.findByTestId('notifications-save-error')).toHaveTextContent(
      'You’re offline, so that change wasn’t saved. Connect, then try again.',
    );
    await waitFor(() => expect(screen.getByRole('switch', { name: 'New messages' })).toBeChecked());
  });

  it('says when the settings can’t load offline, and tries again', async () => {
    fake.selectResults.notification_prefs = { data: null, error: OFFLINE };
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/notifications' });
    expect(await screen.findByTestId('notifications-error')).toHaveTextContent(
      /You’re offline, so your notification settings can’t load/,
    );
    fake.selectResults.notification_prefs = { data: [], error: null };
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('switch', { name: 'Daily reminder' })).toBeOnTheScreen();
  });

  it('shows the blocked notice when notifications are off in the phone’s settings', async () => {
    phone.setPermission('denied', false);
    await openSettings();
    expect(await screen.findByTestId('notifications-blocked')).toBeOnTheScreen();
  });
});

describe('the reminder on this phone', () => {
  it('is scheduled from the account’s settings after sign-in (a second phone)', async () => {
    phone.setPermission('granted');
    fake.prefsRow.current = {
      daily_reminder_enabled: true,
      daily_reminder_time: '06:45:00',
      group_messages: true,
      group_questions: true,
      group_prayer: true,
    };
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await waitFor(() =>
      expect(phone.scheduled()[0]?.trigger).toMatchObject({ type: 'daily', hour: 6, minute: 45 }),
    );
    expect(
      await screen.findByRole('link', { name: /^Notifications: Reminder 6:45/i, hidden: true }),
    ).toBeTruthy();
  });

  it('isn’t scheduled on a phone that doesn’t allow notifications, and nothing is asked', async () => {
    phone.setPermission('undetermined');
    fake.prefsRow.current = {
      daily_reminder_enabled: true,
      daily_reminder_time: '06:45:00',
      group_messages: true,
      group_questions: true,
      group_prayer: true,
    };
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await screen.findByTestId('home-screen');
    await waitFor(() => expect(fake.selects).toHaveBeenCalled());
    expect(phone.scheduled()).toEqual([]);
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('is removed when the person signs out', async () => {
    phone.setPermission('granted');
    fake.prefsRow.current = {
      daily_reminder_enabled: true,
      daily_reminder_time: '06:45:00',
      group_messages: true,
      group_questions: true,
      group_prayer: true,
    };
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    await waitFor(() => expect(phone.scheduled()).toHaveLength(1));
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(phone.scheduled()).toEqual([]));
  });
});

describe('the one-time offer on Home (R9: after the first finished study)', () => {
  const offerKey = `grow365-reminder-offer-${USER_ID}`;

  it('isn’t shown before a study is finished', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await screen.findByText('Walking in the Light');
    expect(screen.queryByTestId('reminder-offer')).toBeNull();
  });

  it('turns the reminder on when accepted, and doesn’t come back', async () => {
    await AsyncStorage.setItem(offerKey, 'due');
    phone.answerPromptWith('granted');
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    const offer = await screen.findByTestId('reminder-offer');
    expect(offer).toHaveTextContent(/Get a reminder at 7:00\s?am each day/i);
    await fireEvent.press(within(offer).getByRole('button', { name: 'Turn on reminder' }));

    await waitFor(() =>
      expect(prefsUpserts()).toEqual([{ user_id: USER_ID, daily_reminder_enabled: true }]),
    );
    await waitFor(() => expect(screen.queryByTestId('reminder-offer')).toBeNull());
    expect(await AsyncStorage.getItem(offerKey)).toBe('done');
    await waitFor(() => expect(phone.scheduled()).toHaveLength(1));
  });

  it('goes away for good with Not now, without asking anything', async () => {
    await AsyncStorage.setItem(offerKey, 'due');
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(screen.queryByTestId('reminder-offer')).toBeNull());
    expect(await AsyncStorage.getItem(offerKey)).toBe('done');
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(prefsUpserts()).toEqual([]);
  });

  it('closes without saving when the person refuses the system prompt', async () => {
    await AsyncStorage.setItem(offerKey, 'due');
    phone.answerPromptWith('denied');
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Turn on reminder' }));
    await waitFor(() => expect(screen.queryByTestId('reminder-offer')).toBeNull());
    expect(prefsUpserts()).toEqual([]);
  });

  it('isn’t shown when the reminder is already on', async () => {
    await AsyncStorage.setItem(offerKey, 'due');
    fake.prefsRow.current = {
      daily_reminder_enabled: true,
      daily_reminder_time: '07:00:00',
      group_messages: true,
      group_questions: true,
      group_prayer: true,
    };
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await screen.findByText('Walking in the Light');
    expect(screen.queryByTestId('reminder-offer')).toBeNull();
  });
});

describe('tapping a notification (R9)', () => {
  it('the reminder opens today’s study', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await screen.findByTestId('home-screen');
    await act(async () => phone.tap({ kind: 'daily-reminder' }));
    await waitFor(() => expect(screen).toHavePathname(`/study/${TODAY_ID}`));
  });

  it('the reminder that started the app opens today’s study too', async () => {
    phone.tap({ kind: 'daily-reminder' }, { launched: true });
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await waitFor(() => expect(screen).toHavePathname(`/study/${TODAY_ID}`));
    expect(Notifications.clearLastNotificationResponse).toHaveBeenCalled();
  });

  it('opens Home when there’s no study today', async () => {
    fake.rpcResults.home_studies = { data: [], error: null };
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    await screen.findByTestId('profile-screen');
    await act(async () => phone.tap({ kind: 'daily-reminder' }));
    await waitFor(() => expect(screen).toHavePathname('/'));
  });

  it('a group notification opens its group (for task 5.4)', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await screen.findByTestId('home-screen');
    await act(async () => phone.tap({ kind: 'group-post', groupId: GROUP_ID }));
    await waitFor(() => expect(screen).toHavePathname(`/groups/${GROUP_ID}`));
  });

  it('a prayer-request notification opens its group on the Prayer tab', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await screen.findByTestId('home-screen');
    await act(async () => phone.tap({ kind: 'group-post', groupId: GROUP_ID, tab: 'prayer' }));
    await waitFor(() => expect(screen).toHavePathname(`/groups/${GROUP_ID}`));
    expect(screen).toHaveSearchParams({ id: GROUP_ID, tab: 'prayer' });
  });

  it('ignores anything it doesn’t recognise', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    await screen.findByTestId('profile-screen');
    await act(async () => phone.tap({ kind: 'url', url: 'https://evil.example' }));
    expect(screen).toHavePathname('/profile');
  });
});
