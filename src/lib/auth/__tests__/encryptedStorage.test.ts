import { randomBytes as nodeRandomBytes } from 'node:crypto';

import { createEncryptedStorage, type DataStore, type KeyStore } from '@/lib/auth/encryptedStorage';
import { nodeAesGcm, OLD_RECORD } from '@/test/nodeAesGcm';

// The two device stores are the boundary: SecureStore (keys) and AsyncStorage (ciphertext).
// They're stood in for by maps here, and the phone's AES-GCM (expo-crypto, 6.1aq) by Node's; the
// encryption itself is real.
function memoryStore(): DataStore & KeyStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: async (key) => map.get(key) ?? null,
    setItem: async (key, value) => {
      map.set(key, value);
    },
    removeItem: async (key) => {
      map.delete(key);
    },
  };
}

const randomBytes = (n: number) => new Uint8Array(nodeRandomBytes(n));

const STORAGE_KEY = 'grow365-auth-local';
const SESSION = JSON.stringify({
  access_token: 'eyJhbGciOiJIUzI1NiJ9.access-token-secret',
  refresh_token: 'refresh-token-secret',
  user: { id: 'f0e1d2c3-0000-4000-8000-000000000001', email: 'person@example.com' },
});

function setup() {
  const keys = memoryStore();
  const data = memoryStore();
  const storage = createEncryptedStorage({
    keyStore: keys,
    dataStore: data,
    randomBytes,
    cipher: nodeAesGcm,
  });
  return { keys, data, storage };
}

function onlyValue(store: { map: Map<string, string> }): string {
  const values = [...store.map.values()];
  expect(values).toHaveLength(1);
  return values[0] ?? '';
}

describe('encrypted session storage', () => {
  it('returns what was stored (round trip)', async () => {
    const { storage } = setup();
    await storage.setItem(STORAGE_KEY, SESSION);
    await expect(storage.getItem(STORAGE_KEY)).resolves.toBe(SESSION);
  });

  it('round-trips large values (SecureStore alone is limited to about 2 KB)', async () => {
    const { storage } = setup();
    const big = JSON.stringify({ blob: 'x'.repeat(20_000), emoji: 'Grow 🌱 365 – ü' });
    await storage.setItem(STORAGE_KEY, big);
    await expect(storage.getItem(STORAGE_KEY)).resolves.toBe(big);
  });

  it('returns null for a key that was never stored', async () => {
    const { storage } = setup();
    await expect(storage.getItem(STORAGE_KEY)).resolves.toBeNull();
  });

  it('keeps only ciphertext in the data store and only a 256-bit key in the key store', async () => {
    const { keys, data, storage } = setup();
    await storage.setItem(STORAGE_KEY, SESSION);

    const stored = onlyValue(data);
    expect(stored).not.toContain('refresh-token-secret');
    expect(stored).not.toContain('access-token-secret');
    expect(stored).not.toContain('person@example.com');
    expect(stored).toMatch(/^v1\.[0-9a-f]{24}\.[0-9a-f]+$/);

    const key = onlyValue(keys);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(SESSION).not.toContain(key);
  });

  it('uses a fresh nonce for every write, so the same value never encrypts the same way', async () => {
    const { data, storage } = setup();
    await storage.setItem(STORAGE_KEY, SESSION);
    const first = onlyValue(data);
    await storage.setItem(STORAGE_KEY, SESSION);
    const second = onlyValue(data);
    expect(second).not.toBe(first);
    expect(second.split('.')[1]).not.toBe(first.split('.')[1]);
    await expect(storage.getItem(STORAGE_KEY)).resolves.toBe(SESSION);
  });

  it('reuses the same key across writes and gives each storage key its own key', async () => {
    const { keys, storage } = setup();
    await storage.setItem(STORAGE_KEY, SESSION);
    const key = onlyValue(keys);
    await storage.setItem(STORAGE_KEY, 'updated');
    expect(onlyValue(keys)).toBe(key);

    await storage.setItem(`${STORAGE_KEY}-user`, 'user json');
    expect(keys.map.size).toBe(2);
    expect(new Set(keys.map.values()).size).toBe(2);
  });

  it('cannot read the data without the key, and clears it', async () => {
    const { keys, data, storage } = setup();
    await storage.setItem(STORAGE_KEY, SESSION);
    keys.map.clear(); // e.g. the app was restored from a backup that excludes SecureStore

    await expect(storage.getItem(STORAGE_KEY)).resolves.toBeNull();
    expect(data.map.size).toBe(0);
  });

  it('cannot read the data with a different key, and clears both', async () => {
    const { keys, data, storage } = setup();
    await storage.setItem(STORAGE_KEY, SESSION);
    const [keyName] = [...keys.map.keys()];
    keys.map.set(keyName ?? '', Buffer.from(randomBytes(32)).toString('hex'));

    await expect(storage.getItem(STORAGE_KEY)).resolves.toBeNull();
    expect(data.map.size).toBe(0);
    expect(keys.map.size).toBe(0);
  });

  it('cannot decrypt a record moved to another storage key, even with its own key', async () => {
    const { keys, data, storage } = setup();
    await storage.setItem(STORAGE_KEY, SESSION);
    // Copy both the record and its AES key into another slot: only the associated data (the
    // storage key name) stops it decrypting there.
    data.map.set('other-key', data.map.get(STORAGE_KEY) ?? '');
    keys.map.set('grow365.enc.other-key', keys.map.get(`grow365.enc.${STORAGE_KEY}`) ?? '');

    await expect(storage.getItem('other-key')).resolves.toBeNull();
    await expect(storage.getItem(STORAGE_KEY)).resolves.toBe(SESSION);
  });

  it.each([
    ['a flipped ciphertext byte', (r: string) => r.slice(0, -1) + (r.endsWith('0') ? '1' : '0')],
    [
      'a flipped nonce byte',
      (r: string) => r.replace(/^v1\.(.)/, (_m, c) => `v1.${c === '0' ? '1' : '0'}`),
    ],
    ['a truncated record', (r: string) => r.slice(0, 40)],
    ['plain JSON (an unencrypted session)', () => SESSION],
    ['an unknown version', (r: string) => r.replace(/^v1\./, 'v9.')],
    ['non-hex characters', (r: string) => r.replace(/[0-9a-f]$/, 'z')],
    ['an empty string', () => ''],
  ])('treats %s as corrupt: returns null and clears it', async (_name, corrupt) => {
    const { keys, data, storage } = setup();
    await storage.setItem(STORAGE_KEY, SESSION);
    const [name, record] = [...data.map.entries()][0] ?? ['', ''];
    data.map.set(name, corrupt(record));

    await expect(storage.getItem(STORAGE_KEY)).resolves.toBeNull();
    expect(data.map.size).toBe(0);
    expect(keys.map.size).toBe(0);

    // A fresh write afterwards works again.
    await storage.setItem(STORAGE_KEY, SESSION);
    await expect(storage.getItem(STORAGE_KEY)).resolves.toBe(SESSION);
  });

  it('treats a malformed key as unreadable and clears it', async () => {
    const { keys, data, storage } = setup();
    await storage.setItem(STORAGE_KEY, SESSION);
    const [keyName] = [...keys.map.keys()];
    keys.map.set(keyName ?? '', 'not-a-key');

    await expect(storage.getItem(STORAGE_KEY)).resolves.toBeNull();
    expect(data.map.size).toBe(0);
    expect(keys.map.size).toBe(0);
  });

  it('returns null and clears the data when the key store fails to read', async () => {
    const keys = memoryStore();
    const data = memoryStore();
    const storage = createEncryptedStorage({
      keyStore: keys,
      dataStore: data,
      randomBytes,
      cipher: nodeAesGcm,
    });
    await storage.setItem(STORAGE_KEY, SESSION);
    keys.getItem = async () => {
      throw new Error('Keystore unavailable');
    };

    await expect(storage.getItem(STORAGE_KEY)).resolves.toBeNull();
    expect(data.map.size).toBe(0);
  });

  it('removes both the ciphertext and its key', async () => {
    const { keys, data, storage } = setup();
    await storage.setItem(STORAGE_KEY, SESSION);
    await storage.removeItem(STORAGE_KEY);

    expect(data.map.size).toBe(0);
    expect(keys.map.size).toBe(0);
    await expect(storage.getItem(STORAGE_KEY)).resolves.toBeNull();
  });

  it('runs operations in order, so concurrent writes never end up with two keys', async () => {
    const { keys, storage } = setup();
    const keyWrites = jest.spyOn(keys, 'setItem');
    await Promise.all([
      storage.setItem(STORAGE_KEY, 'one'),
      storage.setItem(STORAGE_KEY, 'two'),
      storage.setItem(STORAGE_KEY, 'three'),
    ]);
    // Without ordering, each write would see "no key yet" and make its own.
    expect(keyWrites).toHaveBeenCalledTimes(1);
    expect(keys.map.size).toBe(1);
    await expect(storage.getItem(STORAGE_KEY)).resolves.toBe('three');
  });

  it('keeps working after a failed operation', async () => {
    const keys = memoryStore();
    const data = memoryStore();
    const failingData = {
      ...data,
      setItem: jest.fn().mockRejectedValueOnce(new Error('disk full')),
    };
    failingData.setItem.mockImplementation(data.setItem);
    const storage = createEncryptedStorage({
      keyStore: keys,
      dataStore: failingData,
      randomBytes,
      cipher: nodeAesGcm,
    });

    await expect(storage.setItem(STORAGE_KEY, SESSION)).rejects.toThrow('disk full');
    await storage.setItem(STORAGE_KEY, SESSION);
    await expect(storage.getItem(STORAGE_KEY)).resolves.toBe(SESSION);
  });

  it('rejects storage keys that SecureStore cannot hold', async () => {
    const { storage } = setup();
    await expect(storage.setItem('bad key/with spaces', SESSION)).rejects.toThrow(/storage key/i);
  });

  it('never puts values or keys into error messages', async () => {
    const keys = memoryStore();
    const data = memoryStore();
    data.setItem = async () => {
      throw new Error('write failed');
    };
    const storage = createEncryptedStorage({
      keyStore: keys,
      dataStore: data,
      randomBytes,
      cipher: nodeAesGcm,
    });
    const error = await storage.setItem(STORAGE_KEY, SESSION).catch((e: unknown) => e);
    expect(String(error)).not.toContain('refresh-token-secret');
    expect(String(error)).not.toContain([...keys.map.values()][0] ?? 'no-key');
  });

  // 6.1aq (2026-12-18): the phone's own AES-GCM replaced the in-JS one. Same record format, same
  // algorithm: what the old code saved still opens, so nobody is signed out by the update.
  it('opens a record the old in-JS cipher wrote (sessions and drafts survive the update)', async () => {
    const { keys, data, storage } = setup();
    data.map.set(OLD_RECORD.storageKey, OLD_RECORD.record);
    keys.map.set(`grow365.enc.${OLD_RECORD.storageKey}`, OLD_RECORD.keyHex);
    await expect(storage.getItem(OLD_RECORD.storageKey)).resolves.toBe(OLD_RECORD.value);
    // And a write after it keeps the same key and format.
    await storage.setItem(OLD_RECORD.storageKey, 'next');
    expect(keys.map.get(`grow365.enc.${OLD_RECORD.storageKey}`)).toBe(OLD_RECORD.keyHex);
    expect(data.map.get(OLD_RECORD.storageKey)).toMatch(/^v1\.[0-9a-f]{24}\.[0-9a-f]+$/);
    await expect(storage.getItem(OLD_RECORD.storageKey)).resolves.toBe('next');
  });

  it('hands the cipher the key, the nonce and the storage key name as associated data', async () => {
    const seal = jest.fn(nodeAesGcm.seal);
    const keys = memoryStore();
    const data = memoryStore();
    const storage = createEncryptedStorage({
      keyStore: keys,
      dataStore: data,
      randomBytes,
      cipher: { ...nodeAesGcm, seal },
    });
    await storage.setItem(STORAGE_KEY, SESSION);
    const [key, nonce, aad, plain] = seal.mock.calls[0] ?? [];
    expect(Buffer.from(key ?? []).toString('hex')).toBe(onlyValue(keys));
    expect(Buffer.from(nonce ?? []).toString('hex')).toBe(onlyValue(data).split('.')[1]);
    expect(Buffer.from(aad ?? []).toString('utf8')).toBe(STORAGE_KEY);
    expect(Buffer.from(plain ?? []).toString('utf8')).toBe(SESSION);
  });

  it('a failing native cipher on read: returns null and clears it, so the person signs in again', async () => {
    const keys = memoryStore();
    const data = memoryStore();
    const writer = createEncryptedStorage({
      keyStore: keys,
      dataStore: data,
      randomBytes,
      cipher: nodeAesGcm,
    });
    await writer.setItem(STORAGE_KEY, SESSION);
    const reader = createEncryptedStorage({
      keyStore: keys,
      dataStore: data,
      randomBytes,
      cipher: {
        ...nodeAesGcm,
        open: async () => {
          throw new Error('native module failed');
        },
      },
    });
    await expect(reader.getItem(STORAGE_KEY)).resolves.toBeNull();
    expect(data.map.size).toBe(0);
    expect(keys.map.size).toBe(0);
  });
});
