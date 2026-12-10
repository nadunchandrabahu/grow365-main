#!/usr/bin/env node
// node scripts/apple-client-secret.js --key <AuthKey_XXXX.p8> --team <Team ID> --key-id <Key ID> --client <Services ID> | Set-Clipboard
//
// (Run it with node, not an npm script: npm prints its own banner to stdout, which would end
// up in the clipboard with the secret.)
//
// Makes the client-secret JWT that the Supabase Apple provider asks for ("Secret Key (for
// OAuth)", SETUP §4b; task 6.1e). Android's Apple sign-in (the browser sheet) needs it; the
// iPhone's native sign-in doesn't. Apple allows at most six months, so make a new one before
// the printed expiry date.
//
// Runs only on this PC: the .p8 key is read from disk and never sent anywhere. The JWT goes to
// stdout and nothing else does, so pipe it straight to the clipboard and paste it into the
// dashboard (PowerShell: `... | Set-Clipboard`). Don't run it through Claude's `!` prefix: the output
// would land in the chat. Plain CommonJS so Node runs it directly; types are in the .d.ts.

const { createPrivateKey, sign } = require('node:crypto');
const { readFileSync } = require('node:fs');

/** Apple's limit is 15,777,000 seconds (about 182.6 days); 180 keeps clear of it. */
const MAX_DAYS = 180;
const DAY_SECONDS = 86400;

const APPLE_ID_10 = /^[A-Z0-9]{10}$/;
const SERVICES_ID = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

/** @param {unknown} value */
function base64url(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

/**
 * @param {{ privateKeyPem: string, teamId: string, keyId: string, clientId: string,
 *           nowMs: number, days: number }} input
 * @returns {{ token: string, expiresAt: Date }}
 */
function makeClientSecret({ privateKeyPem, teamId, keyId, clientId, nowMs, days }) {
  if (!APPLE_ID_10.test(teamId)) {
    throw new Error('Team ID should be 10 capital letters and digits (Membership details).');
  }
  if (!APPLE_ID_10.test(keyId)) {
    throw new Error('Key ID should be 10 capital letters and digits (Keys, or the .p8 file name).');
  }
  if (!SERVICES_ID.test(clientId)) {
    throw new Error('Services ID should look like net.grow365.app.dev.signin.');
  }
  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) {
    throw new Error(`Days must be a whole number between 1 and ${MAX_DAYS}.`);
  }

  let key;
  try {
    key = createPrivateKey(privateKeyPem);
  } catch {
    // Never include the key text in the message.
    throw new Error('Could not read the key. Use the AuthKey_XXXX.p8 file Apple gave you.');
  }
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('The key must be an EC P-256 key (a Sign in with Apple .p8 file).');
  }

  const iat = Math.floor(nowMs / 1000);
  const exp = iat + days * DAY_SECONDS;
  const signingInput = `${base64url({ alg: 'ES256', kid: keyId, typ: 'JWT' })}.${base64url({
    iss: teamId,
    iat,
    exp,
    aud: 'https://appleid.apple.com',
    sub: clientId,
  })}`;
  // JWS wants the raw 64-byte r||s signature, not DER.
  const signature = sign('sha256', Buffer.from(signingInput), {
    key,
    dsaEncoding: 'ieee-p1363',
  }).toString('base64url');

  return { token: `${signingInput}.${signature}`, expiresAt: new Date(exp * 1000) };
}

/**
 * @param {string[]} argv
 * @returns {{ keyPath: string, teamId: string, keyId: string, clientId: string, days: number }}
 */
function parseArgs(argv) {
  /** @type {Record<string, string>} */
  const flags = {};
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i];
    const value = argv[i + 1];
    if (!name?.startsWith('--') || value === undefined) {
      throw new Error(`Expected --flag value pairs, got "${name ?? ''}".`);
    }
    flags[name.slice(2)] = value;
  }
  const missing = ['key', 'team', 'key-id', 'client'].filter((name) => !flags[name]);
  if (missing.length > 0) {
    throw new Error(`Missing ${missing.map((name) => `--${name}`).join(', ')}.`);
  }
  return {
    keyPath: flags.key,
    teamId: flags.team,
    keyId: flags['key-id'],
    clientId: flags.client,
    days: flags.days === undefined ? MAX_DAYS : Number(flags.days),
  };
}

function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    let privateKeyPem;
    try {
      privateKeyPem = readFileSync(args.keyPath, 'utf8');
    } catch {
      throw new Error(`Could not open the key file: ${args.keyPath}`);
    }
    const { token, expiresAt } = makeClientSecret({
      privateKeyPem,
      teamId: args.teamId,
      keyId: args.keyId,
      clientId: args.clientId,
      nowMs: Date.now(),
      days: args.days,
    });
    process.stdout.write(token);
    process.stderr.write(
      `\nClient secret for ${args.clientId} made. It expires on ${expiresAt
        .toISOString()
        .slice(0, 10)}: make a new one before then.\n`,
    );
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${message}\n`);
    return 1;
  }
}

module.exports = { MAX_DAYS, makeClientSecret, parseArgs };

if (require.main === module) {
  process.exitCode = main();
}
