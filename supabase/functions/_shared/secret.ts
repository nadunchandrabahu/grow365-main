// Shared-secret checks for functions called by the database or other servers (not by users).
// Compares SHA-256 digests byte by byte without stopping early, so the time taken doesn't say how
// much of a guess was right, or how long the real secret is.

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

/** True when `given` equals `expected`; always false when no secret is configured. */
export async function sameSecret(given: string | null, expected: string): Promise<boolean> {
  if (!expected || given === null) return false;
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a[i] ^ b[i];
  return difference === 0;
}
