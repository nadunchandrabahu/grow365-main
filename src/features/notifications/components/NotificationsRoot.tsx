import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { fetchHomePages, homeKeys } from '@/features/home/api/homeStudies';
import { useNotificationPrefs } from '@/features/notifications/api/prefs';
import { notificationTarget } from '@/features/notifications/lib/notificationTarget';
import { registerThisPhone } from '@/features/notifications/lib/pushToken';
import { safetyKeys } from '@/features/safety/api/safety';
import {
  cancelDailyReminder,
  ensureNotificationChannels,
  onNotificationsAllowed,
  syncDailyReminder,
} from '@/features/notifications/lib/reminder';

// While the app is open, show our notifications as a banner too (no sound, no badge).
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/**
 * App-wide notification wiring (R9; task 5.3), mounted once under the router.
 * - Creates the Android channels (no prompt: that waits for the person, R9).
 * - Signed in: keeps the daily reminder matching the saved settings (and the phone's permission,
 *   checked again whenever the app comes back to the front), and opens what a tapped
 *   notification is about.
 * - Signed out: removes the reminder, so nobody is reminded on a phone they've left.
 */
export function NotificationsRoot({ signedIn }: { signedIn: boolean }) {
  useEffect(() => {
    void ensureNotificationChannels().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!signedIn) void cancelDailyReminder();
  }, [signedIn]);

  if (!signedIn) return null;
  return (
    <>
      <ReminderSync />
      <PushRegistration />
      <NotificationTaps />
    </>
  );
}

/**
 * Group pushes (task 5.4): registers this phone's push token with the account when the app opens,
 * when it comes back to the front (notifications may have been allowed in the phone's settings),
 * the moment the person allows notifications in the app, and if the push service issues a new
 * token. It never asks for permission itself.
 *
 * Fetching the token makes expo-notifications report the device's token to the token listener
 * too, every time. Only a token different from the last one reported is a renewal: taking every
 * report as one fetched again for ever, about 10 registrations a second while the app was open
 * (found on cloud dev, 2026-12-15; Push.test.tsx).
 */
function PushRegistration() {
  const { client } = useAuth();
  useEffect(() => {
    const register = (token?: string) => void registerThisPhone(client, token);
    let lastDeviceToken: string | null = null;
    register();
    const allowed = onNotificationsAllowed(() => register());
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') register();
    });
    const renewed = Notifications.addPushTokenListener((token) => {
      const value = typeof token.data === 'string' ? token.data : JSON.stringify(token.data);
      const known = lastDeviceToken;
      lastDeviceToken = value;
      // The first report is the token this opening just registered; a repeat is no change.
      if (known !== null && known !== value) register();
    });
    return () => {
      allowed();
      appState.remove();
      renewed.remove();
    };
  }, [client]);
  return null;
}

function ReminderSync() {
  const prefs = useNotificationPrefs();
  const enabled = prefs.data?.reminderEnabled;
  const hour = prefs.data?.reminderTime.hour;
  const minute = prefs.data?.reminderTime.minute;

  const sync = useCallback(() => {
    // Until the settings load (or while offline) the phone keeps whatever it has.
    if (enabled === undefined || hour === undefined || minute === undefined) return;
    void syncDailyReminder({ enabled, time: { hour, minute } }).catch(() => undefined);
  }, [enabled, hour, minute]);

  useEffect(sync, [sync]);

  useEffect(() => {
    // Notifications may have been turned on or off in the phone's settings meanwhile.
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') sync();
    });
    return () => subscription.remove();
  }, [sync]);

  return null;
}

/**
 * R9: the reminder opens today's study (Home if there's none today, or offline); a group
 * notification (task 5.4) opens its group. Also handles the tap that started the app.
 */
function NotificationTaps() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { client, session } = useAuth();
  const userId = session?.user.id ?? 'signed-out';
  const handled = useRef(new Set<string>());

  const open = useCallback(
    async (response: Notifications.NotificationResponse) => {
      const key = `${response.notification.request.identifier}:${response.notification.date}`;
      if (handled.current.has(key)) return;
      handled.current.add(key);
      Notifications.clearLastNotificationResponse();

      const target = notificationTarget(response.notification.request.content.data);
      if (target === null) return;
      if (target.kind === 'report-decided') {
        void queryClient.invalidateQueries({ queryKey: safetyKeys.all });
        router.push('/profile/reports');
        return;
      }
      if (target.kind === 'group-post') {
        router.push({
          pathname: '/groups/[id]',
          params: target.tab ? { id: target.groupId, tab: target.tab } : { id: target.groupId },
        });
        return;
      }
      try {
        const pages = await queryClient.fetchQuery({
          queryKey: homeKeys.studies(userId),
          queryFn: () => fetchHomePages(client),
          staleTime: 60_000,
        });
        const today = pages.find((page) => page.relativeDay === 0)?.study;
        if (today) {
          router.push({ pathname: '/study/[id]', params: { id: today.id } });
          return;
        }
      } catch {
        // Offline or the server didn't answer: Home says why.
      }
      router.navigate('/');
    },
    [client, queryClient, router, userId],
  );

  useEffect(() => {
    const launched = Notifications.getLastNotificationResponse();
    if (launched) void open(launched);
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      void open(response);
    });
    return () => subscription.remove();
  }, [open]);

  return null;
}
