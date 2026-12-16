import type { GroupRole } from '@/features/groups/api/groups';

/**
 * How many more groups someone can start (6.1z, R5). The server decides (create_group counts the
 * groups they own); this only tells them where they stand before they try. Groups they own count
 * however they came to own them; Lou's updates has no owner and never counts.
 */
export type GroupAllowance =
  /** Their groups haven't loaded: say the limit, let the server decide. */
  | { kind: 'unknown'; max: number }
  /** Room for this one; `afterThis` more after it (0: this is the last). */
  | { kind: 'room'; owned: number; max: number; afterThis: number }
  /** At the limit or above it (someone made them owner of more): no new group. */
  | { kind: 'full'; owned: number; max: number };

type Membership = { role: GroupRole; everyone: boolean };

export function ownedGroups<T extends Membership>(groups: readonly T[]): T[] {
  return groups.filter((group) => group.role === 'owner' && !group.everyone);
}

export function groupAllowance(
  groups: readonly Membership[] | undefined,
  max: number,
): GroupAllowance {
  if (groups === undefined) return { kind: 'unknown', max };
  const owned = ownedGroups(groups).length;
  if (owned >= max) return { kind: 'full', owned, max };
  return { kind: 'room', owned, max, afterThis: max - owned - 1 };
}

/** The line under the meter on New group. */
export function allowanceNote(allowance: GroupAllowance): string {
  switch (allowance.kind) {
    case 'unknown':
      return `You can own up to ${allowance.max} groups.`;
    case 'room':
      if (allowance.afterThis === 0)
        return `This will be your last one. You can own up to ${allowance.max} groups.`;
      return `After this one, you can start ${allowance.afterThis} more.`;
    case 'full':
      return `You can own up to ${allowance.max} groups.`;
  }
}

/** The meter's heading: "Groups you own: 2 of 5". */
export function allowanceHeading(owned: number, max: number): string {
  return `Groups you own: ${owned} of ${max}`;
}

/** New group when there's no room: the title and what to do. */
export function fullTitle(owned: number): string {
  return `You own ${owned} groups`;
}

export function fullBody(owned: number, max: number): string {
  const limit =
    owned > max ? `One person can own up to ${max} groups.` : 'That’s the most one person can own.';
  return `${limit} To start a new one, delete a group you own, or make another member its owner in Group info.`;
}
