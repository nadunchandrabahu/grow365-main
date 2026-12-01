import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * One-time offers to turn notifications on (R9), kept on this phone per account:
 *   - `reminder` (task 5.3): after the first finished study, Home offers the daily reminder;
 *   - `group-push` (task 5.4): after joining or starting a first group, the group offers pushes
 *     for new posts.
 * `due` once the moment has come, `done` once the person has answered (either way). Storage
 * failures only mean the offer doesn't show, never an error.
 */
export type OfferKind = 'reminder' | 'group-push';
export type ReminderOffer = 'due' | 'done' | null;

const PREFIX: Record<OfferKind, string> = {
  reminder: 'grow365-reminder-offer',
  'group-push': 'grow365-group-push-offer',
};
const key = (kind: OfferKind, userId: string) => `${PREFIX[kind]}-${userId}`;

export async function readOffer(kind: OfferKind, userId: string): Promise<ReminderOffer> {
  try {
    const value = await AsyncStorage.getItem(key(kind, userId));
    return value === 'due' || value === 'done' ? value : null;
  } catch {
    return null;
  }
}

/** The moment has come: offer it, unless it was already offered. */
export async function markOfferDue(kind: OfferKind, userId: string): Promise<ReminderOffer> {
  const current = await readOffer(kind, userId);
  if (current !== null) return current;
  try {
    await AsyncStorage.setItem(key(kind, userId), 'due');
    return 'due';
  } catch {
    return null;
  }
}

/** Answered (either way): never offer again on this phone for this account. */
export async function closeOffer(kind: OfferKind, userId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(key(kind, userId), 'done');
  } catch {
    // Worst case the offer shows once more.
  }
}

export const readReminderOffer = (userId: string) => readOffer('reminder', userId);
export const markReminderOfferDue = (userId: string) => markOfferDue('reminder', userId);
export const closeReminderOffer = (userId: string) => closeOffer('reminder', userId);
