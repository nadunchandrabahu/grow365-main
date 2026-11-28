import { useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import {
  createViewTimer,
  pauseTimer,
  REPORT_EVERY_MS,
  resumeTimer,
  takeSeconds,
} from '@/features/reader/lib/viewTimer';
import { now } from '@/lib/dates';

/** Away means background or iOS's inactive (app switcher, a call). Unknown counts as here. */
function inForeground(state: AppStateStatus | string | null | undefined): boolean {
  return state !== 'background' && state !== 'inactive';
}

/**
 * Reading time for SPEC R3. Counts while `active` (the page is showing and the screen is
 * focused) and the app is in the foreground. Reports whole seconds every 15 s and whenever
 * counting stops: background, blur, the page going away, or the screen closing.
 */
export function useViewTracking({
  active,
  onReport,
}: {
  active: boolean;
  onReport: (seconds: number) => void;
}) {
  const [foreground, setForeground] = useState(inForeground(AppState.currentState));
  const timer = useRef(createViewTimer());
  const report = useRef(onReport);

  useEffect(() => {
    report.current = onReport;
  }, [onReport]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setForeground(inForeground(state));
    });
    return () => subscription.remove();
  }, []);

  const counting = active && foreground;

  useEffect(() => {
    if (!counting) return;
    const flush = () => {
      const taken = takeSeconds(timer.current, now().getTime());
      timer.current = taken.timer;
      if (taken.seconds >= 1) report.current(taken.seconds);
    };
    timer.current = resumeTimer(timer.current, now().getTime());
    const interval = setInterval(flush, REPORT_EVERY_MS);
    return () => {
      clearInterval(interval);
      timer.current = pauseTimer(timer.current, now().getTime());
      flush();
    };
  }, [counting]);
}
