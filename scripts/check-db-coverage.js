#!/usr/bin/env node
// `npm run check:db-coverage`: confirms every table, view and function we own in the public and
// private schemas, and every Storage bucket, is named in at least one pgTAP file (task 6.2:
// "every table and function covered by pgTAP"). It reads the objects from the local database
// (Docker and `npx supabase start` must be running) and the tests from supabase/tests/.
// Comments in the tests don't count: an object has to appear in SQL that runs. Plain CommonJS so
// it runs with Node directly; types are in check-db-coverage.d.ts.

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const TESTS_DIR = path.join(ROOT, 'supabase', 'tests');

// Objects owned by extensions (pgTAP installs into public during tests) are left out.
const OBJECTS_SQL = `
select 'table', n.nspname, c.relname
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname in ('public', 'private') and c.relkind in ('r', 'p', 'v', 'm')
   and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
union
select 'function', n.nspname, p.proname
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname in ('public', 'private')
   and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
union
select 'bucket', 'storage', b.id from storage.buckets b
order by 1, 2, 3`;

/** Removes `--` line comments and block comments so only runnable SQL is searched. */
function stripSqlComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * @param {{ kind: string, schema: string, name: string }[]} objects
 * @param {string[]} testSources the text of each pgTAP file
 * @returns the objects no test names: tables and functions as schema.name, buckets as 'id'
 */
function findUncovered(objects, testSources) {
  const code = testSources.map(stripSqlComments).join('\n');
  return objects.filter((object) => {
    const pattern =
      object.kind === 'bucket'
        ? new RegExp(`'${escapeRegExp(object.name)}'`)
        : new RegExp(
            `(^|[^A-Za-z0-9_.])${escapeRegExp(object.schema)}\\.${escapeRegExp(object.name)}(?![A-Za-z0-9_])`,
            'i',
          );
    return !pattern.test(code);
  });
}

function readProjectId() {
  const config = fs.readFileSync(path.join(ROOT, 'supabase', 'config.toml'), 'utf8');
  const match = /^project_id\s*=\s*"([^"]+)"/m.exec(config);
  if (!match) throw new Error('project_id not found in supabase/config.toml');
  return match[1];
}

function readObjects() {
  const output = execFileSync(
    'docker',
    [
      'exec',
      `supabase_db_${readProjectId()}`,
      'psql',
      '-U',
      'postgres',
      '-At',
      '-F',
      '|',
      '-c',
      OBJECTS_SQL,
    ],
    { encoding: 'utf8' },
  );
  return output
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [kind, schema, name] = line.split('|');
      return { kind, schema, name };
    });
}

function main() {
  const objects = readObjects();
  const sources = fs
    .readdirSync(TESTS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .map((file) => fs.readFileSync(path.join(TESTS_DIR, file), 'utf8'));
  const uncovered = findUncovered(objects, sources);
  const counts = ['table', 'function', 'bucket']
    .map((kind) => `${objects.filter((object) => object.kind === kind).length} ${kind}s`)
    .join(', ');
  if (uncovered.length === 0) {
    console.log(`Every object is named in a pgTAP test (${counts}).`);
    return 0;
  }
  for (const object of uncovered) {
    console.log(
      `MISSING ${object.kind} ${object.kind === 'bucket' ? object.name : `${object.schema}.${object.name}`}`,
    );
  }
  console.log(
    `${uncovered.length} of ${objects.length} objects are not named in any pgTAP test (${counts}).`,
  );
  return 1;
}

module.exports = { findUncovered, stripSqlComments };

if (require.main === module) {
  process.exitCode = main();
}
