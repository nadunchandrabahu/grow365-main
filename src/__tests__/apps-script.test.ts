/**
 * @jest-environment node
 */
/// <reference types="node" />
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

// Task 2.3: the pure parts of apps-script/Code.gs, loaded as-is into a sandbox with stand-ins for
// the Google services they use. Utilities.computeHmacSha256Signature returns *signed* bytes in
// Apps Script (−128…127), so the stand-in does too.

type CodeGs = {
  bytesToHex: (bytes: number[]) => string;
  signBody: (secret: string, timestamp: string, body: string) => string;
  toIsoDate: (value: unknown, timeZone: string) => string;
  driveFileId: (cell: unknown) => string;
  columnIndex: (header: string[]) => Record<string, number>;
  buildPayload: (
    row: unknown[],
    index: Record<string, number>,
    rowNumber: number,
    timeZone: string,
  ) => Record<string, unknown>;
  describeResult: (response: unknown) => string;
  HEADERS: Record<string, string>;
  MAX_COVER_BYTES: number;
};

const root = path.join(__dirname, '..', '..');
const source = fs.readFileSync(path.join(root, 'apps-script', 'Code.gs'), 'utf8');

function load(): CodeGs {
  const Utilities = {
    Charset: { UTF_8: 'UTF-8' },
    computeHmacSha256Signature(value: string, key: string, charset: string) {
      if (charset !== 'UTF-8') throw new Error('expected UTF-8');
      const digest = crypto
        .createHmac('sha256', Buffer.from(key, 'utf8'))
        .update(Buffer.from(value, 'utf8'))
        .digest();
      return Array.from(digest, (b) => (b > 127 ? b - 256 : b));
    },
    formatDate(date: Date, timeZone: string, format: string) {
      if (format !== 'yyyy-MM-dd') throw new Error('unexpected format');
      return new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(date);
    },
  };
  const context = vm.createContext({ Utilities, Date, JSON, Math, String, Number });
  vm.runInContext(
    `${source}\nthis.__exports = { bytesToHex, signBody, toIsoDate, driveFileId, columnIndex, buildPayload, describeResult, HEADERS, MAX_COVER_BYTES };`,
    context,
  );
  return (context as unknown as { __exports: CodeGs }).__exports;
}

const gs = load();
const vector = JSON.parse(
  fs.readFileSync(
    path.join(root, 'supabase', 'functions', 'ingest-study', 'fixtures', 'hmac-vector.json'),
    'utf8',
  ),
) as { secret: string; timestamp: string; body: string; signature: string };

describe('Apps Script signing', () => {
  it('matches the shared test vector used by ingest-study', () => {
    expect(gs.signBody(vector.secret, vector.timestamp, vector.body)).toBe(vector.signature);
  });

  it('signs non-ASCII titles as UTF-8, like the server', () => {
    const body = JSON.stringify({ title: 'Psalm 23 – “The Lord is my shepherd” · café' });
    const expected = crypto
      .createHmac('sha256', 's3cret')
      .update(`1795800000.${body}`)
      .digest('hex');
    expect(gs.signBody('s3cret', '1795800000', body)).toBe(expected);
  });

  it('turns signed bytes into lower-case hex', () => {
    expect(gs.bytesToHex([0, 15, 16, 127, -128, -1])).toBe('000f107f80ff');
  });
});

describe('Apps Script row handling', () => {
  const header = [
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

  it('finds columns by header text, in any order', () => {
    const index = gs.columnIndex(header);
    expect(index).toMatchObject({ date: 1, title: 2, link: 3, cover: 4, status: 7, error: 10 });
    const shuffled = gs.columnIndex([...header].reverse());
    expect(shuffled.title).toBe(header.length - 1 - 2);
  });

  it('ignores capital letters, extra spaces and a trailing * or : in titles (2.3 fix)', () => {
    const typed = [
      'Timestamp',
      ' Study Date ',
      'Study  name:',
      'Adobe Express Link *',
      'cover image',
      'Scripture Reference',
      'SHORT SUMMARY',
      'status',
      'Sync Status',
      'synced at',
      'error',
    ];
    expect(gs.columnIndex(typed)).toMatchObject({
      date: 1,
      title: 2,
      link: 3,
      cover: 4,
      summary: 6,
      error: 10,
    });
  });

  it('names the titles it found when a required column is missing', () => {
    const header = [
      'Timestamp',
      'Study date',
      'Study name',
      'Link to the study',
      'Status',
      'Sync status',
      'Synced at',
      'Error',
    ];
    expect(() => gs.columnIndex(header)).toThrow(
      'The Sheet has no "Adobe Express link" column. Rename the Form question to exactly "Adobe Express link". Columns found: Timestamp, Study date, Study name, Link to the study, Status, Sync status, Synced at, Error.',
    );
  });

  it('allows the optional form questions to be missing, but not the required ones', () => {
    const minimal = [
      'Study date',
      'Study name',
      'Adobe Express link',
      'Status',
      'Sync status',
      'Synced at',
      'Error',
    ];
    expect(gs.columnIndex(minimal)).toMatchObject({ cover: -1, scripture: -1, summary: -1 });
    expect(() => gs.columnIndex(minimal.filter((h) => h !== 'Sync status'))).toThrow(
      'The Sheet has no "Sync status" column. Run Grow365 → Set up.',
    );
  });

  it('reads Form dates in the spreadsheet time zone', () => {
    // A Form date answer is midnight in the Sheet's zone: 1 Dec in Sydney is 30 Nov in UTC.
    const sydneyMidnight = new Date('2026-11-30T13:00:00Z');
    expect(gs.toIsoDate(sydneyMidnight, 'Australia/Sydney')).toBe('2026-12-01');
    expect(gs.toIsoDate('2026-12-01', 'UTC')).toBe('2026-12-01');
    expect(gs.toIsoDate('1/12/2026', 'UTC')).toBe('');
    expect(gs.toIsoDate('', 'UTC')).toBe('');
    expect(gs.toIsoDate(new Date('invalid'), 'UTC')).toBe('');
  });

  it('extracts the Drive file id from a Form upload cell', () => {
    const id = '1AbCdEfGhIjKlMnOpQrStUvWxYz_-123';
    expect(gs.driveFileId(`https://drive.google.com/open?id=${id}`)).toBe(id);
    expect(gs.driveFileId(`https://drive.google.com/file/d/${id}/view`)).toBe(id);
    expect(
      gs.driveFileId(
        `https://drive.google.com/open?id=${id}, https://drive.google.com/open?id=2Other_${id}`,
      ),
    ).toBe(id);
    expect(gs.driveFileId('')).toBe('');
    expect(gs.driveFileId(null)).toBe('');
  });

  it('builds the ingest-study body from a row', () => {
    const index = gs.columnIndex(header);
    const row = [
      new Date(),
      new Date('2026-11-30T13:00:00Z'),
      '  Walking in the Light ',
      ' https://new.express.adobe.com/webpage/elcHmRtsp0EJh ',
      '',
      '1 John 1:5-7',
      '',
      'Unpublished',
      '',
      '',
      '',
    ];
    expect(gs.buildPayload(row, index, 7, 'Australia/Sydney')).toEqual({
      action: 'upsert',
      study_date: '2026-12-01',
      title: 'Walking in the Light',
      express_url: 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh',
      scripture_ref: '1 John 1:5-7',
      summary: '',
      // 6.1g: no Special column in this Sheet, so blank (ingest-study reads it as a daily study).
      special: '',
      is_published: false,
      source_row: 7,
      cover: 'none',
    });
    const published = [...row];
    published[7] = '';
    expect(gs.buildPayload(published, index, 7, 'Australia/Sydney').is_published).toBe(true);
  });

  it('writes the server’s plain message, or its warnings, into the Error column', () => {
    expect(
      gs.describeResult({ error: { code: 'INVALID_INPUT', message: 'Study name is required.' } }),
    ).toBe('Study name is required.');
    expect(gs.describeResult({ status: 'created', warnings: [] })).toBe('');
    expect(
      gs.describeResult({
        status: 'created',
        warnings: [
          { code: 'A', message: 'First.' },
          { code: 'B', message: 'Second.' },
        ],
      }),
    ).toBe('First. Second.');
  });
});

describe('Apps Script cover limit', () => {
  it('accepts cover files up to 5 MB, like the server (raised from 3 MB, 2026-11-29)', () => {
    expect(gs.MAX_COVER_BYTES).toBe(5 * 1024 * 1024);
  });
});

describe('Apps Script secrets', () => {
  it('keeps the endpoint and secret in Script Properties, never in the code', () => {
    // A real project URL has a 20-character ref; the doc comment's <project> placeholder is fine.
    expect(source).not.toMatch(
      /[a-z0-9]{20}\.supabase\.co|sb_secret_|sb_publishable_|[0-9a-f]{64}/i,
    );
    expect(source).toContain("getProperty('INGEST_URL')");
    expect(source).toContain("getProperty('INGEST_HMAC_SECRET')");
  });
});
