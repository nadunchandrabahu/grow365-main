// Incoming deep links. The Facebook sign-in return link (task 6.1) is handled by the browser
// sheet, not the router (src/features/auth/lib/authCallback.ts). A group invite (task 6.1d) is
// remembered and opened by InviteOpener once the person is signed in.
import { redirectSystemPath as authRedirect } from '@/features/auth/lib/authCallback';
import { inviteRedirect, NOT_AN_INVITE } from '@/features/groups/lib/inviteRedirect';

export function redirectSystemPath(event: { path: string; initial: boolean }) {
  const invite = inviteRedirect(event);
  return invite === NOT_AN_INVITE ? authRedirect(event) : invite;
}
