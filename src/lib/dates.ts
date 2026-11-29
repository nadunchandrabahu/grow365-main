/**
 * Date and time helpers (CLAUDE.md: all date logic goes through this file on the client).
 * Feature code never calls `new Date()`; it calls `now()` here, which tests replace with a fixed
 * instant. Dates on the wire are ISO calendar dates ('YYYY-MM-DD').
 */

/** The current instant. The only place the client reads the clock (tests mock it). */
export function now(): Date {
  return new Date();
}

/**
 * The phone's IANA timezone (e.g. "Australia/Sydney"), or undefined if the JS engine can't
 * tell. Sent as sign-up metadata; the server validates it and falls back to UTC (R1).
 * SPEC R1 names expo-localization for this; Hermes's Intl gives the same value without a new
 * native module, so that's used until a task needs expo-localization for something else.
 */
export function deviceTimeZone(): string | undefined {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof zone === 'string' && zone.length > 0 ? zone : undefined;
  } catch {
    return undefined;
  }
}

function partsIn(instant: Date, timeZone: string | undefined) {
  const format = (zone: string | undefined) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(instant);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = format(timeZone);
  } catch {
    parts = format('UTC'); // unknown zone: UTC, like the server (R1)
  }
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}

/** The calendar date ('YYYY-MM-DD') of an instant in a timezone. DST-safe (uses Intl). */
export function localDate(instant: Date, timeZone: string | undefined): string {
  return partsIn(instant, timeZone).date;
}

/** Adds whole days to an ISO date, in calendar terms (no timezone involved). */
export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** "Sunday 29 November": the study's own calendar date, whatever the phone's zone. */
export function formatStudyDate(isoDate: string, locale?: string): string {
  const date = new Date(`${isoDate}T12:00:00Z`);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
    date,
  );
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone: 'UTC' }).format(date);
  const month = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(date);
  return `${weekday} ${day} ${month}`;
}

export type RelativeDay = -1 | 0 | 1;

export function relativeDayLabel(day: number): 'Yesterday' | 'Today' | 'Tomorrow' {
  return day < 0 ? 'Yesterday' : day > 0 ? 'Tomorrow' : 'Today';
}

/** Morning until noon, afternoon until 6 pm, evening after (local time). */
export function greetingFor(instant: Date, timeZone: string | undefined): string {
  const { hour } = partsIn(instant, timeZone);
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

/** The parts of a journal entry's date the list shows, in the phone's zone (task 3.2). */
export type EntryDay = {
  /** 'YYYY-MM-DD' in the zone. */
  date: string;
  /** '2026-11': groups entries by month. */
  monthKey: string;
  /** 'November 2026'. */
  monthLabel: string;
  /** '29'. */
  dayOfMonth: string;
  /** 'Sun'. */
  weekdayShort: string;
  /** 'Sunday 29 November', as on Home. */
  full: string;
};

export function entryDay(instant: Date, timeZone: string | undefined, locale?: string): EntryDay {
  const date = localDate(instant, timeZone);
  const noon = new Date(`${date}T12:00:00Z`);
  const fmt = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(noon);
  return {
    date,
    monthKey: date.slice(0, 7),
    monthLabel: `${fmt({ month: 'long' })} ${date.slice(0, 4)}`,
    dayOfMonth: String(Number(date.slice(8, 10))),
    weekdayShort: fmt({ weekday: 'short' }),
    full: formatStudyDate(date, locale),
  };
}
