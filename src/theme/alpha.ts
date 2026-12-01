const HEX6 = /^#[0-9a-f]{6}$/i;

/**
 * A theme colour at partial opacity, as `#RRGGBBAA` (for gradient stops, which can't take a
 * separate opacity). Only for `#RRGGBB` token values; `alpha` is clamped to 0–1.
 */
export function withAlpha(hex: string, alpha: number): string {
  if (!HEX6.test(hex)) throw new Error(`"${hex}" is not a colour like #004080`);
  const byte = Math.round(Math.min(1, Math.max(0, alpha)) * 255);
  return `${hex}${byte.toString(16).padStart(2, '0').toUpperCase()}`;
}
