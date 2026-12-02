import Constants from 'expo-constants';

/**
 * Group invites (task 6.1d). An invite is an app-only link, `<scheme>://invite/<group id>`, shown
 * as a QR code and shared through the phone's share sheet. It only opens the group's page: joining
 * still goes through Join (and the password on locked groups), so a leaked link gives nothing a
 * search in Discover doesn't.
 */
export const INVITE_PATH = 'invite';

/**
 * Every build's scheme (app.config.ts VARIANTS). The scanner accepts any of them, so a QR code
 * shown by a dev or preview build still works in another build on the same backend.
 */
export const APP_SCHEMES = ['grow365', 'grow365-dev', 'grow365-preview'] as const;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** Longest text the parsers look at; anything longer isn't an invite. */
const MAX_LENGTH = 200;

/** `grow365-dev://invite/<id>` for this build's scheme. */
export function inviteUrl(scheme: string, groupId: string): string {
  return `${scheme}://${INVITE_PATH}/${groupId.toLowerCase()}`;
}

/** This build's scheme, or null if the config has none (then there's nothing to share). */
export function appScheme(): string | null {
  const scheme = Constants.expoConfig?.scheme;
  const first = Array.isArray(scheme) ? scheme[0] : scheme;
  return typeof first === 'string' && /^[a-z][a-z0-9+.-]*$/.test(first) ? first : null;
}

const SCANNED = new RegExp(`^(?:${APP_SCHEMES.join('|')})://${INVITE_PATH}/(${UUID})/?$`, 'i');

/**
 * The group id in a scanned QR code, or null when it isn't a Grow365 invite (a web address,
 * another app's link, plain text, a link with extra parts).
 */
export function parseScannedInvite(text: string): string | null {
  if (typeof text !== 'string' || text.length > MAX_LENGTH) return null;
  const match = SCANNED.exec(text.trim());
  return match?.[1]?.toLowerCase() ?? null;
}

const PATH = new RegExp(`^${INVITE_PATH}/(${UUID})/?$`, 'i');

/** A deep link's route: no scheme, no leading slashes, no query or fragment. */
function routeOf(path: string): string {
  const withoutScheme = path.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^\/+/, '');
  return withoutScheme.split(/[?#]/)[0] ?? '';
}

/** True for any link to `invite…`, valid or not, so a malformed invite can be dropped quietly. */
export function isInvitePath(path: string): boolean {
  if (typeof path !== 'string') return false;
  const route = routeOf(path.slice(0, MAX_LENGTH + 1)).toLowerCase();
  return route === INVITE_PATH || route.startsWith(`${INVITE_PATH}/`);
}

/**
 * The group id in an incoming deep link, as `+native-intent` sees it: a full URL in this build's
 * scheme or just its path (`/invite/<id>`). A query or fragment is ignored. Null for anything
 * else, including a malformed invite.
 */
export function inviteGroupIdFromPath(path: string): string | null {
  if (typeof path !== 'string' || path.length > MAX_LENGTH) return null;
  const match = PATH.exec(routeOf(path));
  return match?.[1]?.toLowerCase() ?? null;
}
