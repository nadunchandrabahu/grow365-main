import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * The last "I did it" count each account was shown on this device (6.1h), so a share made while
 * Home was out of sight still bursts when Home comes back. Just a count per user id: nothing
 * personal. A failed read or write only means one missed or extra burst, so errors are swallowed.
 */
const PREFIX = 'grow365-practice-seen-';

export async function readSeenPractice(userId: string): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(`${PREFIX}${userId}`);
    if (raw === null) return null;
    const value = Number(raw);
    return Number.isInteger(value) && value >= 0 ? value : null;
  } catch {
    return null;
  }
}

export async function writeSeenPractice(userId: string, value: number): Promise<void> {
  try {
    await AsyncStorage.setItem(`${PREFIX}${userId}`, String(value));
  } catch {
    // Next launch may burst again; harmless.
  }
}
