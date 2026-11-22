import { gcm } from '@noble/ciphers/aes';
import { bytesToHex, bytesToUtf8, hexToBytes, utf8ToBytes } from '@noble/ciphers/utils';

/**
 * Encrypted key-value storage for the Supabase session (task 1.2, CLAUDE.md security rules).
 *
 * Supabase's "LargeSecureStore" pattern: SecureStore (Keychain / Android Keystore) is the safe
 * place for secrets but only holds about 2 KB, and a session is bigger. So each stored value
 * gets its own random 256-bit AES key in SecureStore, and the value itself is encrypted with
 * AES-256-GCM and kept in AsyncStorage.
 *
 * - Record format: `v1.<nonce hex, 12 bytes>.<ciphertext + 16-byte tag, hex>`.
 * - A fresh nonce for every write. The storage key name is bound in as associated data, so a
 *   record copied into another slot doesn't decrypt.
 * - GCM authenticates the data: a missing or wrong key, a tampered or truncated record, or an
 *   old unencrypted value all fail to decrypt. Then both the record and its key are removed and
 *   `getItem` returns null, which signs the person out instead of crashing.
 * - Operations run one at a time, so two writes can't race to create two different keys.
 * - Values and keys never appear in error messages.
 */

export type DataStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

/** Same shape as DataStore; backed by SecureStore on devices. */
export type KeyStore = DataStore;

export type EncryptedStorageDeps = {
  keyStore: KeyStore;
  dataStore: DataStore;
  /** Cryptographically secure random bytes (expo-crypto on devices). */
  randomBytes: (byteCount: number) => Uint8Array;
};

export type EncryptedStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

const VERSION = 'v1';
const KEY_BYTES = 32;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const KEY_HEX = /^[0-9a-f]{64}$/;
const RECORD = /^v1\.([0-9a-f]{24})\.((?:[0-9a-f]{2})+)$/;
/** SecureStore keys may only contain letters, digits, ".", "-" and "_". */
const STORAGE_KEY = /^[A-Za-z0-9._-]{1,100}$/;
const KEY_PREFIX = 'grow365.enc.';

class CorruptRecordError extends Error {
  constructor() {
    super('Stored session data is unreadable');
    this.name = 'CorruptRecordError';
  }
}

function checkStorageKey(key: string): void {
  if (!STORAGE_KEY.test(key)) {
    throw new Error('Invalid storage key: use letters, digits, ".", "-" or "_" only');
  }
}

function encrypt(key: Uint8Array, nonce: Uint8Array, name: string, value: string): string {
  const sealed = gcm(key, nonce, utf8ToBytes(name)).encrypt(utf8ToBytes(value));
  return `${VERSION}.${bytesToHex(nonce)}.${bytesToHex(sealed)}`;
}

function decrypt(keyHex: string, name: string, record: string): string {
  const match = RECORD.exec(record);
  const nonceHex = match?.[1];
  const sealedHex = match?.[2];
  if (!KEY_HEX.test(keyHex) || nonceHex === undefined || sealedHex === undefined) {
    throw new CorruptRecordError();
  }
  if (sealedHex.length / 2 < TAG_BYTES) throw new CorruptRecordError();
  try {
    const plain = gcm(hexToBytes(keyHex), hexToBytes(nonceHex), utf8ToBytes(name)).decrypt(
      hexToBytes(sealedHex),
    );
    return bytesToUtf8(plain);
  } catch {
    throw new CorruptRecordError();
  }
}

export function createEncryptedStorage({
  keyStore,
  dataStore,
  randomBytes,
}: EncryptedStorageDeps): EncryptedStorage {
  // A simple queue: each operation starts after the previous one settles (success or failure).
  let tail: Promise<unknown> = Promise.resolve();
  function serial<T>(operation: () => Promise<T>): Promise<T> {
    const run = tail.then(operation, operation);
    tail = run.catch(() => undefined);
    return run;
  }

  const keyName = (key: string) => `${KEY_PREFIX}${key}`;

  async function clear(key: string): Promise<void> {
    // Remove both even if one fails; neither is any use without the other.
    await Promise.allSettled([dataStore.removeItem(key), keyStore.removeItem(keyName(key))]);
  }

  return {
    getItem: (key) =>
      serial(async () => {
        checkStorageKey(key);
        const record = await dataStore.getItem(key);
        if (record === null) return null;
        try {
          const keyHex = await keyStore.getItem(keyName(key));
          if (keyHex === null) throw new CorruptRecordError();
          return decrypt(keyHex, key, record);
        } catch {
          // Missing key, unreadable keystore or corrupt record: start again signed out.
          await clear(key);
          return null;
        }
      }),

    setItem: (key, value) =>
      serial(async () => {
        checkStorageKey(key);
        let keyHex = await keyStore.getItem(keyName(key));
        if (keyHex === null || !KEY_HEX.test(keyHex)) {
          keyHex = bytesToHex(randomBytes(KEY_BYTES));
          await keyStore.setItem(keyName(key), keyHex);
        }
        const record = encrypt(hexToBytes(keyHex), randomBytes(NONCE_BYTES), key, value);
        await dataStore.setItem(key, record);
      }),

    removeItem: (key) =>
      serial(async () => {
        checkStorageKey(key);
        await clear(key);
      }),
  };
}
