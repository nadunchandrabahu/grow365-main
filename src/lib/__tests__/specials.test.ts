import { specialBadge, specialName, specialStudyName } from '@/lib/specials';

// 6.1g (SPEC R14): the Form's Special answer, as the app shows it.
describe('specialBadge', () => {
  it('shows the label as it was entered', () => {
    expect(specialBadge('Christmas')).toBe('Christmas');
    expect(specialBadge(' Easter ')).toBe('Easter');
    expect(specialBadge('New Year')).toBe('New Year');
  });

  it('shows "Other" (any case) and a blank label as "Special"', () => {
    expect(specialBadge('Other')).toBe('Special');
    expect(specialBadge('other')).toBe('Special');
    expect(specialBadge('  ')).toBe('Special');
  });
});

describe('specialName', () => {
  it('names a special on its own', () => {
    expect(specialName('Christmas')).toBe('Christmas special');
    expect(specialName('Other')).toBe('Special study');
    expect(specialName('Christmas Special')).toBe('Christmas Special');
  });
});

describe('specialStudyName', () => {
  it('names a special in a sentence', () => {
    expect(specialStudyName('Christmas')).toBe('the Christmas special');
    expect(specialStudyName('New Year')).toBe('the New Year special');
  });

  it('reads "Other" as the special study', () => {
    expect(specialStudyName('Other')).toBe('the special study');
  });

  it('doesn’t say "special" twice', () => {
    expect(specialStudyName('Christmas Special')).toBe('the Christmas Special');
    expect(specialStudyName('Specialty')).toBe('the Specialty special');
  });
});
