import { createCipheriv, createDecipheriv } from 'node:crypto';

import type { AesGcm } from '@/lib/auth/encryptedStorage';

/**
 * AES-256-GCM from Node's own crypto, standing in for the phone's (expo-crypto's native module:
 * CryptoKit on iOS, javax.crypto on Android) in Jest. The native module is the boundary; the
 * encryption here is real, so records made in tests are real AES-GCM records.
 */
export const nodeAesGcm: AesGcm = {
  async seal(key, nonce, aad, plain) {
    const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: 16 });
    cipher.setAAD(aad);
    const body = Buffer.concat([cipher.update(plain), cipher.final()]);
    return new Uint8Array(Buffer.concat([body, cipher.getAuthTag()]));
  },
  async open(key, nonce, aad, sealed) {
    const decipher = createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: 16 });
    decipher.setAAD(aad);
    decipher.setAuthTag(sealed.subarray(sealed.length - 16));
    const body = sealed.subarray(0, sealed.length - 16);
    return new Uint8Array(Buffer.concat([decipher.update(body), decipher.final()]));
  },
};

/**
 * A record the app wrote before 6.1aq, with the in-JS cipher (@noble/ciphers): key, storage key
 * name and value as below. The new code must open it, or everyone is signed out by the update.
 */
export const OLD_RECORD = {
  keyHex: '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f',
  storageKey: 'grow365-auth-local',
  value: '{"session":"made by the old @noble/ciphers code","n":365}',
  record:
    'v1.a0a1a2a3a4a5a6a7a8a9aaab.9d3a0f4836b86bd00c47bdf16a1ba4bb50ce2030e6df274cf36242a63fc51a63be13689cc6523b582def24ab661ee6db6b39286a58e32c4b3ceb6af45604490d506e00674e079160d2',
} as const;
