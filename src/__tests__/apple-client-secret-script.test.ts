/**
 * @jest-environment node
 */
/// <reference types="node" />
import { generateKeyPairSync, verify } from 'node:crypto';

import { makeClientSecret, MAX_DAYS, parseArgs } from '../../scripts/apple-client-secret';

// Task 6.1e: the Supabase Apple provider needs a client-secret JWT (ES256, signed with the
// Sign in with Apple .p8 key, at most ~6 months). Made locally so the key never leaves the PC.

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const NOW = Date.UTC(2026, 11, 10, 12, 0, 0); // 2026-12-10 12:00 UTC, fixed clock

const base = {
  privateKeyPem: PEM,
  teamId: 'ABCDE12345',
  keyId: 'KEY1234567',
  clientId: 'net.grow365.app.dev.signin',
  nowMs: NOW,
  days: 180,
};

function decode(part: string): unknown {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

describe('makeClientSecret', () => {
  it('makes an ES256 JWT with the claims Apple asks for', () => {
    const { token, expiresAt } = makeClientSecret(base);
    const [header, payload] = token.split('.');
    expect(decode(header!)).toEqual({ alg: 'ES256', kid: 'KEY1234567', typ: 'JWT' });
    const iat = NOW / 1000;
    expect(decode(payload!)).toEqual({
      iss: 'ABCDE12345',
      iat,
      exp: iat + 180 * 86400,
      aud: 'https://appleid.apple.com',
      sub: 'net.grow365.app.dev.signin',
    });
    expect(expiresAt.toISOString()).toBe('2027-06-08T12:00:00.000Z');
  });

  it('signs it so the matching public key verifies (raw r||s, as JWS wants)', () => {
    const { token } = makeClientSecret(base);
    const [header, payload, signature] = token.split('.');
    const sig = Buffer.from(signature!, 'base64url');
    expect(sig).toHaveLength(64);
    const ok = verify(
      'sha256',
      Buffer.from(`${header}.${payload}`),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      sig,
    );
    expect(ok).toBe(true);
  });

  it('never allows more than Apple’s six-month limit', () => {
    expect(MAX_DAYS).toBe(180);
    expect(() => makeClientSecret({ ...base, days: 181 })).toThrow(/1 and 180/);
    expect(() => makeClientSecret({ ...base, days: 0 })).toThrow(/1 and 180/);
  });

  it('refuses malformed IDs instead of making a secret Apple will reject', () => {
    expect(() => makeClientSecret({ ...base, teamId: 'abc' })).toThrow(/Team ID/);
    expect(() => makeClientSecret({ ...base, keyId: 'KEY 123456' })).toThrow(/Key ID/);
    expect(() => makeClientSecret({ ...base, clientId: 'not a services id' })).toThrow(
      /Services ID/,
    );
  });

  it('refuses a key that is not an EC P-256 private key, without echoing it', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString();
    expect(() => makeClientSecret({ ...base, privateKeyPem: rsa })).toThrow(/P-256/);
    let message = '';
    try {
      makeClientSecret({ ...base, privateKeyPem: 'garbage-key-text' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/\.p8/);
    expect(message).not.toContain('garbage-key-text');
  });
});

describe('parseArgs', () => {
  it('reads the flags, defaulting to 180 days', () => {
    expect(
      parseArgs(['--key', 'C:/keys/AuthKey.p8', '--team', 'T', '--key-id', 'K', '--client', 'C']),
    ).toEqual({ keyPath: 'C:/keys/AuthKey.p8', teamId: 'T', keyId: 'K', clientId: 'C', days: 180 });
    expect(
      parseArgs(['--key', 'k', '--team', 'T', '--key-id', 'K', '--client', 'C', '--days', '30'])
        .days,
    ).toBe(30);
  });

  it('names what is missing', () => {
    expect(() => parseArgs(['--key', 'k'])).toThrow(/--team, --key-id, --client/);
  });
});
