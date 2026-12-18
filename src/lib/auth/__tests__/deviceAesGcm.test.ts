import { deviceAesGcm } from '@/lib/auth/deviceAesGcm';
import { OLD_RECORD } from '@/test/nodeAesGcm';

// The boundary: expo-crypto's native AES module (CryptoKit on iOS, javax.crypto on Android). Its
// documented API is stood in for with Node's AES-GCM, so this checks that the adapter passes the
// key, nonce, associated data and tag the way the record format needs (6.1aq, 2026-12-18).
jest.mock('expo-crypto', () => {
  const { createCipheriv, createDecipheriv } =
    jest.requireActual<typeof import('node:crypto')>('node:crypto');
  const bytes = (input: unknown): Buffer => {
    if (!(input instanceof Uint8Array)) throw new Error('the adapter passes raw bytes');
    return Buffer.from(input);
  };
  type MockKey = { raw: Buffer };
  type MockSealed = { iv: Buffer; body: Buffer; tag: Buffer };
  return {
    AESEncryptionKey: {
      import: async (raw: unknown): Promise<MockKey> => {
        const key = bytes(raw);
        if (key.length !== 32) throw new Error('expected a 256-bit key');
        return { raw: key };
      },
    },
    AESSealedData: {
      fromParts: (iv: unknown, withTag: unknown, tagLength = 16): MockSealed => {
        const all = bytes(withTag);
        return {
          iv: bytes(iv),
          body: all.subarray(0, all.length - tagLength),
          tag: all.subarray(all.length - tagLength),
        };
      },
    },
    aesEncryptAsync: async (
      plain: unknown,
      key: MockKey,
      options: { nonce?: { bytes?: unknown }; additionalData?: unknown; tagLength?: number },
    ) => {
      const iv = bytes(options.nonce?.bytes);
      const cipher = createCipheriv('aes-256-gcm', key.raw, iv, {
        authTagLength: options.tagLength ?? 16,
      });
      if (options.additionalData !== undefined) cipher.setAAD(bytes(options.additionalData));
      const body = Buffer.concat([cipher.update(bytes(plain)), cipher.final()]);
      const tag = cipher.getAuthTag();
      return {
        ciphertext: async (o: { encoding: string; includeTag: boolean }) => {
          if (o.encoding !== 'bytes') throw new Error('the adapter asks for bytes');
          return new Uint8Array(o.includeTag ? Buffer.concat([body, tag]) : body);
        },
      };
    },
    aesDecryptAsync: async (
      sealed: MockSealed,
      key: MockKey,
      options: { additionalData?: unknown; output?: string },
    ) => {
      if (options.output !== 'bytes') throw new Error('the adapter asks for bytes');
      const decipher = createDecipheriv('aes-256-gcm', key.raw, sealed.iv, {
        authTagLength: sealed.tag.length,
      });
      if (options.additionalData !== undefined) decipher.setAAD(bytes(options.additionalData));
      decipher.setAuthTag(sealed.tag);
      return new Uint8Array(Buffer.concat([decipher.update(sealed.body), decipher.final()]));
    },
  };
});

const hex = (s: string) => new Uint8Array(Buffer.from(s, 'hex'));
const utf8 = (s: string) => new Uint8Array(Buffer.from(s, 'utf8'));
const [, nonceHex = '', sealedHex = ''] = OLD_RECORD.record.split('.');

describe('deviceAesGcm (the phone’s own AES-GCM through expo-crypto)', () => {
  it('seals exactly as the old in-JS cipher did: same nonce, associated data and tag', async () => {
    const sealed = await deviceAesGcm.seal(
      hex(OLD_RECORD.keyHex),
      hex(nonceHex),
      utf8(OLD_RECORD.storageKey),
      utf8(OLD_RECORD.value),
    );
    expect(Buffer.from(sealed).toString('hex')).toBe(sealedHex);
  });

  it('opens a record the old in-JS cipher wrote', async () => {
    const plain = await deviceAesGcm.open(
      hex(OLD_RECORD.keyHex),
      hex(nonceHex),
      utf8(OLD_RECORD.storageKey),
      hex(sealedHex),
    );
    expect(Buffer.from(plain).toString('utf8')).toBe(OLD_RECORD.value);
  });

  it('refuses a record under another storage key name, or one that was changed', async () => {
    await expect(
      deviceAesGcm.open(hex(OLD_RECORD.keyHex), hex(nonceHex), utf8('other-key'), hex(sealedHex)),
    ).rejects.toThrow();
    const changed = hex(sealedHex);
    changed[0] = (changed[0] ?? 0) ^ 1;
    await expect(
      deviceAesGcm.open(
        hex(OLD_RECORD.keyHex),
        hex(nonceHex),
        utf8(OLD_RECORD.storageKey),
        changed,
      ),
    ).rejects.toThrow();
  });
});
