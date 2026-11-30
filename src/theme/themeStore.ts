import AsyncStorage from '@react-native-async-storage/async-storage';

import { THEME_PREFERENCES, type ThemePreference } from './themes';

/**
 * The theme choice kept on this phone (R12; task 5.2), so the app opens in the right theme before
 * anyone signs in or the network answers. `profiles.theme` keeps it for the account; ThemeSync
 * reconciles the two after sign-in.
 *
 * A theme choice made while the save to the server failed (offline) is remembered per account as
 * "unsynced", so the next sign-in sends it instead of replacing it with the server's older value.
 *
 * Nothing personal is stored: a theme name, and the user id as part of a key. Read and write
 * failures fall back to the defaults (System, nothing unsynced).
 */

const PREFERENCE_KEY = 'grow365-theme';
const UNSYNCED_PREFIX = 'grow365-theme-unsynced-';

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === 'string' && (THEME_PREFERENCES as readonly string[]).includes(value);
}

export async function readThemePreference(): Promise<ThemePreference | null> {
  try {
    const raw = await AsyncStorage.getItem(PREFERENCE_KEY);
    return isThemePreference(raw) ? raw : null;
  } catch {
    return null;
  }
}

export async function writeThemePreference(preference: ThemePreference): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFERENCE_KEY, preference);
  } catch {
    // The choice still applies now; it just won't be remembered on this phone.
  }
}

export function unsyncedThemeKey(userId: string): string {
  return `${UNSYNCED_PREFIX}${userId}`;
}

export async function readUnsyncedTheme(userId: string): Promise<ThemePreference | null> {
  try {
    const raw = await AsyncStorage.getItem(unsyncedThemeKey(userId));
    return isThemePreference(raw) ? raw : null;
  } catch {
    return null;
  }
}

export async function writeUnsyncedTheme(
  userId: string,
  preference: ThemePreference | null,
): Promise<void> {
  try {
    if (preference === null) await AsyncStorage.removeItem(unsyncedThemeKey(userId));
    else await AsyncStorage.setItem(unsyncedThemeKey(userId), preference);
  } catch {
    // Worst case: the server's older theme wins at the next sign-in.
  }
}
