import { assertEquals, assertThrows } from 'jsr:@std/assert@1.0.13';

import { errorResponse, jsonResponse } from './http.ts';

Deno.test('jsonResponse sends JSON with the given status', async () => {
  const res = jsonResponse({ ok: true }, 201);
  assertEquals(res.status, 201);
  assertEquals(res.headers.get('content-type'), 'application/json; charset=utf-8');
  assertEquals(await res.json(), { ok: true });
});

Deno.test('jsonResponse defaults to 200', () => {
  assertEquals(jsonResponse({}).status, 200);
});

Deno.test('errorResponse uses the { error: { code, message } } shape', async () => {
  const res = errorResponse(401, 'BAD_SIGNATURE', 'The request signature is not valid.');
  assertEquals(res.status, 401);
  assertEquals(res.headers.get('content-type'), 'application/json; charset=utf-8');
  assertEquals(await res.json(), {
    error: { code: 'BAD_SIGNATURE', message: 'The request signature is not valid.' },
  });
});

Deno.test('errorResponse refuses non-error statuses and malformed codes', () => {
  assertThrows(() => errorResponse(200, 'OK', 'fine'), RangeError);
  assertThrows(() => errorResponse(600, 'NOPE', 'out of range'), RangeError);
  assertThrows(() => errorResponse(400, 'not-a-code', 'lower case'), RangeError);
});
