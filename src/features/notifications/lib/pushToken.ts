import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { notificationPermission } from '@/features/notifications/lib/reminder';
import type { AppSupabaseClient } from '@/lib/supabase';

/**
 * This phone's Expo push token (R9; task 5.4). Group pushes go to every phone a person has
 * registered. Registering never asks for permission by itself: it happens only once the person
 * has allowed notifications (turning on the reminder, Home's offer, or the first-group card), and
 * only on a real phone (simulators and emulators have no push service of their own).
 *
 * The token is kept on this phone so sign-out can remove it from the account, even after a
 * restart. It's never logged.
 */
const TOKEN_KEY = 'grow365-push-token';

export type RegisterOutcome = 'registered' | 'not-a-phone' | 'not-allowed' | 'failed';

function projectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined;
  const id = extra?.eas?.projectId;
  return typeof id === 'string' && id.length > 0 ? id : null;
}

async function currentToken(): Promise<string | null> {
  const id = projectId();
  if (id === null) return null;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId: id });
  return typeof data === 'string' ? data : null;
}

/** Saves this phone's token to the signed-in account. Safe to call often. */
export async function registerThisPhone(
  client: AppSupabaseClient,
  token?: string,
): Promise<RegisterOutcome> {
  if (!Device.isDevice) return 'not-a-phone';
  if ((await notificationPermission()) !== 'granted') return 'not-allowed';
  try {
    const value = token ?? (await currentToken());
    if (value === null) return 'failed';
    const { error } = await client.rpc('register_push_token', {
      p_token: value,
      p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
    });
    if (error) return 'failed';
    await AsyncStorage.setItem(TOKEN_KEY, value).catch(() => undefined);
    return 'registered';
  } catch {
    // No push service on this build (e.g. Firebase not set up yet), or offline: try next time.
    return 'failed';
  }
}

/**
 * Removes this phone's token from the account (before sign-out), so the next person on this phone
 * isn't sent the last one's group pushes. Best effort: account deletion removes tokens anyway.
 */
export async function unregisterThisPhone(client: AppSupabaseClient): Promise<void> {
  let token: string | null = null;
  try {
    token = await AsyncStorage.getItem(TOKEN_KEY);
  } catch {
    token = null;
  }
  if (token === null) return;
  try {
    const { error } = await client.from('push_tokens').delete().eq('expo_token', token);
    // Kept on the phone when the server didn't take it, so a later sign-out (or the next person's
    // registration, which moves the token) can still clear it.
    if (error) return;
  } catch {
    return;
  }
  await AsyncStorage.removeItem(TOKEN_KEY).catch(() => undefined);
}
