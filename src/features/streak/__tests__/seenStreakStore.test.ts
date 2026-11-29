import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  readSeenStreak,
  seenStreakKey,
  writeSeenStreak,
} from '@/features/streak/lib/seenStreakStore';

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.restoreAllMocks();
});

describe('seen streak store', () => {
  it('is empty until written, then reads back per user', async () => {
    expect(await readSeenStreak('u1')).toBeNull();
    await writeSeenStreak('u1', 4);
    expect(await readSeenStreak('u1')).toBe(4);
    expect(await readSeenStreak('u2')).toBeNull();
    expect(seenStreakKey('u1')).toBe('grow365-streak-seen-u1');
  });

  it('stores zero', async () => {
    await writeSeenStreak('u1', 0);
    expect(await readSeenStreak('u1')).toBe(0);
  });

  it.each(['', 'abc', '-1', '2.5', 'NaN'])(
    'treats a damaged value (%p) as never seen',
    async (raw) => {
      await AsyncStorage.setItem(seenStreakKey('u1'), raw);
      expect(await readSeenStreak('u1')).toBeNull();
    },
  );

  it('treats a storage failure as never seen, and a failed write as harmless', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('disk'));
    expect(await readSeenStreak('u1')).toBeNull();
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('disk'));
    await expect(writeSeenStreak('u1', 3)).resolves.toBeUndefined();
  });
});
