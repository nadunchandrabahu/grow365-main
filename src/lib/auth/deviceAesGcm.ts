import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';

import type { AesGcm } from './encryptedStorage';

const TAG_BYTES = 16;

/**
 * AES-256-GCM done by the phone itself (6.1aq, 2026-12-18): expo-crypto's native module, which is
 * Apple's CryptoKit on iOS and javax.crypto on Android. Before this the app used an in-JS cipher
 * (@noble/ciphers); using only the operating system's encryption keeps Apple's export-compliance
 * answer simple, with no French (ANSSI) declaration to file (PLAN 6.4).
 *
 * Same algorithm, nonce, associated data and 16-byte tag as before, so records saved by earlier
 * versions still open.
 */
export const deviceAesGcm: AesGcm = {
  async seal(key, nonce, aad, plain) {
    const sealed = await aesEncryptAsync(plain, await AESEncryptionKey.import(key), {
      nonce: { bytes: nonce },
      additionalData: aad,
      tagLength: TAG_BYTES,
    });
    return sealed.ciphertext({ encoding: 'bytes', includeTag: true });
  },
  async open(key, nonce, aad, sealed) {
    return aesDecryptAsync(
      AESSealedData.fromParts(nonce, sealed, TAG_BYTES),
      await AESEncryptionKey.import(key),
      { additionalData: aad, output: 'bytes' },
    );
  },
};
