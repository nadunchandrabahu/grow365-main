import { addDays, formatStudyDate, greetingFor, localDate, relativeDayLabel } from '@/lib/dates';

// Task 2.4. Fixed instants only (CLAUDE.md): UTC+14, UTC−10 and a DST change are covered.
const T = new Date('2026-11-18T14:00:00Z');

describe('localDate', () => {
  it.each([
    ['UTC', '2026-11-18'],
    ['Australia/Sydney', '2026-11-19'], // UTC+11
    ['Pacific/Kiritimati', '2026-11-19'], // UTC+14
    ['Pacific/Honolulu', '2026-11-18'], // UTC−10
    ['America/Chicago', '2026-11-18'], // UTC−6
  ])('gives the local date in %s', (zone, expected) => {
    expect(localDate(T, zone)).toBe(expected);
  });

  it('follows daylight saving changes (SPEC §10.1 DST rows)', () => {
    expect(localDate(new Date('2026-11-02T05:30:00Z'), 'America/Chicago')).toBe('2026-11-01');
    expect(localDate(new Date('2026-10-03T13:30:00Z'), 'Australia/Sydney')).toBe('2026-10-03');
  });

  it('falls back to UTC for an unknown zone', () => {
    expect(localDate(new Date('2026-11-18T23:30:00Z'), 'Mars/Olympus_Mons')).toBe('2026-11-18');
  });
});

describe('addDays', () => {
  it('moves across month and year ends without timezone drift', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-11-18', 0)).toBe('2026-11-18');
  });
});

describe('formatStudyDate', () => {
  it('writes the day and date in words, independent of the phone’s zone', () => {
    expect(formatStudyDate('2026-11-29', 'en-AU')).toBe('Sunday 29 November');
    expect(formatStudyDate('2027-01-01', 'en-AU')).toBe('Friday 1 January');
  });
});

describe('relativeDayLabel', () => {
  it('names the three home days', () => {
    expect([-1, 0, 1].map(relativeDayLabel)).toEqual(['Yesterday', 'Today', 'Tomorrow']);
  });
});

describe('greetingFor', () => {
  it.each([
    ['2026-11-18T19:30:00Z', 'Australia/Sydney', 'Good morning'], // 06:30 local
    ['2026-11-19T01:00:00Z', 'Australia/Sydney', 'Good afternoon'], // 12:00 local
    ['2026-11-19T07:00:00Z', 'Australia/Sydney', 'Good evening'], // 18:00 local
    ['2026-11-18T14:00:00Z', 'Pacific/Kiritimati', 'Good morning'], // 04:00 local, early riser
    ['2026-11-18T14:00:00Z', 'Pacific/Honolulu', 'Good morning'], // 04:00 local
    ['2026-11-19T04:59:00Z', 'Pacific/Honolulu', 'Good evening'], // 18:59 local
  ])('at %s in %s says “%s”', (iso, zone, expected) => {
    expect(greetingFor(new Date(iso), zone)).toBe(expected);
  });
});
