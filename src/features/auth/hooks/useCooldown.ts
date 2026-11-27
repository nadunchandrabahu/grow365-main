import { useCallback, useEffect, useState } from 'react';

/**
 * A countdown in whole seconds, e.g. before "Send a new code" can be pressed again (the cloud
 * project allows one auth email per address every 60 seconds). Counts with a 1-second interval
 * rather than reading the clock, so tests drive it with fake timers.
 */
export function useCooldown(seconds: number) {
  const [remaining, setRemaining] = useState(0);
  const active = remaining > 0;

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setRemaining((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [active]);

  const start = useCallback(() => setRemaining(seconds), [seconds]);
  return { remaining, active, start };
}
