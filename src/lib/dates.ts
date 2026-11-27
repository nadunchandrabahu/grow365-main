/**
 * Date and time helpers (CLAUDE.md: all date logic goes through this file on the client).
 * Task 2.x adds local today / yesterday / tomorrow with an injectable clock.
 */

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
