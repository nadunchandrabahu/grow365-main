import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** With nothing pressed for this long, the reader goes full screen on its own. */
export const AUTO_HIDE_MS = 5000;

/** Whether VoiceOver or TalkBack is on, kept up to date. */
export function useScreenReaderEnabled(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isScreenReaderEnabled()
      .then((on) => {
        if (active) setEnabled(on);
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setEnabled);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return enabled;
}

/**
 * Full-screen reading (2026-12-04, the human's request). While `allowed` (the page is showing and
 * the screen is in front), a tap on the page hides the header and reading bar and the next tap
 * brings them back; after AUTO_HIDE_MS with nothing pressed they hide by themselves.
 * `restartCountdown` is called when the person touches the bars, so they don't slide away under
 * a finger. With a screen reader on they always stay: controls that vanish on a timer can't be
 * reached that way (WCAG 2.2.1).
 */
export function useImmersive(allowed: boolean) {
  const screenReader = useScreenReaderEnabled();
  const active = allowed && !screenReader;
  const [hidden, setHidden] = useState(false);
  const [touches, setTouches] = useState(0);

  // Leaving full-screen reading (loading again, another screen on top) brings the bars back,
  // so they're there on return (React's "adjust state when a prop changes" pattern).
  const [wasActive, setWasActive] = useState(active);
  if (active !== wasActive) {
    setWasActive(active);
    if (!active) setHidden(false);
  }

  useEffect(() => {
    if (!active || hidden) return;
    const timer = setTimeout(() => setHidden(true), AUTO_HIDE_MS);
    return () => clearTimeout(timer);
  }, [active, hidden, touches]);

  const toggle = useCallback(() => {
    if (active) setHidden((now) => !now);
  }, [active]);
  const restartCountdown = useCallback(() => setTouches((n) => n + 1), []);
  /** Brings the bars back for another AUTO_HIDE_MS (the Practice section arriving, task 6.1f). */
  const show = useCallback(() => {
    setHidden(false);
    setTouches((n) => n + 1);
  }, []);

  return { hidden: active && hidden, toggle, restartCountdown, show };
}

const HINT_KEY = 'grow365-reader-fullscreen-hint';
/** How many times, ever, the reader explains how to bring the bars back. */
export const HINT_TIMES = 2;
export const HINT_MS = 3000;

/**
 * The first times the bars slide away, a short note says how to bring them back, so the person
 * isn't left wondering where Write in journal went. Shown at most HINT_TIMES on this phone (a
 * counter in AsyncStorage; nothing personal), for HINT_MS, and gone as soon as the bars return.
 */
export function useFullScreenHint(hidden: boolean): boolean {
  const [showing, setShowing] = useState(false);
  // Asked once per opening of the reader (a ref, so asking doesn't re-run this effect).
  const asked = useRef(false);

  useEffect(() => {
    if (!hidden || asked.current) return;
    asked.current = true;
    let active = true;
    void (async () => {
      try {
        const seen = Number((await AsyncStorage.getItem(HINT_KEY)) ?? '0');
        if (!Number.isFinite(seen) || seen >= HINT_TIMES) return;
        await AsyncStorage.setItem(HINT_KEY, String(seen + 1));
        if (active) setShowing(true);
      } catch {
        // Storage unavailable: no hint, nothing else changes.
      }
    })();
    return () => {
      active = false;
    };
  }, [hidden]);

  useEffect(() => {
    if (!showing) return;
    const timer = setTimeout(() => setShowing(false), HINT_MS);
    return () => clearTimeout(timer);
  }, [showing]);

  return showing && hidden;
}
