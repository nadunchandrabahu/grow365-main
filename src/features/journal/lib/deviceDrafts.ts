import { createDeviceSessionStorage } from '@/lib/auth/deviceSessionStorage';

import type { DraftStorage } from './drafts';

/**
 * The phone's encrypted storage for journal drafts: the same AES-GCM + SecureStore scheme as the
 * session (src/lib/auth/encryptedStorage.ts). One instance, so its operations stay in order.
 * Tests replace this module (it's the native boundary).
 */
let storage: DraftStorage | null = null;

export function deviceDraftStorage(): DraftStorage {
  storage ??= createDeviceSessionStorage();
  return storage;
}
