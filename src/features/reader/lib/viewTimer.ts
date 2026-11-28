/**
 * Foreground reading time (SPEC R3). Pure: callers pass the clock in milliseconds (from
 * `now()` in src/lib/dates.ts), so tests use plain numbers.
 *
 * The reader resumes the timer when the page has content, the app is in the foreground and the
 * screen is focused, and pauses it otherwise. Every 15 s, and when it pauses, it takes the whole
 * seconds counted so far for record_study_view; the fraction carries over to the next report.
 */
export type ViewTimer = {
  /** When the current run started, or null while paused. */
  runningSince: number | null;
  /** Counted time not yet reported. */
  pendingMs: number;
};

export const REPORT_EVERY_MS = 15_000;

export function createViewTimer(): ViewTimer {
  return { runningSince: null, pendingMs: 0 };
}

function elapsed(timer: ViewTimer, nowMs: number): number {
  return timer.runningSince === null ? 0 : Math.max(0, nowMs - timer.runningSince);
}

export function resumeTimer(timer: ViewTimer, nowMs: number): ViewTimer {
  return timer.runningSince === null ? { ...timer, runningSince: nowMs } : timer;
}

export function pauseTimer(timer: ViewTimer, nowMs: number): ViewTimer {
  if (timer.runningSince === null) return timer;
  return { runningSince: null, pendingMs: timer.pendingMs + elapsed(timer, nowMs) };
}

/** Whole seconds to report now; the timer keeps running if it was. */
export function takeSeconds(
  timer: ViewTimer,
  nowMs: number,
): { seconds: number; timer: ViewTimer } {
  const total = timer.pendingMs + elapsed(timer, nowMs);
  const seconds = Math.floor(total / 1000);
  return {
    seconds,
    timer: {
      runningSince: timer.runningSince === null ? null : Math.max(nowMs, timer.runningSince),
      pendingMs: total - seconds * 1000,
    },
  };
}
