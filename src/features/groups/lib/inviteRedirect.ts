import { inviteGroupIdFromPath, isInvitePath } from '@/features/groups/lib/invite';
import { usePendingInvite } from '@/features/groups/lib/pendingInvite';

/** inviteRedirect's answer for a link that isn't an invite: let the other handlers look at it. */
export const NOT_AN_INVITE = Symbol('not-an-invite');

/**
 * `+native-intent` for invite links (task 6.1d). An invite is remembered rather than routed, so
 * the route guards never see it: signed in, InviteOpener opens the group at once; signed out, it
 * waits until sign-in. A cold start from the link opens the app at its start ("/"); a link that
 * arrives while the app is open changes nothing on screen until the group opens. Anything that
 * isn't an invite gets NOT_AN_INVITE. A malformed invite does nothing (it never reaches the
 * router, which would show a missing page).
 */
export function inviteRedirect({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string | null | typeof NOT_AN_INVITE {
  try {
    if (!isInvitePath(path)) return NOT_AN_INVITE;
    const groupId = inviteGroupIdFromPath(path);
    if (groupId !== null) usePendingInvite.getState().remember(groupId);
  } catch {
    // Fall through: whatever went wrong, an invite-shaped link never reaches the router.
  }
  return initial ? '/' : null;
}
