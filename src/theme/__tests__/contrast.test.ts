import { contrastRatio, relativeLuminance } from '@/theme/contrast';

describe('relativeLuminance (WCAG 2.x)', () => {
  it('is 0 for black and 1 for white', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#FFFFFF')).toBe(1);
  });

  it('accepts lower-case and 3-digit hex', () => {
    expect(relativeLuminance('#fff')).toBe(1);
    expect(relativeLuminance('#004080')).toBeCloseTo(relativeLuminance('#004080'.toLowerCase()));
  });

  it('rejects values that are not hex colours', () => {
    expect(() => relativeLuminance('blue')).toThrow(/hex colour/);
    expect(() => relativeLuminance('#12345')).toThrow(/hex colour/);
  });
});

describe('contrastRatio', () => {
  it('is 21 for black on white and 1 for a colour on itself', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#004080', '#004080')).toBeCloseTo(1, 5);
  });

  it('does not depend on argument order', () => {
    expect(contrastRatio('#FFFFFF', '#004080')).toBeCloseTo(contrastRatio('#004080', '#FFFFFF'));
  });

  // Reference values from SPEC §8.
  it.each([
    ['#FFFFFF', '#004080', 10.3],
    ['#F7971C', '#FFFFFF', 2.2],
    ['#1A1A1A', '#F7971C', 7.8],
    ['#004080', '#F5F0E6', 9.0],
    ['#C8C8C8', '#FFFFFF', 1.7],
    ['#F5F0E6', '#0A1A2F', 15.4],
  ])('%s on %s is about %s:1', (fg, bg, expected) => {
    expect(contrastRatio(fg, bg)).toBeCloseTo(expected, 1);
  });
});
