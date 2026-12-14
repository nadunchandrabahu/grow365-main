/**
 * How the app names a special study (6.1g, SPEC R14). The label is the Form's "Special" answer
 * ("Christmas", "Easter", "Other", or one the ministry adds). "Other" says nothing to a reader, so
 * it shows as "Special".
 */

/** The badge on a special's card and in the reader: "Christmas", or "Special" for Other. */
export function specialBadge(label: string): string {
  const trimmed = label.trim();
  return trimmed === '' || trimmed.toLowerCase() === 'other' ? 'Special' : trimmed;
}

/**
 * The special's name on its own: "Christmas special", "Special study" for Other, and "Christmas
 * Special" for a label that already ends in "special".
 */
export function specialName(label: string): string {
  const badge = specialBadge(label);
  if (badge === 'Special') return 'Special study';
  return /\bspecial$/i.test(badge) ? badge : `${badge} special`;
}

/** The special in a sentence: "the Christmas special", "the special study" for Other. */
export function specialStudyName(label: string): string {
  return specialBadge(label) === 'Special' ? 'the special study' : `the ${specialName(label)}`;
}
