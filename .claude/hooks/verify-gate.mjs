#!/usr/bin/env node
// Grow365 Stop hook: keeps Claude from finishing a turn while the fast checks fail.
//
// Runs when Claude finishes responding (configured in .claude/settings.json).
// - Does nothing until the app is scaffolded (no package.json, no verify:fast script, or no node_modules).
// - Fingerprints the watched source files; if nothing changed since the last green run, exits 0 at once.
// - Otherwise runs `npm run verify:fast`. Exit 0 if it passes; exit 2 with the failure tail on stderr if not,
//   which Claude Code feeds back to Claude so it keeps working.
// - If Claude is already continuing because of this hook (stop_hook_active), it lets Claude stop,
//   so a stubborn failure can't loop forever. CLAUDE.md requires Claude to report it honestly.
// - The human can skip it for exploratory sessions with GROW365_SKIP_VERIFY=1.
// Written in Node (not bash) so it behaves the same under Git Bash, cmd and PowerShell on Windows.

import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();

let input = {};
try {
  const raw = readFileSync(0, 'utf8');
  input = raw.trim() ? JSON.parse(raw) : {};
} catch {
  input = {};
}

if (input.stop_hook_active === true) process.exit(0);
if (process.env.GROW365_SKIP_VERIFY === '1') process.exit(0);

const pkgPath = join(root, 'package.json');
if (!existsSync(pkgPath)) process.exit(0);
let pkg;
try {
  pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
} catch {
  process.stderr.write('verify-gate: package.json is not valid JSON. Fix it before finishing.\n');
  process.exit(2);
}
if (!pkg.scripts || !pkg.scripts['verify:fast']) process.exit(0);
if (!existsSync(join(root, 'node_modules'))) process.exit(0);

const WATCH = [
  'src',
  'app',
  'supabase',
  'apps-script',
  'scripts',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'app.config.ts',
  'app.json',
  'eas.json',
  'babel.config.js',
  'metro.config.js',
  'jest.config.js',
  'eslint.config.js',
];
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.expo',
  'ios',
  'android',
  'dist',
  'build',
  'coverage',
  'artifacts',
  '.temp',
  '.branches',
]);

const hash = createHash('sha1');
function walk(path) {
  let st;
  try {
    st = statSync(path);
  } catch {
    return;
  }
  const rel = relative(root, path).split(sep).join('/');
  if (st.isDirectory()) {
    let names = [];
    try {
      names = readdirSync(path).sort();
    } catch {
      return;
    }
    for (const name of names) {
      if (SKIP_DIRS.has(name)) continue;
      walk(join(path, name));
    }
  } else if (st.isFile()) {
    hash.update(`${rel}|${st.size}|${Math.trunc(st.mtimeMs)}\n`);
  }
}
for (const entry of WATCH) walk(join(root, entry));
const fingerprint = hash.digest('hex');

const stateDir = join(root, '.claude', '.state');
const stampPath = join(stateDir, 'last-green');
try {
  if (existsSync(stampPath) && readFileSync(stampPath, 'utf8').trim() === fingerprint) process.exit(0);
} catch {
  // fall through and run the checks
}

const result = spawnSync('npm', ['run', '--silent', 'verify:fast'], {
  cwd: root,
  shell: true,
  encoding: 'utf8',
  timeout: 280_000,
  maxBuffer: 32 * 1024 * 1024,
  env: { ...process.env, CI: '1', FORCE_COLOR: '0' },
});

if (result.status === 0) {
  try {
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(stampPath, fingerprint);
  } catch {
    // a missing stamp only means the checks run again next time
  }
  process.exit(0);
}

const reason = result.error
  ? result.error.code === 'ETIMEDOUT'
    ? 'timed out after 280 s'
    : String(result.error.message || result.error)
  : `exit code ${result.status}`;
const tail = `${result.stdout || ''}\n${result.stderr || ''}`.trim().split(/\r?\n/).slice(-60).join('\n');
process.stderr.write(
  `verify-gate: \`npm run verify:fast\` failed (${reason}).\n` +
    'Fix the failures before finishing. If they cannot be fixed now, say so plainly to the human, ' +
    'mark the task BLOCKED in docs/PROGRESS.md, and do not tick it in docs/PLAN.md.\n' +
    '--- last lines of output ---\n' +
    `${tail}\n`,
);
process.exit(2);
