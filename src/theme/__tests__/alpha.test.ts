import { withAlpha } from '@/theme/alpha';

describe('withAlpha', () => {
  it('adds the opacity as a hex byte', () => {
    expect(withAlpha('#0A1A2F', 1)).toBe('#0A1A2FFF');
    expect(withAlpha('#0A1A2F', 0)).toBe('#0A1A2F00');
    expect(withAlpha('#0a1a2f', 0.5)).toBe('#0a1a2f80');
  });

  it('clamps the opacity to 0–1', () => {
    expect(withAlpha('#004080', 2)).toBe('#004080FF');
    expect(withAlpha('#004080', -1)).toBe('#00408000');
  });

  it('refuses anything but a six-digit hex colour', () => {
    expect(() => withAlpha('#048', 0.5)).toThrow();
    expect(() => withAlpha('navy', 0.5)).toThrow();
  });
});
