import { CryptoDigestAlgorithm, digest, getRandomValues } from 'expo-crypto';

/**
 * Hermes has no WebCrypto. Without it supabase-js falls back to PKCE `plain` for the browser
 * sign-ins (Facebook, and Apple on Android), and with no `crypto` at all its code verifier comes
 * from Math.random. This fills in just the two calls supabase-js uses, backed by the platform's
 * native crypto through expo-crypto: `getRandomValues` and SHA-256 `subtle.digest`. Anything a
 * runtime already provides is left alone.
 */

type RandomArray = Uint8Array | Uint16Array | Uint32Array | Int8Array | Int16Array | Int32Array;

export type WebCryptoDeps = {
  getRandomValues: <T extends RandomArray>(array: T) => T;
  digestSha256: (data: ArrayBuffer | ArrayBufferView) => Promise<ArrayBuffer>;
};

const expoDeps: WebCryptoDeps = {
  getRandomValues: (array) => getRandomValues(array),
  digestSha256: (data) => digest(CryptoDigestAlgorithm.SHA256, data as BufferSource),
};

type CryptoLike = { getRandomValues?: unknown; subtle?: unknown };

function algorithmName(algorithm: unknown): string {
  if (typeof algorithm === 'string') return algorithm;
  if (algorithm && typeof algorithm === 'object' && 'name' in algorithm) {
    return String((algorithm as { name: unknown }).name);
  }
  return String(algorithm);
}

export function installWebCrypto(
  target: { crypto?: unknown } = globalThis,
  deps: WebCryptoDeps = expoDeps,
): void {
  const existing = target.crypto;
  const crypto: CryptoLike =
    existing && typeof existing === 'object' ? (existing as CryptoLike) : {};

  if (typeof crypto.getRandomValues !== 'function') {
    crypto.getRandomValues = deps.getRandomValues;
  }
  if (!crypto.subtle) {
    crypto.subtle = {
      digest: async (algorithm: unknown, data: ArrayBuffer | ArrayBufferView) => {
        const name = algorithmName(algorithm);
        if (name.toUpperCase() !== 'SHA-256') {
          throw new Error(`Digest algorithm ${name} is not supported here (only SHA-256).`);
        }
        return deps.digestSha256(data);
      },
    };
  }

  if (crypto !== existing) {
    Object.defineProperty(target, 'crypto', {
      value: crypto,
      configurable: true,
      writable: true,
      enumerable: false,
    });
  }
}
