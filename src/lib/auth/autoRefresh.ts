import type { AppStateStatus } from 'react-native';

export type AppStateLike = {
  // React Native types this as a plain string; only the known states are acted on.
  currentState: string | null | undefined;
  addEventListener(type: 'change', listener: (state: AppStateStatus) => void): { remove(): void };
};

export type AutoRefreshAuth = {
  startAutoRefresh(): Promise<void>;
  stopAutoRefresh(): Promise<void>;
};

/**
 * Refresh the Supabase session only while the app is in the foreground (task 1.2). Timers don't
 * run reliably in the background on phones, so supabase-js asks native apps to start and stop
 * its refresh ticker with the app state. Returns a function that unbinds and stops.
 */
export function bindAutoRefreshToAppState(auth: AutoRefreshAuth, appState: AppStateLike) {
  const apply = (state: string | null | undefined) => {
    // `unknown` (iOS at launch) or no state yet: leave supabase-js as it is. With
    // autoRefreshToken on, it starts its own ticker in native apps; the next real state
    // change takes over from here.
    if (state !== 'active' && state !== 'background' && state !== 'inactive') return;
    const result = state === 'active' ? auth.startAutoRefresh() : auth.stopAutoRefresh();
    // A failure here must never crash the app; supabase-js retries on its next tick.
    result.catch(() => undefined);
  };

  apply(appState.currentState);
  const subscription = appState.addEventListener('change', apply);

  return () => {
    subscription.remove();
    auth.stopAutoRefresh().catch(() => undefined);
  };
}
