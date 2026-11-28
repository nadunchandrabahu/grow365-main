// Request signing for ingest-study (SPEC R11). Apps Script sends
//   X-Grow365-Timestamp: unix seconds
//   X-Grow365-Signature: hex HMAC-SHA256(secret, timestamp + "." + body)
// The secret lives only in Supabase function secrets and Apps Script's Script Properties.
// Verification uses WebCrypto's HMAC verify, which compares in constant time.

export const MAX_SKEW_SECONDS = 300;

export type SignatureCheck =
  { ok: true } | { ok: false; code: 'BAD_SIGNATURE' | 'STALE_TIMESTAMP' };

const encoder = new TextEncoder();

async function hmacKey(secret: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  return await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage],
  );
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) return null;
  const bytes = new Uint8Array(new ArrayBuffer(32));
  for (let i = 0; i < 32; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

/** Hex HMAC-SHA256 of `timestamp + "." + body` (what Apps Script sends). */
export async function sign(secret: string, timestamp: string, body: string): Promise<string> {
  const mac = await crypto.subtle.sign(
    'HMAC',
    await hmacKey(secret, 'sign'),
    encoder.encode(`${timestamp}.${body}`),
  );
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verifySignature(opts: {
  secret: string;
  timestamp: string | null;
  signature: string | null;
  body: string;
  nowSeconds: number;
}): Promise<SignatureCheck> {
  const { secret, timestamp, signature, body, nowSeconds } = opts;
  if (!secret || !timestamp || !signature || !/^\d{1,12}$/.test(timestamp)) {
    return { ok: false, code: 'BAD_SIGNATURE' };
  }
  const expected = hexToBytes(signature);
  if (expected === null) return { ok: false, code: 'BAD_SIGNATURE' };

  const valid = await crypto.subtle.verify(
    'HMAC',
    await hmacKey(secret, 'verify'),
    expected,
    encoder.encode(`${timestamp}.${body}`),
  );
  if (!valid) return { ok: false, code: 'BAD_SIGNATURE' };

  // Checked after the signature, so only a genuine (but old or future) request reads as stale.
  if (Math.abs(nowSeconds - Number(timestamp)) > MAX_SKEW_SECONDS) {
    return { ok: false, code: 'STALE_TIMESTAMP' };
  }
  return { ok: true };
}
