#!/usr/bin/env node
// Moves every study date in the LOCAL database by N days (SPEC §11), so an E2E flow can make
// time pass: `node scripts/shift-study-dates.js -10` makes today's study ten days old.
// `node scripts/shift-study-dates.js 10` moves them back.
//
// It only ever talks to the local stack: it runs `supabase db query` without --remote and
// refuses unless the CLI reports the local target. Ids don't change, so bookmarks, journal
// links and views stay attached to the same studies.
//
// During `npm run e2e` the wrapper also serves this on 127.0.0.1 for flows
// (.maestro/scripts/shift-study-dates.js), behind a random token, and undoes any shift a flow
// left behind when the run ends.
//
// The same local server also turns a throwaway e2e account into a "new Google account" (task
// 6.1): real Google, Apple and Facebook sign-ins can't reach the local stack, so a flow signs up
// with email, then asks for POST /<token>/social?email=e2e.<n>@test.local&provider=google, and
// signs in again to see what a first social sign-in sees (the Terms step).
// Plain CommonJS so it runs with Node directly; types are in shift-study-dates.d.ts.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const MAX_SHIFT_DAYS = 3650;

/**
 * @param {unknown} value
 * @returns {number} a whole number of days, not 0, at most ten years either way
 */
function parseShiftDays(value) {
  const text = String(value ?? '').trim();
  if (!/^[+-]?\d+$/.test(text)) throw new Error(`Days must be a whole number, got "${text}"`);
  const days = Number(text);
  if (days === 0 || Math.abs(days) > MAX_SHIFT_DAYS) {
    throw new Error(`Days must be between -${MAX_SHIFT_DAYS} and ${MAX_SHIFT_DAYS}, and not 0`);
  }
  return days;
}

/**
 * One atomic statement. study_date is unique, so the dates first move far out of the way and
 * then to their place; a single `+ N` could collide with a neighbour mid-update.
 * @param {number} days
 * @returns {string}
 */
function shiftSql(days) {
  const n = parseShiftDays(days);
  return [
    'do $$ begin',
    '  update public.studies set study_date = study_date + 100000;',
    `  update public.studies set study_date = study_date - 100000 + (${n});`,
    'end $$;',
  ].join('\n');
}

/**
 * The CLI names its target on stderr, e.g. "Target: local stack (127.0.0.1:54322) · default".
 * @param {string} stderr
 * @returns {boolean}
 */
function isLocalTarget(stderr) {
  return /^Target: local stack \((127\.0\.0\.1|localhost|\[::1\]):\d+\)/m.test(stderr);
}

/**
 * Runs SQL on the local database through the Supabase CLI. Throws unless the target is local.
 * @param {string} sql
 * @returns {string} stdout
 */
function runLocalQuery(sql) {
  // Through a file: cmd.exe can't pass a multi-line argument.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grow365-shift-'));
  const file = path.join(dir, 'query.sql');
  fs.writeFileSync(file, sql);
  const args = ['supabase', 'db', 'query', '--file', file];
  // npx is a .cmd on Windows, which Node only starts through cmd.exe.
  const [command, commandArgs] =
    process.platform === 'win32' ? ['cmd.exe', ['/d', '/c', 'npx', ...args]] : ['npx', args];
  const result = spawnSync(command, commandArgs, { encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true, force: true });
  if (result.error) throw result.error;
  const stderr = result.stderr ?? '';
  if (!isLocalTarget(stderr)) {
    // The exit status and signal (never the CLI's output) tell a refused target from a CLI that
    // didn't start, e.g. when the PC is out of memory.
    throw new Error(
      `Refusing: the Supabase CLI did not report the local stack as its target (exit ${String(result.status)}, signal ${String(result.signal)})`,
    );
  }
  if (result.status !== 0) throw new Error(`supabase db query failed: ${stderr.trim()}`);
  return result.stdout ?? '';
}

const SOCIAL_PROVIDERS = ['google', 'apple', 'facebook'];
/** Only the throwaway accounts .maestro/scripts/new-email.js makes. */
const E2E_EMAIL = /^e2e\.[0-9]{10,16}@test\.local$/;

/**
 * SQL that makes an e2e account look like a social sign-up that hasn't accepted the Terms:
 * provider in app_metadata (as Supabase Auth writes it) and no Terms on the profile.
 * @param {unknown} email
 * @param {unknown} provider
 * @returns {string}
 */
function socialSql(email, provider) {
  const address = String(email ?? '');
  const name = String(provider ?? '');
  if (!E2E_EMAIL.test(address)) throw new Error('Only e2e.<number>@test.local accounts');
  if (!SOCIAL_PROVIDERS.includes(name))
    throw new Error(`Provider must be one of ${SOCIAL_PROVIDERS.join(', ')}`);
  return [
    'do $$',
    'declare v_id uuid;',
    'begin',
    `  select id into v_id from auth.users where email = '${address}';`,
    "  if v_id is null then raise exception 'NO_SUCH_E2E_USER'; end if;",
    '  update auth.users',
    `     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)`,
    `       || jsonb_build_object('provider', '${name}', 'providers', jsonb_build_array('${name}'))`,
    '   where id = v_id;',
    '  update public.profiles set terms_accepted_at = null where id = v_id;',
    'end $$;',
  ].join('\n');
}

/**
 * @param {unknown} email
 * @param {unknown} provider
 * @param {(sql: string) => string} [run] for tests
 */
function makeSocialAccount(email, provider, run = runLocalQuery) {
  const sql = socialSql(email, provider);
  run('select 1');
  run(sql);
}

/** How far back a made-up reading history may reach (the local seed's studies start 10 days back). */
const MAX_HISTORY_DAYS = 60;

/**
 * "-9,-8,-1,0" → [-9, -8, -1, 0]: days before the account's today (0 is today), each once.
 * @param {unknown} value
 * @returns {number[]}
 */
function parseHistoryDays(value) {
  const text = String(value ?? '').trim();
  if (!/^-?\d+(,-?\d+)*$/.test(text)) throw new Error('Days must be like -9,-8,-1,0');
  const days = text.split(',').map(Number);
  if (days.some((day) => day > 0 || day < -MAX_HISTORY_DAYS)) {
    throw new Error(`Days must be between -${MAX_HISTORY_DAYS} and 0`);
  }
  if (new Set(days).size !== days.length) throw new Error('Each day once');
  return days;
}

/**
 * SQL that gives an e2e account a reading history (6.1aj): a finished read of the study on each
 * of the given days before its today, as if read on that day. The streak pages' flows need
 * streaks longer than the one day a flow can read.
 * @param {unknown} email
 * @param {unknown} days
 * @returns {string}
 */
function historySql(email, days) {
  const address = String(email ?? '');
  if (!E2E_EMAIL.test(address)) throw new Error('Only e2e.<number>@test.local accounts');
  const list = parseHistoryDays(days);
  return [
    'do $$',
    'declare v_id uuid; v_today date;',
    'begin',
    `  select id into v_id from auth.users where email = '${address}';`,
    "  if v_id is null then raise exception 'NO_SUCH_E2E_USER'; end if;",
    '  v_today := private.local_date(v_id, now());',
    '  insert into public.study_views',
    '    (user_id, study_id, read_on, first_viewed_at, last_viewed_at, total_seconds, completed, completed_at)',
    '  select v_id, s.id, s.study_date, now(), now(), 30, true, now()',
    '    from public.studies s',
    `   where s.study_date in (select v_today + d from unnest(array[${list.join(',')}]::int[]) d)`,
    '     and s.is_published',
    '  on conflict do nothing;',
    'end $$;',
  ].join('\n');
}

/**
 * @param {unknown} email
 * @param {unknown} days
 * @param {(sql: string) => string} [run] for tests
 */
function giveReadingHistory(email, days, run = runLocalQuery) {
  const sql = historySql(email, days);
  run('select 1');
  run(sql);
}

/**
 * @param {number} days
 * @param {(sql: string) => string} [run] for tests
 */
function shiftStudyDates(days, run = runLocalQuery) {
  // Prove the target is local with a harmless query before changing anything.
  run('select 1');
  run(shiftSql(days));
}

/**
 * A tiny local server for Maestro flows: POST /<token>/shift?days=N shifts the dates, and
 * POST /<token>/reset moves them back to where the run started.
 * POST /<token>/social?email=…&provider=… turns an e2e account into a new social one (6.1).
 * POST /<token>/history?email=…&days=-9,-8,… gives an e2e account a reading history (6.1aj).
 * Remembers the net shift so `revert()` can put the dates back when the run ends.
 * @param {{ token: string, shift?: (days: number) => void, social?: (email: unknown, provider: unknown) => void, history?: (email: unknown, days: unknown) => void }} options
 */
function createShiftServer({
  token,
  shift = shiftStudyDates,
  social = makeSocialAccount,
  history = giveReadingHistory,
}) {
  let net = 0;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const action = req.method === 'POST' ? url.pathname.slice(token.length + 2) : '';
    if (
      !url.pathname.startsWith(`/${token}/`) ||
      !['shift', 'reset', 'social', 'history'].includes(action)
    ) {
      res.writeHead(404).end();
      return;
    }
    try {
      if (action === 'social') {
        social(url.searchParams.get('email'), url.searchParams.get('provider'));
      } else if (action === 'history') {
        history(url.searchParams.get('email'), url.searchParams.get('days'));
      } else if (action === 'reset') {
        // Puts the dates back where the run found them (a flow's onFlowComplete).
        if (net !== 0) shift(-net);
        net = 0;
      } else {
        const days = parseShiftDays(url.searchParams.get('days'));
        shift(days);
        net += days;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ net }));
    } catch (error) {
      res
        .writeHead(400, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
    }
  });
  return {
    server,
    /** @returns {Promise<number>} the port it listens on (127.0.0.1 only) */
    listen: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
          const address = server.address();
          resolve(typeof address === 'object' && address ? address.port : 0);
        });
      }),
    netShift: () => net,
    /** Undoes whatever the flows left shifted, then stops listening. */
    close: () =>
      new Promise((resolve) => {
        if (net !== 0) {
          shift(-net);
          net = 0;
        }
        server.close(() => resolve(undefined));
        // Keep-alive sockets would hold close() open.
        server.closeAllConnections();
      }),
  };
}

if (require.main === module) {
  try {
    const days = parseShiftDays(process.argv[2]);
    shiftStudyDates(days);
    console.log(`shift-study-dates: moved every local study date by ${days} day(s)`);
  } catch (error) {
    console.error(`shift-study-dates: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

module.exports = {
  MAX_SHIFT_DAYS,
  parseShiftDays,
  shiftSql,
  isLocalTarget,
  shiftStudyDates,
  socialSql,
  makeSocialAccount,
  MAX_HISTORY_DAYS,
  parseHistoryDays,
  historySql,
  giveReadingHistory,
  createShiftServer,
};
