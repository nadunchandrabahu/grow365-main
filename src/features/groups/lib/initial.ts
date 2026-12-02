/** The first letter of a name, for a group's or person's marker when there's no picture. */
export function initialOf(name: string): string {
  const first = [...name.trim()][0] ?? '';
  return first.toLocaleUpperCase();
}
