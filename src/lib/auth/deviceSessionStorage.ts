import AsyncStorage from '@react-native-async-storage/async-storage';
import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { deviceAesGcm } from './deviceAesGcm';
import { createEncryptedStorage, type EncryptedStorage } from './encryptedStorage';

/**
 * iOS: readable after the first unlock since boot (so a refresh can finish if the phone locks),
 * and never copied to another device through backups. Ignored on Android, where the
 * expo-secure-store config plugin keeps SecureStore out of Auto Backup.
 * If the encrypted session is restored without its key, it is cleared and the person signs in.
 */
const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

/** The session storage used on phones: keys in SecureStore, ciphertext in AsyncStorage. */
export function createDeviceSessionStorage(): EncryptedStorage {
  return createEncryptedStorage({
    keyStore: {
      getItem: (key) => SecureStore.getItemAsync(key, SECURE_STORE_OPTIONS),
      setItem: (key, value) => SecureStore.setItemAsync(key, value, SECURE_STORE_OPTIONS),
      removeItem: (key) => SecureStore.deleteItemAsync(key, SECURE_STORE_OPTIONS),
    },
    dataStore: {
      getItem: (key) => AsyncStorage.getItem(key),
      setItem: (key, value) => AsyncStorage.setItem(key, value),
      removeItem: (key) => AsyncStorage.removeItem(key),
    },
    randomBytes: getRandomBytes,
    cipher: deviceAesGcm,
  });
}
