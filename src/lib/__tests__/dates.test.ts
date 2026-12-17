import {
  addDays,
  daySeamLabel,
  formatDateSpan,
  formatLongDate,
  formatStudyDate,
  greetingFor,
  localDate,
  relativeDayLabel,
  weekdayOf,
} from '@/lib/dates';
import * as datesModule from '@/lib/dates';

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

describe('daySeamLabel', () => {
  const now = new Date('2026-12-15T09:00:00Z');

  it('says Today, Yesterday, then the day, with the year only when it isn’t this year', () => {
    expect(daySeamLabel(new Date('2026-12-15T01:00:00Z'), now, 'UTC', 'en-GB')).toBe('Today');
    expect(daySeamLabel(new Date('2026-12-14T23:30:00Z'), now, 'UTC', 'en-GB')).toBe('Yesterday');
    expect(daySeamLabel(new Date('2026-12-13T08:00:00Z'), now, 'UTC', 'en-GB')).toBe(
      'Sunday 13 December',
    );
    expect(daySeamLabel(new Date('2025-12-20T08:00:00Z'), now, 'UTC', 'en-GB')).toBe(
      'Saturday 20 December 2025',
    );
  });

  it('uses the phone’s zone (UTC+14 and UTC-10 against UTC)', () => {
    // At 09:00 UTC on 15 Dec it is 23:00 on 15 Dec in Kiritimati and 23:00 on 14 Dec in Honolulu.
    const noonUtc = new Date('2026-12-14T12:00:00Z'); // 15 Dec 02:00 / 14 Dec 02:00
    expect(daySeamLabel(noonUtc, now, 'UTC', 'en-GB')).toBe('Yesterday');
    expect(daySeamLabel(noonUtc, now, 'Pacific/Kiritimati', 'en-GB')).toBe('Today');
    expect(daySeamLabel(noonUtc, now, 'Pacific/Honolulu', 'en-GB')).toBe('Today');
    const earlier = new Date('2026-12-13T20:00:00Z'); // 14 Dec 10:00 / 13 Dec 10:00
    expect(daySeamLabel(earlier, now, 'UTC', 'en-GB')).toBe('Sunday 13 December');
    expect(daySeamLabel(earlier, now, 'Pacific/Kiritimati', 'en-GB')).toBe('Yesterday');
    expect(daySeamLabel(earlier, now, 'Pacific/Honolulu', 'en-GB')).toBe('Yesterday');
  });

  it('counts calendar days across a DST change', () => {
    const afterChange = new Date('2026-03-30T10:00:00Z');
    expect(
      daySeamLabel(new Date('2026-03-29T00:30:00Z'), afterChange, 'Europe/London', 'en-GB'),
    ).toBe('Yesterday');
  });
});

describe('weekdayOf', () => {
  it('gives the date’s own weekday, short for the bars and long for screen readers', () => {
    expect(weekdayOf('2026-12-14', 'narrow', 'en-GB')).toBe('M');
    expect(weekdayOf('2026-12-14', 'long', 'en-GB')).toBe('Monday');
    expect(weekdayOf('2026-12-20', 'long', 'en-GB')).toBe('Sunday');
  });

  it('is the same day whatever the phone’s zone (no shift at UTC+14 or UTC-10)', () => {
    expect(weekdayOf('2026-03-29', 'long', 'en-GB')).toBe('Sunday'); // a DST change in Europe
    expect(weekdayOf('2026-11-01', 'long', 'en-US')).toBe('Sunday'); // and in the US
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

describe('clock times (task 5.3: the daily reminder)', () => {
  it('reads Postgres time text and refuses anything else', () => {
    expect(datesModule.parseClockTime('07:00:00')).toEqual({ hour: 7, minute: 0 });
    expect(datesModule.parseClockTime('21:45')).toEqual({ hour: 21, minute: 45 });
    expect(datesModule.parseClockTime('23:59:59.5')).toEqual({ hour: 23, minute: 59 });
    for (const bad of ['', '7:00', '24:00', '12:60', 'noon', '07:00:00+10']) {
      expect(datesModule.parseClockTime(bad)).toBeNull();
    }
  });

  it('writes the database form with leading zeros', () => {
    expect(datesModule.clockTimeText({ hour: 7, minute: 5 })).toBe('07:05');
    expect(datesModule.clockTimeText({ hour: 21, minute: 30 })).toBe('21:30');
  });

  it('formats a time the way the locale shows it', () => {
    expect(datesModule.formatClockTime({ hour: 7, minute: 0 }, 'en-AU')).toMatch(/^7:00\s?am$/i);
    expect(datesModule.formatClockTime({ hour: 21, minute: 30 }, 'en-US')).toMatch(/^9:30\s?PM$/i);
    expect(datesModule.formatClockTime({ hour: 19, minute: 0 }, 'en-GB')).toBe('19:00');
  });

  it('turns a clock time into today on the phone’s clock and back', () => {
    const today = new Date(2026, 11, 1, 15, 12, 40);
    const picked = datesModule.clockTimeToday({ hour: 6, minute: 45 }, today);
    expect([picked.getFullYear(), picked.getMonth(), picked.getDate()]).toEqual([2026, 11, 1]);
    expect(datesModule.clockTimeOf(picked)).toEqual({ hour: 6, minute: 45 });
    expect(picked.getSeconds()).toBe(0);
  });
});

describe('practiceStudyLabel (6.1f: "Amy put … into practice")', () => {
  const { practiceStudyLabel } = datesModule;
  // 2026-12-13 10:30 UTC: Sunday 13 Dec in UTC, Monday 14 Dec at UTC+14, Sunday 13 Dec at UTC-10.
  const current = new Date('2026-12-13T10:30:00Z');

  it('names today, yesterday and tomorrow in the phone’s zone', () => {
    expect(practiceStudyLabel('2026-12-13', current, 'UTC')).toBe('today’s study');
    expect(practiceStudyLabel('2026-12-12', current, 'UTC')).toBe('yesterday’s study');
    expect(practiceStudyLabel('2026-12-14', current, 'UTC')).toBe('tomorrow’s study');
  });

  it('follows the phone’s day at UTC+14 and UTC-10', () => {
    expect(practiceStudyLabel('2026-12-14', current, 'Pacific/Kiritimati')).toBe('today’s study');
    expect(practiceStudyLabel('2026-12-13', current, 'Pacific/Kiritimati')).toBe(
      'yesterday’s study',
    );
    expect(practiceStudyLabel('2026-12-13', current, 'Pacific/Honolulu')).toBe('today’s study');
    expect(practiceStudyLabel('2026-12-14', current, 'Pacific/Honolulu')).toBe('tomorrow’s study');
  });

  it('uses the weekday within the past week, then the date', () => {
    expect(practiceStudyLabel('2026-12-09', current, 'UTC')).toBe('Wednesday’s study');
    expect(practiceStudyLabel('2026-12-07', current, 'UTC')).toBe('Monday’s study');
    // A week ago is the same weekday as today, so it gets its date.
    expect(practiceStudyLabel('2026-12-06', current, 'UTC')).toBe('the study for 6 December');
    expect(practiceStudyLabel('2026-10-01', current, 'UTC')).toBe('the study for 1 October');
    expect(practiceStudyLabel('2026-12-20', current, 'UTC')).toBe('the study for 20 December');
  });

  it('counts calendar days across a DST change (Sydney, 5 April 2026)', () => {
    const after = new Date('2026-04-06T01:00:00Z'); // Monday 6 April, 11 am AEST
    expect(practiceStudyLabel('2026-04-05', after, 'Australia/Sydney')).toBe('yesterday’s study');
    expect(practiceStudyLabel('2026-04-01', after, 'Australia/Sydney')).toBe('Wednesday’s study');
  });
});

// 6.1aa: the day a closed account will be deleted, in the person's own time zone.
describe('formatLongDate', () => {
  const instant = '2027-01-14T11:30:00Z';

  it('writes the day in the given time zone (UTC+14, UTC−10)', () => {
    expect(formatLongDate(instant, 'en-GB', 'Pacific/Kiritimati')).toBe('15 January 2027');
    expect(formatLongDate(instant, 'en-GB', 'Pacific/Honolulu')).toBe('14 January 2027');
    expect(formatLongDate(instant, 'en-US', 'UTC')).toBe('January 14, 2027');
  });

  it('crosses a DST change by the clock of that day', () => {
    // 00:30 UTC on 31 March 2027 is 01:30 in London (BST began on the 28th), 30 March in New York.
    expect(formatLongDate('2027-03-31T00:30:00Z', 'en-GB', 'Europe/London')).toBe('31 March 2027');
    expect(formatLongDate('2027-03-31T00:30:00Z', 'en-GB', 'America/New_York')).toBe(
      '30 March 2027',
    );
  });

  it('falls back to UTC for an unknown zone, and is empty for a bad time', () => {
    expect(formatLongDate(instant, 'en-GB', 'Not/AZone')).toBe('14 January 2027');
    expect(formatLongDate('not a time', 'en-GB', 'UTC')).toBe('');
  });
});

describe('formatDateSpan (the longest streak, 6.1aj)', () => {
  it('writes a span once per shared month and year', () => {
    expect(formatDateSpan('2026-11-03', '2026-11-09', 'en-GB')).toBe('3–9 November 2026');
    expect(formatDateSpan('2026-10-28', '2026-11-03', 'en-GB')).toBe(
      '28 October – 3 November 2026',
    );
    expect(formatDateSpan('2025-12-28', '2026-01-04', 'en-GB')).toBe(
      '28 December 2025 – 4 January 2026',
    );
    expect(formatDateSpan('2026-11-03', '2026-11-03', 'en-GB')).toBe('3 November 2026');
  });
});
