/**
 * @jest-environment node
 */
/// <reference types="node" />
import { findUncovered, stripSqlComments } from '../../scripts/check-db-coverage';

// Task 6.2 proof: every table, function and bucket is named in runnable pgTAP SQL.
const table = (schema: string, name: string) => ({ kind: 'table', schema, name });
const fn = (schema: string, name: string) => ({ kind: 'function', schema, name });
const bucket = (name: string) => ({ kind: 'bucket', schema: 'storage', name });

describe('findUncovered', () => {
  it('passes objects named with their schema', () => {
    const sql =
      "select * from public.groups; select private.join_group(u, g, null, now()); select 'avatars';";
    expect(
      findUncovered(
        [table('public', 'groups'), fn('private', 'join_group'), bucket('avatars')],
        [sql],
      ),
    ).toEqual([]);
  });

  it('reports objects no test names', () => {
    expect(findUncovered([fn('private', 'streak'), bucket('group-images')], ['select 1;'])).toEqual(
      [fn('private', 'streak'), bucket('group-images')],
    );
  });

  it('does not count a bare name or another schema', () => {
    expect(
      findUncovered([fn('public', 'leave_group')], ['select private.leave_group(u, g);']),
    ).toEqual([fn('public', 'leave_group')]);
    expect(findUncovered([fn('public', 'leave_group')], ['select leave_group(g);'])).toEqual([
      fn('public', 'leave_group'),
    ]);
  });

  it('does not count a longer name that starts the same way', () => {
    expect(findUncovered([fn('private', 'group_role')], ['select private.group_roles();'])).toEqual(
      [fn('private', 'group_role')],
    );
    expect(findUncovered([fn('private', 'streak')], ['select tests.private.streak();'])).toEqual([
      fn('private', 'streak'),
    ]);
  });

  it('ignores names that only appear in comments', () => {
    const sql = '-- covers private.streak\n/* and private.group_role */ select 1;';
    expect(
      findUncovered([fn('private', 'streak'), fn('private', 'group_role')], [sql]),
    ).toHaveLength(2);
  });

  it('matches a bucket only as a quoted id', () => {
    expect(findUncovered([bucket('avatars')], ['select * from public.avatars_meta;'])).toEqual([
      bucket('avatars'),
    ]);
  });

  it('searches across all the test files', () => {
    expect(
      findUncovered(
        [fn('private', 'a'), fn('private', 'b')],
        ['select private.a();', 'select private.b();'],
      ),
    ).toEqual([]);
  });
});

describe('stripSqlComments', () => {
  it('keeps SQL and removes line and block comments', () => {
    expect(stripSqlComments('select 1; -- note\n/* block\n */select 2;')).toBe(
      'select 1;  \n select 2;',
    );
  });
});
