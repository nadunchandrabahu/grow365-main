import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * The one-time reminder offer (R9; task 5.3): after a person's first finished study, Home offers
 * the daily reminder once. Kept on this phone per account: `due` once a study is finished, `done`
 * once they've answered (or turned the reminder on themselves). Storage failures only mean the
 * offer doesn't show, never an error.
 */
export type ReminderOffer = 'due' | 'done' | null;

const key = (userId: string) => `grow365-reminder-offer-${userId}`;

export async function readReminderOffer(userId: string): Promise<ReminderOffer> {
  try {
    const value = await AsyncStorage.getItem(key(userId));
    return value === 'due' || value === 'done' ? value : null;
  } catch {
    return null;
  }
}

/** A study was finished: offer the reminder, unless it was already offered. */
export async function markReminderOfferDue(userId: string): Promise<ReminderOffer> {
  const current = await readReminderOffer(userId);
  if (current !== null) return current;
  try {
    await AsyncStorage.setItem(key(userId), 'due');
    return 'due';
  } catch {
    return null;
  }
}

/** Answered (either way): never offer again on this phone for this account. */
export async function closeReminderOffer(userId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(key(userId), 'done');
  } catch {
    // Worst case the offer shows once more.
  }
}
