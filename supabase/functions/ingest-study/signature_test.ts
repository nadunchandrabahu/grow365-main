import { assertEquals } from 'jsr:@std/assert@1.0.13';

import { sign, verifySignature } from './signature.ts';

// The shared vector (fixtures/hmac-vector.json) was computed with Node's crypto, independently
// of this code; apps-script/Code.gs (task 2.3) is tested against the same file.
const vector = JSON.parse(
  await Deno.readTextFile(new URL('./fixtures/hmac-vector.json', import.meta.url)),
) as { secret: string; timestamp: string; body: string; signature: string };

const NOW = Number(vector.timestamp);

function check(overrides: Partial<Parameters<typeof verifySignature>[0]> = {}) {
  return verifySignature({
    secret: vector.secret,
    timestamp: vector.timestamp,
    signature: vector.signature,
    body: vector.body,
    nowSeconds: NOW,
    ...overrides,
  });
}

Deno.test('sign() reproduces the shared test vector', async () => {
  assertEquals(await sign(vector.secret, vector.timestamp, vector.body), vector.signature);
});

Deno.test('accepts the shared vector at its own time', async () => {
  assertEquals(await check(), { ok: true });
});

Deno.test('accepts upper-case hex and timestamps up to 5 minutes either way', async () => {
  assertEquals(await check({ signature: vector.signature.toUpperCase() }), { ok: true });
  assertEquals(await check({ nowSeconds: NOW + 300 }), { ok: true });
  assertEquals(await check({ nowSeconds: NOW - 300 }), { ok: true });
});

Deno.test('rejects a replayed request older than 5 minutes', async () => {
  assertEquals(await check({ nowSeconds: NOW + 301 }), { ok: false, code: 'STALE_TIMESTAMP' });
});

Deno.test('rejects a timestamp more than 5 minutes in the future', async () => {
  assertEquals(await check({ nowSeconds: NOW - 301 }), { ok: false, code: 'STALE_TIMESTAMP' });
});

Deno.test('rejects a tampered body', async () => {
  assertEquals(await check({ body: vector.body.replace('Test vector', 'Changed') }), {
    ok: false,
    code: 'BAD_SIGNATURE',
  });
});

Deno.test('rejects a signature made with another secret', async () => {
  const forged = await sign('some-other-secret', vector.timestamp, vector.body);
  assertEquals(await check({ signature: forged }), { ok: false, code: 'BAD_SIGNATURE' });
});

Deno.test('rejects a signature over a different timestamp (no swapping headers)', async () => {
  const later = String(NOW + 60);
  assertEquals(await check({ timestamp: later, nowSeconds: NOW + 60 }), {
    ok: false,
    code: 'BAD_SIGNATURE',
  });
});

Deno.test('rejects missing or malformed headers', async () => {
  for (const overrides of [
    { signature: null },
    { timestamp: null },
    { signature: '' },
    { signature: 'not-hex' },
    { signature: vector.signature.slice(0, 40) },
    { timestamp: '17958e5' },
    { timestamp: '-1795800000' },
    { timestamp: '1795800000.5' },
  ]) {
    assertEquals(
      await check(overrides),
      { ok: false, code: 'BAD_SIGNATURE' },
      JSON.stringify(overrides),
    );
  }
});

Deno.test('refuses to verify with an empty secret (misconfiguration)', async () => {
  assertEquals(await check({ secret: '' }), { ok: false, code: 'BAD_SIGNATURE' });
});
