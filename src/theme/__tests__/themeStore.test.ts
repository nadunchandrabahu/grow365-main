import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  readThemePreference,
  readUnsyncedTheme,
  unsyncedThemeKey,
  writeThemePreference,
  writeUnsyncedTheme,
} from '@/theme/themeStore';

// The phone's copy of the theme choice (task 5.2). AsyncStorage is mocked at the boundary
// (jest.setup.js); failures fall back to the defaults instead of breaking the app.

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('themeStore', () => {
  it('remembers the choice', async () => {
    expect(await readThemePreference()).toBeNull();
    await writeThemePreference('cream');
    expect(await readThemePreference()).toBe('cream');
  });

  it('ignores a stored value that is not a theme', async () => {
    await AsyncStorage.setItem('grow365-theme', 'purple');
    expect(await readThemePreference()).toBeNull();
  });

  it('treats a storage failure as nothing stored, and never throws', async () => {
    // Once each: AsyncStorage's own mock functions keep any implementation set on them.
    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('disk'));
    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('disk'));
    jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('disk'));
    await expect(writeThemePreference('dark')).resolves.toBeUndefined();
    await expect(readThemePreference()).resolves.toBeNull();
    await expect(readUnsyncedTheme('u1')).resolves.toBeNull();
  });

  it('keeps unsynced choices per account and clears them', async () => {
    await writeUnsyncedTheme('u1', 'dark');
    expect(await readUnsyncedTheme('u1')).toBe('dark');
    expect(await readUnsyncedTheme('u2')).toBeNull();
    expect(unsyncedThemeKey('u1')).toBe('grow365-theme-unsynced-u1');

    await writeUnsyncedTheme('u1', null);
    expect(await readUnsyncedTheme('u1')).toBeNull();
  });
});
