/**
 * @jest-environment node
 */
// Node's types for this test of a Node script (@types/node comes with Jest).
/// <reference types="node" />
import http from 'node:http';

import {
  createShiftServer,
  isLocalTarget,
  parseShiftDays,
  shiftSql,
  shiftStudyDates,
  socialSql,
  historySql,
  giveReadingHistory,
  parseHistoryDays,
  makeSocialAccount,
} from '../../scripts/shift-study-dates';

describe('parseShiftDays', () => {
  it('accepts whole numbers of days either way', () => {
    expect(parseShiftDays('-10')).toBe(-10);
    expect(parseShiftDays('+3')).toBe(3);
    expect(parseShiftDays(7)).toBe(7);
  });

  it.each(['0', '', 'abc', '1.5', '-10; drop table studies', '3651', '-3651', undefined, null])(
    'refuses %p',
    (value) => {
      expect(() => parseShiftDays(value)).toThrow();
    },
  );
});

describe('shiftSql', () => {
  it('moves the dates out of the way first, so the unique date never collides', () => {
    const sql = shiftSql(-10);
    expect(sql).toContain('set study_date = study_date + 100000;');
    expect(sql).toContain('set study_date = study_date - 100000 + (-10);');
    expect(sql.indexOf('+ 100000')).toBeLessThan(sql.indexOf('- 100000'));
    expect(sql.startsWith('do $$')).toBe(true);
  });

  it('only builds SQL from a validated number', () => {
    expect(() => shiftSql(Number.NaN)).toThrow();
    expect(() => shiftSql(0)).toThrow();
  });
});

describe('isLocalTarget', () => {
  it('accepts the CLI’s local target line', () => {
    expect(
      isLocalTarget('Target: local stack (127.0.0.1:54322) · default; pass --remote for X\n'),
    ).toBe(true);
    expect(isLocalTarget('noise\nTarget: local stack (localhost:54322)\n')).toBe(true);
  });

  it('refuses a remote target or a missing line', () => {
    expect(isLocalTarget('Target: remote project (abcdefgh)\n')).toBe(false);
    expect(isLocalTarget('Target: local stack (10.1.2.3:5432)\n')).toBe(false);
    expect(isLocalTarget('')).toBe(false);
  });
});

describe('shiftStudyDates', () => {
  it('checks the target with a harmless query before changing anything', () => {
    const run = jest.fn((_sql: string) => '');
    shiftStudyDates(-10, run);
    expect(run.mock.calls.map(([sql]) => sql)).toEqual(['select 1', shiftSql(-10)]);
  });

  it('changes nothing when the target check throws', () => {
    const run = jest.fn((sql: string) => {
      if (sql === 'select 1') throw new Error('Refusing');
      return '';
    });
    expect(() => shiftStudyDates(-10, run)).toThrow('Refusing');
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe('createShiftServer', () => {
  // node:http, not fetch: the test setup replaces fetch.
  function request(port: number, path: string, method = 'POST') {
    return new Promise<{ status: number | undefined; body: string }>((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path, method, agent: false }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode, body }));
      });
      req.on('error', reject);
      req.end();
    });
  }
  const post = (port: number, path: string) => request(port, path);

  it('shifts on a request with the token, and undoes the net shift on close', async () => {
    const shift = jest.fn();
    const shifts = createShiftServer({ token: 'abc123', shift });
    const port = await shifts.listen();
    expect(await post(port, '/abc123/shift?days=-10')).toEqual({
      status: 200,
      body: JSON.stringify({ net: -10 }),
    });
    expect(await post(port, '/abc123/shift?days=3')).toMatchObject({ status: 200 });
    expect(shifts.netShift()).toBe(-7);
    await shifts.close();
    expect(shift.mock.calls).toEqual([[-10], [3], [7]]);
  });

  it('resets to where the run started, and resetting again changes nothing', async () => {
    const shift = jest.fn();
    const shifts = createShiftServer({ token: 'abc123', shift });
    const port = await shifts.listen();
    await post(port, '/abc123/shift?days=-10');
    expect(await post(port, '/abc123/reset')).toEqual({
      status: 200,
      body: JSON.stringify({ net: 0 }),
    });
    expect((await post(port, '/abc123/reset')).status).toBe(200);
    await shifts.close();
    expect(shift.mock.calls).toEqual([[-10], [10]]);
  });

  it('ignores requests without the token, and refuses bad days', async () => {
    const shift = jest.fn();
    const shifts = createShiftServer({ token: 'abc123', shift });
    const port = await shifts.listen();
    expect((await post(port, '/wrong/shift?days=-10')).status).toBe(404);
    expect((await post(port, '/abc123/other')).status).toBe(404);
    expect((await post(port, '/abc123x/shift?days=-10')).status).toBe(404);
    expect((await post(port, '/abc123/shift?days=zero')).status).toBe(400);
    expect((await request(port, '/abc123/shift?days=-10', 'GET')).status).toBe(404);
    await shifts.close();
    expect(shift).not.toHaveBeenCalled();
  });

  it('turns an e2e account into a new social account on request (task 6.1)', async () => {
    const social = jest.fn();
    const shifts = createShiftServer({ token: 'abc123', shift: jest.fn(), social });
    const port = await shifts.listen();
    expect(
      (await post(port, '/abc123/social?email=e2e.1764560000000%40test.local&provider=google'))
        .status,
    ).toBe(200);
    expect((await post(port, '/wrong/social?email=x&provider=google')).status).toBe(404);
    await shifts.close();
    expect(social.mock.calls).toEqual([['e2e.1764560000000@test.local', 'google']]);
  });

  it('gives an e2e account a reading history on request (6.1aj)', async () => {
    const history = jest.fn();
    const shifts = createShiftServer({ token: 'abc123', shift: jest.fn(), history });
    const port = await shifts.listen();
    expect(
      (await post(port, '/abc123/history?email=e2e.1764560000000%40test.local&days=-9,-8,0'))
        .status,
    ).toBe(200);
    expect((await post(port, '/wrong/history?email=x&days=0')).status).toBe(404);
    await shifts.close();
    expect(history.mock.calls).toEqual([['e2e.1764560000000@test.local', '-9,-8,0']]);
  });

  it('listens only on 127.0.0.1', async () => {
    const shifts = createShiftServer({ token: 't', shift: jest.fn() });
    await shifts.listen();
    expect(shifts.server.address()).toMatchObject({ address: '127.0.0.1' });
    await shifts.close();
  });
});

describe('socialSql (task 6.1)', () => {
  it('sets the provider and clears the Terms for one e2e account', () => {
    const sql = socialSql('e2e.1764560000000@test.local', 'facebook');
    expect(sql).toContain("where email = 'e2e.1764560000000@test.local'");
    expect(sql).toContain(
      "jsonb_build_object('provider', 'facebook', 'providers', jsonb_build_array('facebook'))",
    );
    expect(sql).toContain('update public.profiles set terms_accepted_at = null');
  });

  it.each([
    ['alice@test.local', 'google'],
    ["e2e.1764560000000@test.local'; drop table x; --", 'google'],
    ['e2e.1764560000000@test.local', 'email'],
    ['e2e.1764560000000@test.local', "google'"],
    [null, 'google'],
  ])('refuses %j / %j', (email, provider) => {
    expect(() => socialSql(email, provider)).toThrow();
  });

  it('checks the target is local before changing anything', () => {
    const run = jest.fn(() => '');
    makeSocialAccount('e2e.1764560000000@test.local', 'google', run);
    expect(run.mock.calls[0]).toEqual(['select 1']);
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe('historySql (6.1aj)', () => {
  it('finishes the study of each given day before the account’s today, for one e2e account', () => {
    const sql = historySql('e2e.1764560000000@test.local', '-9,-8,-1,0');
    expect(sql).toContain("where email = 'e2e.1764560000000@test.local'");
    expect(sql).toContain('v_today := private.local_date(v_id, now());');
    expect(sql).toContain('unnest(array[-9,-8,-1,0]::int[])');
    expect(sql).toMatch(/^do \$\$/);
    expect(sql).toMatch(/end \$\$;$/);
  });

  it('reads days as whole numbers up to today, each once', () => {
    expect(parseHistoryDays('-3,-2,0')).toEqual([-3, -2, 0]);
    expect(() => parseHistoryDays('1')).toThrow();
    expect(() => parseHistoryDays('-61')).toThrow();
    expect(() => parseHistoryDays('-1,-1')).toThrow();
    expect(() => parseHistoryDays('-1; drop table x')).toThrow();
    expect(() => parseHistoryDays('')).toThrow();
  });

  it.each([
    ['alice@test.local', '-1'],
    ["e2e.1764560000000@test.local'; drop table x; --", '-1'],
    [null, '-1'],
  ])('refuses %j', (email, days) => {
    expect(() => historySql(email, days)).toThrow();
  });

  it('checks the target is local before changing anything', () => {
    const run = jest.fn(() => '');
    giveReadingHistory('e2e.1764560000000@test.local', '-2,-1', run);
    expect(run.mock.calls[0]).toEqual(['select 1']);
    expect(run).toHaveBeenCalledTimes(2);
  });
});
