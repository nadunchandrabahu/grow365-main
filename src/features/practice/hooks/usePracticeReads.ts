import { useEffect, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { useAuth } from '@/features/auth/components/AuthProvider';
import {
  isPracticeRead,
  practiceKey,
  practiceProgress,
  usePracticeReadsStore,
} from '@/features/practice/lib/practiceReads';
import { now } from '@/lib/dates';

/** How often the time in Practice is added while it's on screen. */
export const PRACTICE_TICK_MS = 1_000;

/** Away means background or iOS's inactive (app switcher, a call). Unknown counts as here. */
function inForeground(state: AppStateStatus | string | null | undefined): boolean {
  return state !== 'background' && state !== 'inactive';
}

function useSignedInUserId(): string | null {
  const { session } = useAuth();
  return session?.user.id ?? null;
}

/**
 * Whether a study's Practice section has had its 20 seconds on this phone (6.1h) for the day it's
 * for this time (`forDate`; null while that isn't known yet: nothing read), how far along it is
 * (0 to 1), and whether this account's saved reads have loaded (until then, `read` may still turn
 * true without any new reading). Loads them the first time it's used.
 */
export function usePracticeRead(
  studyId: string,
  forDate: string | null,
): {
  read: boolean;
  progress: number;
  loaded: boolean;
} {
  const userId = useSignedInUserId();
  const key = forDate !== null && studyId !== '' ? practiceKey(studyId, forDate) : null;
  const load = usePracticeReadsStore((state) => state.load);
  const mine = usePracticeReadsStore((state) => state.userId === userId && key !== null);
  const progress = usePracticeReadsStore((state) =>
    mine && key !== null ? practiceProgress(state.reads, key) : 0,
  );
  const read = usePracticeReadsStore(
    (state) => mine && key !== null && isPracticeRead(state.reads, key),
  );
  const loaded = usePracticeReadsStore((state) => state.userId === userId && state.loaded);
  useEffect(() => {
    if (userId !== null) void load(userId);
  }, [userId, load]);
  return { read, progress, loaded };
}

/**
 * Counts the time a study's Practice section is on screen (6.1h): while `active` (the section is
 * showing and the reader is in front) and the app is in the foreground, adding the time every
 * second, from the clock in src/lib/dates.ts, to the study on the day it's for this time
 * (`forDate`; nothing is counted until it's known). It stops at 20 seconds (addReadTime).
 */
export function usePracticeTimer(studyId: string, forDate: string | null, active: boolean) {
  const userId = useSignedInUserId();
  const add = usePracticeReadsStore((state) => state.add);
  const [foreground, setForeground] = useState(inForeground(AppState.currentState));

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setForeground(inForeground(state));
    });
    return () => subscription.remove();
  }, []);

  const key = forDate !== null && studyId !== '' ? practiceKey(studyId, forDate) : null;
  const counting = active && foreground && userId !== null && key !== null;

  useEffect(() => {
    if (!counting || userId === null || key === null) return;
    let last = now().getTime();
    const tick = () => {
      const at = now().getTime();
      // A clock that jumped (or a long stall) counts as at most two ticks.
      const elapsed = Math.min(Math.max(0, at - last), 2 * PRACTICE_TICK_MS);
      last = at;
      add(userId, key, elapsed);
    };
    const interval = setInterval(tick, PRACTICE_TICK_MS);
    return () => {
      clearInterval(interval);
      tick();
    };
  }, [counting, userId, key, add]);
}
