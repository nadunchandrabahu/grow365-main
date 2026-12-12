import { useWindowDimensions } from 'react-native';

/**
 * From this text size up (the phone's font scale), layouts that put things side by side stack
 * them instead, as iOS Settings does at accessibility sizes (task 6.3): a row's value goes under
 * its label, a header's buttons go under its title.
 */
export const LARGE_TEXT_SCALE = 1.3;

export function isLargeText(fontScale: number): boolean {
  return fontScale >= LARGE_TEXT_SCALE;
}

/** True while the phone's text size is large enough that side-by-side layouts should stack. */
export function useLargeText(): boolean {
  return isLargeText(useWindowDimensions().fontScale);
}
