import { createHash, randomFillSync } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';

import { installWebCrypto, type WebCryptoDeps } from '../webCrypto';

// Stand-ins for expo-crypto's native calls (the boundary), backed by Node's crypto.
const nodeDeps: WebCryptoDeps = {
  getRandomValues: (array) => {
    randomFillSync(array);
    return array;
  },
  digestSha256: async (data) => {
    const bytes = new Uint8Array(data instanceof ArrayBuffer ? data : data.buffer);
    const hash = createHash('sha256').update(bytes).digest();
    return hash.buffer.slice(hash.byteOffset, hash.byteOffset + hash.byteLength);
  },
};

const hex = (buffer: ArrayBuffer) => Buffer.from(buffer).toString('hex');

describe('installWebCrypto', () => {
  it('adds getRandomValues and SHA-256 digest where the runtime has no crypto (Hermes)', async () => {
    const target: { crypto?: unknown } = {};
    installWebCrypto(target, nodeDeps);
    const crypto = target.crypto as Crypto;

    const filled = crypto.getRandomValues(new Uint32Array(8));
    expect(filled.some((n) => n !== 0)).toBe(true);

    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
    expect(hex(digest)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    const named = await crypto.subtle.digest({ name: 'sha-256' }, new TextEncoder().encode('abc'));
    expect(hex(named)).toBe(hex(digest));
  });

  it('refuses algorithms other than SHA-256', async () => {
    const target: { crypto?: unknown } = {};
    installWebCrypto(target, nodeDeps);
    await expect(
      (target.crypto as Crypto).subtle.digest('SHA-1', new Uint8Array([1])),
    ).rejects.toThrow('SHA-1');
  });

  it('keeps an existing implementation untouched', () => {
    const getRandomValues = jest.fn();
    const subtle = { digest: jest.fn() };
    const target = { crypto: { getRandomValues, subtle } };
    installWebCrypto(target, nodeDeps);
    expect(target.crypto.getRandomValues).toBe(getRandomValues);
    expect(target.crypto.subtle).toBe(subtle);
  });

  it('fills in only what is missing', () => {
    const getRandomValues = jest.fn();
    const target: { crypto: { getRandomValues: unknown; subtle?: unknown } } = {
      crypto: { getRandomValues },
    };
    installWebCrypto(target, nodeDeps);
    expect(target.crypto.getRandomValues).toBe(getRandomValues);
    expect(typeof (target.crypto.subtle as SubtleCrypto).digest).toBe('function');
  });
});

describe('supabase-js browser sign-in with the shim (6.1e follow-up: PKCE S256)', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  afterEach(() => {
    if (original) Object.defineProperty(globalThis, 'crypto', original);
  });

  function withoutWebCrypto() {
    Object.defineProperty(globalThis, 'crypto', {
      value: undefined,
      configurable: true,
      writable: true,
    });
  }

  async function authorizeUrl(store: Map<string, string>) {
    const client = createClient('http://127.0.0.1:54321', 'sb_publishable_test', {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storage: {
          getItem: (k) => store.get(k) ?? null,
          setItem: (k, v) => void store.set(k, v),
          removeItem: (k) => void store.delete(k),
        },
      },
    });
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'facebook',
      options: { redirectTo: 'grow365-dev://auth/callback', skipBrowserRedirect: true },
    });
    expect(error).toBeNull();
    return new URL(data.url ?? '');
  }

  it('without the shim falls back to plain (what the phone did before)', async () => {
    withoutWebCrypto();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const url = await authorizeUrl(new Map());
    expect(url.searchParams.get('code_challenge_method')).toBe('plain');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('WebCrypto API is not supported'));
    warn.mockRestore();
  });

  it('asks for code_challenge_method=s256 with a challenge that is the hash of the stored verifier', async () => {
    withoutWebCrypto();
    installWebCrypto(globalThis, nodeDeps);
    const store = new Map<string, string>();
    const url = await authorizeUrl(store);

    expect(url.searchParams.get('code_challenge_method')).toBe('s256');
    const verifierEntry = [...store.entries()].find(([k]) => k.endsWith('-code-verifier'));
    expect(verifierEntry).toBeDefined();
    const verifier = String(JSON.parse(verifierEntry?.[1] ?? '""')).split('/')[0];
    const expected = createHash('sha256').update(verifier).digest('base64url');
    expect(url.searchParams.get('code_challenge')).toBe(expected);
  });
});
