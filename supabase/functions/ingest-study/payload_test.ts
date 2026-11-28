import { assertEquals } from 'jsr:@std/assert@1.0.13';

import { normaliseExpressUrl, parseRequest } from './payload.ts';

const SAMPLE = 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh';

Deno.test('normaliseExpressUrl keeps a clean link as it is', () => {
  assertEquals(normaliseExpressUrl(SAMPLE), { ok: true, url: SAMPLE });
});

Deno.test('normaliseExpressUrl removes the query string, fragment and trailing slash', () => {
  assertEquals(normaliseExpressUrl(`${SAMPLE}/?utm_source=email&x=1#section-2`), {
    ok: true,
    url: SAMPLE,
  });
});

Deno.test('normaliseExpressUrl accepts every allowed host and both path forms', () => {
  assertEquals(normaliseExpressUrl('https://EXPRESS.adobe.com/page/AbC_123-x'), {
    ok: true,
    url: 'https://express.adobe.com/page/AbC_123-x',
  });
  assertEquals(normaliseExpressUrl('https://spark.adobe.com/page/OldStudy1/'), {
    ok: true,
    url: 'https://spark.adobe.com/page/OldStudy1',
  });
  assertEquals(normaliseExpressUrl('  https://new.express.adobe.com/page/x1  '), {
    ok: true,
    url: 'https://new.express.adobe.com/page/x1',
  });
});

Deno.test('normaliseExpressUrl rejects anything else with a plain message', () => {
  for (const bad of [
    'http://new.express.adobe.com/webpage/elcHmRtsp0EJh', // not https
    'https://evil.example.com/webpage/elcHmRtsp0EJh', // other host
    'https://new.express.adobe.com.evil.com/webpage/x', // look-alike host
    'https://adobe.com/webpage/x', // not an Express host
    'https://new.express.adobe.com/webpage/', // no id
    'https://new.express.adobe.com/webpage/abc/def', // extra path
    'https://new.express.adobe.com/other/abc', // wrong path
    'https://user:pw@new.express.adobe.com/webpage/abc', // credentials
    'https://new.express.adobe.com:8443/webpage/abc', // port
    'javascript:alert(1)',
    'not a link',
    '',
  ]) {
    const result = normaliseExpressUrl(bad);
    assertEquals(result.ok, false, bad);
    if (!result.ok) assertEquals(result.message.startsWith('The Adobe Express link'), true, bad);
  }
});

const VALID = {
  action: 'upsert',
  study_date: '2026-12-01',
  title: '  Walking in the Light ',
  express_url: `${SAMPLE}?share=1`,
  scripture_ref: ' 1 John 1:5–7 ',
  summary: 'A short summary.',
  source_row: 14,
};

Deno.test('parseRequest accepts an upsert and normalises it', () => {
  assertEquals(parseRequest(VALID), {
    ok: true,
    value: {
      action: 'upsert',
      study_date: '2026-12-01',
      title: 'Walking in the Light',
      express_url: SAMPLE,
      scripture_ref: '1 John 1:5–7',
      summary: 'A short summary.',
      is_published: true,
      source_row: 14,
      cover: 'none',
    },
  });
});

Deno.test('parseRequest turns blank optional fields into null and reads Unpublished', () => {
  const result = parseRequest({
    ...VALID,
    scripture_ref: '   ',
    summary: '',
    source_row: undefined,
    is_published: false,
  });
  assertEquals(result.ok && result.value.action === 'upsert' && result.value, {
    action: 'upsert',
    study_date: '2026-12-01',
    title: 'Walking in the Light',
    express_url: SAMPLE,
    scripture_ref: null,
    summary: null,
    is_published: false,
    source_row: null,
    cover: 'none',
  });
});

Deno.test('parseRequest needs a cover type when a cover file will be uploaded', () => {
  assertEquals(parseRequest({ ...VALID, cover: 'upload' }).ok, false);
  const ok = parseRequest({ ...VALID, cover: 'upload', cover_type: 'image/png' });
  assertEquals(ok.ok && ok.value.action === 'upsert' && ok.value.cover_type, 'image/png');
  assertEquals(parseRequest({ ...VALID, cover: 'upload', cover_type: 'image/gif' }).ok, false);
});

Deno.test('parseRequest explains each field problem in plain words', () => {
  const cases: [Record<string, unknown>, string][] = [
    [{ ...VALID, title: '' }, 'Study name is required (at most 120 characters).'],
    [{ ...VALID, title: 'x'.repeat(121) }, 'Study name is required (at most 120 characters).'],
    [{ ...VALID, study_date: '2026-02-30' }, 'Study date must be a real date (YYYY-MM-DD).'],
    [{ ...VALID, study_date: '01/12/2026' }, 'Study date must be a real date (YYYY-MM-DD).'],
    [{ ...VALID, summary: 'x'.repeat(301) }, 'Short summary must be at most 300 characters.'],
    [
      { ...VALID, scripture_ref: 'x'.repeat(201) },
      'Scripture reference must be at most 200 characters.',
    ],
    [{ ...VALID, source_row: 0 }, 'The row number is invalid.'],
  ];
  for (const [input, message] of cases) {
    assertEquals(parseRequest(input), { ok: false, message }, message);
  }
});

Deno.test('parseRequest rejects bad links, unknown actions and non-objects', () => {
  const badLink = parseRequest({ ...VALID, express_url: 'https://example.com/x' });
  assertEquals(badLink.ok, false);
  assertEquals(parseRequest({ ...VALID, action: 'delete' }).ok, false);
  assertEquals(parseRequest(null).ok, false);
  assertEquals(parseRequest('text').ok, false);
});

Deno.test('parseRequest accepts finalise_cover with a date and cover type', () => {
  assertEquals(
    parseRequest({ action: 'finalise_cover', study_date: '2026-12-01', cover_type: 'image/jpeg' }),
    {
      ok: true,
      value: { action: 'finalise_cover', study_date: '2026-12-01', cover_type: 'image/jpeg' },
    },
  );
  assertEquals(parseRequest({ action: 'finalise_cover', study_date: '2026-12-01' }).ok, false);
});
