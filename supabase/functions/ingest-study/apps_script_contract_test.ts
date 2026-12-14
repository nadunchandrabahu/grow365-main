import { assertEquals } from 'jsr:@std/assert@1.0.13';

import { parseRequest } from './payload.ts';

// Contract between apps-script/Code.gs (task 2.3) and this function: the body Code.gs builds from
// a Sheet row must pass this function's parser. Loads Code.gs as-is; a renamed field on either
// side fails here.
const source = await Deno.readTextFile(new URL('../../../apps-script/Code.gs', import.meta.url));
const load = new Function(
  'Utilities',
  `${source}\nreturn { columnIndex: columnIndex, buildPayload: buildPayload };`,
) as (utilities: unknown) => {
  columnIndex: (header: string[]) => Record<string, number>;
  buildPayload: (
    row: unknown[],
    index: Record<string, number>,
    rowNumber: number,
    tz: string,
  ) => Record<string, unknown>;
};
const gs = load({ Charset: { UTF_8: 'UTF-8' }, formatDate: () => '' });

const HEADER = [
  'Timestamp',
  'Study date',
  'Study name',
  'Adobe Express link',
  'Cover image',
  'Scripture reference',
  'Short summary',
  'Status',
  'Sync status',
  'Synced at',
  'Error',
];

Deno.test('a Sheet row built by Code.gs passes ingest-study validation', () => {
  const index = gs.columnIndex(HEADER);
  const row = [
    '',
    '2026-12-01',
    ' Walking in the Light ',
    'https://new.express.adobe.com/webpage/elcHmRtsp0EJh?x=1',
    '',
    ' 1 John 1:5-7 ',
    '',
    'Published',
    '',
    '',
    '',
  ];
  const result = parseRequest(gs.buildPayload(row, index, 9, 'UTC'));
  assertEquals(result, {
    ok: true,
    value: {
      action: 'upsert',
      study_date: '2026-12-01',
      title: 'Walking in the Light',
      express_url: 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh',
      scripture_ref: '1 John 1:5-7',
      summary: null,
      special: null,
      is_published: true,
      source_row: 9,
      cover: 'none',
    },
  });
});

Deno.test('an Unpublished row with an uploaded cover passes validation', () => {
  const index = gs.columnIndex(HEADER);
  const row = [
    '',
    '2026-12-02',
    'Second',
    'https://new.express.adobe.com/webpage/abc',
    'x',
    '',
    'Summary',
    'Unpublished',
    '',
    '',
    '',
  ];
  const body = {
    ...gs.buildPayload(row, index, 10, 'UTC'),
    cover: 'upload',
    cover_type: 'image/png',
  };
  const result = parseRequest(body);
  assertEquals(
    result.ok &&
      result.value.action === 'upsert' && [result.value.is_published, result.value.cover],
    [false, 'upload'],
  );
});

Deno.test('an empty date from the Sheet is reported in plain words', () => {
  const index = gs.columnIndex(HEADER);
  const row = [
    '',
    '',
    'No date',
    'https://new.express.adobe.com/webpage/abc',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
  ];
  assertEquals(parseRequest(gs.buildPayload(row, index, 11, 'UTC')), {
    ok: false,
    message: 'Study date must be a real date (YYYY-MM-DD).',
  });
});

// 6.1g: the Form's "Special" question (an optional column; the rows above have none).
Deno.test('the Special answer from the Sheet reaches ingest-study', () => {
  const header = [...HEADER.slice(0, 7), 'Special', ...HEADER.slice(7)];
  const index = gs.columnIndex(header);
  const row = (special: string) => [
    '',
    '2026-12-25',
    'The Word became flesh',
    'https://new.express.adobe.com/webpage/abc',
    '',
    '',
    '',
    special,
    'Published',
    '',
    '',
    '',
  ];
  const special = (answer: string) => {
    const result = parseRequest(gs.buildPayload(row(answer), index, 12, 'UTC'));
    return result.ok && result.value.action === 'upsert' ? result.value.special : 'invalid';
  };
  assertEquals(special('Christmas'), 'Christmas');
  assertEquals(special('No'), null);
  assertEquals(special(''), null);
});
