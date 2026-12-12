import { isLargeText, LARGE_TEXT_SCALE } from '@/theme/largeText';

describe('isLargeText', () => {
  it('is false at normal and slightly larger text sizes', () => {
    expect(isLargeText(1)).toBe(false);
    expect(isLargeText(1.15)).toBe(false);
  });

  it('is true from the threshold up, through Android’s largest size', () => {
    expect(isLargeText(LARGE_TEXT_SCALE)).toBe(true);
    expect(isLargeText(2)).toBe(true);
  });
});
