import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * The last streak each account was shown on this device, so growth that happened while the app was
 * closed (read a study, quit, reopen) still celebrates on Home. Just a count per user id: nothing
 * personal. A failed read or write only means one missed or extra celebration, so errors are
 * swallowed.
 */
const PREFIX = 'grow365-streak-seen-';

export function seenStreakKey(userId: string): string {
  return `${PREFIX}${userId}`;
}

export async function readSeenStreak(userId: string): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(seenStreakKey(userId));
    if (raw === null) return null;
    const value = Number(raw);
    return Number.isInteger(value) && value >= 0 ? value : null;
  } catch {
    return null;
  }
}

export async function writeSeenStreak(userId: string, value: number): Promise<void> {
  try {
    await AsyncStorage.setItem(seenStreakKey(userId), String(value));
  } catch {
    // Next launch may celebrate again; harmless.
  }
}
