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

/**
 * A calendar date's weekday (Lou's updates' "Did its today" chart, 2026-12-15): `narrow` gives
 * "M" for the bars, `long` gives "Monday" for screen readers. The date's own day, whatever the
 * phone's zone.
 */
export function weekdayOf(isoDate: string, width: 'narrow' | 'long', locale?: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: width, timeZone: 'UTC' }).format(
    new Date(`${isoDate}T12:00:00Z`),
  );
}

/** "November 2026": when an account was created (Profile, task 5.1), in the phone's zone. */
export function formatMemberSince(instant: string, locale?: string, timeZone?: string): string {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone }).format(
      date,
    );
  } catch {
    return new Intl.DateTimeFormat(locale, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  }
}

/**
 * "15 January 2027": a day written out in full, in the given time zone (6.1aa: the day a closed
 * account will be deleted, in the person's own time zone, as the email says it). Empty for a time
 * that isn't one; an unknown time zone falls back to UTC.
 */
export function formatLongDate(instant: string, locale?: string, timeZone?: string): string {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) return '';
  const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' };
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(date);
  }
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

/**
 * The day a run of group posts was written, on the seam above them (2026-12-15): "Today",
 * "Yesterday", then "Monday 14 December", with the year when it isn't this year. In the phone's
 * zone.
 */
export function daySeamLabel(
  instant: Date,
  current: Date,
  timeZone: string | undefined,
  locale?: string,
): string {
  const day = localDate(instant, timeZone);
  const today = localDate(current, timeZone);
  if (day === today) return 'Today';
  if (day === addDays(today, -1)) return 'Yesterday';
  const label = formatStudyDate(day, locale);
  return day.slice(0, 4) === today.slice(0, 4) ? label : `${label} ${day.slice(0, 4)}`;
}

/**
 * When a group post was written, as the feed shows it (task 4.3): "Just now", "5 min ago" within
 * the hour, then "Today, 8:15 am" / "Yesterday, 8:15 am", then "Sun 29 Nov, 8:15 am", all in the
 * phone's zone.
 */
export function postTimeLabel(
  instant: Date,
  current: Date,
  timeZone: string | undefined,
  locale?: string,
): string {
  const minutes = Math.floor((current.getTime() - instant.getTime()) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const zone = (() => {
    try {
      new Intl.DateTimeFormat('en', { timeZone }).format(instant);
      return timeZone;
    } catch {
      return 'UTC';
    }
  })();
  const time = new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: zone,
  })
    .format(instant)
    .replace(/\s?AM$/i, ' am')
    .replace(/\s?PM$/i, ' pm');
  const day = localDate(instant, zone);
  const today = localDate(current, zone);
  if (day === today) return `Today, ${time}`;
  if (day === addDays(today, -1)) return `Yesterday, ${time}`;
  const noon = new Date(`${day}T12:00:00Z`);
  const dayLabel = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
    .format(noon)
    .replace(',', '');
  return `${dayLabel}, ${time}`;
}

/**
 * Which study an "I did it" was about, for "Amy put … into practice" (6.1f, R13), from the phone's
 * today: "today’s study", "yesterday’s study", "tomorrow’s study", the weekday's within the past
 * week ("Wednesday’s study"), otherwise "the study for 3 December".
 */
export function practiceStudyLabel(
  studyDate: string,
  current: Date,
  timeZone: string | undefined,
  locale?: string,
): string {
  const today = localDate(current, timeZone);
  if (studyDate === today) return 'today’s study';
  if (studyDate === addDays(today, -1)) return 'yesterday’s study';
  if (studyDate === addDays(today, 1)) return 'tomorrow’s study';
  const noon = new Date(`${studyDate}T12:00:00Z`);
  if (studyDate < today && studyDate > addDays(today, -7)) {
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
      noon,
    );
    return `${weekday}’s study`;
  }
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone: 'UTC' }).format(noon);
  const month = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(noon);
  return `the study for ${day} ${month}`;
}

/** True while a post written at `createdAt` can still be edited (R6: 15 minutes). */
export function withinMinutes(createdAt: Date, current: Date, minutes: number): boolean {
  return current.getTime() - createdAt.getTime() < minutes * 60_000;
}

/** A wall-clock time of day (task 5.3: the daily reminder), in whole minutes. */
export type ClockTime = { hour: number; minute: number };

/**
 * Reads Postgres `time` text ("07:00:00", or "07:00") as a clock time; anything else gives null.
 */
export function parseClockTime(text: string): ClockTime | null {
  const match = /^(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(text);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

/** "07:30" for the database (`time` column). */
export function clockTimeText({ hour, minute }: ClockTime): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** "7:30 am" (or "07:30" in a 24-hour locale), as the phone would show it. */
export function formatClockTime({ hour, minute }: ClockTime, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2000, 0, 1, hour, minute)));
}

/** Today at that time on the phone's clock: the value a time picker starts from. */
export function clockTimeToday({ hour, minute }: ClockTime, today: Date = now()): Date {
  const date = new Date(today.getTime());
  date.setHours(hour, minute, 0, 0);
  return date;
}

/** The time of day a picker returned, on the phone's clock. */
export function clockTimeOf(date: Date): ClockTime {
  return { hour: date.getHours(), minute: date.getMinutes() };
}

/**
 * A span of calendar dates (the longest streak, 6.1aj): "3–9 November 2026",
 * "28 October – 3 November 2026", "28 December 2025 – 4 January 2026", or one date. The dates'
 * own days, whatever the phone's zone.
 */
export function formatDateSpan(startIso: string, endIso: string, locale?: string): string {
  const at = (iso: string) => new Date(`${iso}T12:00:00Z`);
  const part = (iso: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(at(iso));
  const day = (iso: string) => part(iso, { day: 'numeric' });
  const month = (iso: string) => part(iso, { month: 'long' });
  const year = (iso: string) => part(iso, { year: 'numeric' });
  const full = (iso: string) => `${day(iso)} ${month(iso)} ${year(iso)}`;
  if (startIso === endIso) return full(startIso);
  if (year(startIso) !== year(endIso)) return `${full(startIso)} – ${full(endIso)}`;
  if (month(startIso) !== month(endIso)) {
    return `${day(startIso)} ${month(startIso)} – ${full(endIso)}`;
  }
  return `${day(startIso)}–${full(endIso)}`;
}
