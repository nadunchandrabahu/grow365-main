/**
 * Friendly messages for errors the app can hit, in one place (SPEC §6).
 * Server text never reaches the screen: it can contain emails or internal details.
 *
 * Auth error shapes were captured from the local stack through supabase-js (task 1.3):
 * - API errors carry a `code` (`invalid_credentials`, `otp_expired`, …).
 * - `weak_password` also carries `reasons` (`length`, `characters`, `pwned`).
 * - No response at all is `AuthRetryableFetchError` with status 0.
 * - A rule in our sign-up trigger (TERMS_NOT_ACCEPTED, INVALID_DISPLAY_NAME) arrives as
 *   `AuthRetryableFetchError` with status 500 "Database error saving new user": GoTrue hides
 *   the database message, so it can't be told apart from other sign-up database failures.
 */

export const GENERIC_ERROR = 'Something went wrong. Please try again.';
export const OFFLINE_ERROR = 'Can’t reach the server. Check your connection and try again.';

const EMAIL_INVALID = 'Enter a valid email address.';
const ACCOUNT_EXISTS = 'An account with this email already exists. Sign in instead.';
const SESSION_ENDED = 'Your session has ended. Start again.';
const SIGN_UP_DATABASE_ERROR = 'We couldn’t create your account. Check your name and try again.';

const AUTH_CODES: Record<string, string> = {
  invalid_credentials: 'That email and password don’t match an account.',
  email_not_confirmed: 'Confirm your email address first. Enter the code we emailed you.',
  user_already_exists: ACCOUNT_EXISTS,
  email_exists: ACCOUNT_EXISTS,
  // The only field GoTrue validates in these flows is the email's format.
  validation_failed: EMAIL_INVALID,
  email_address_invalid: EMAIL_INVALID,
  otp_expired: 'That code is wrong or has expired. Check it, or ask for a new one.',
  over_email_send_rate_limit: 'We just sent an email. Wait a minute, then ask for a new code.',
  over_request_rate_limit: 'Too many attempts. Wait a few minutes and try again.',
  same_password: 'Choose a password you haven’t used for this account before.',
  signup_disabled: 'New accounts can’t be created right now. Please try again later.',
  user_banned: 'This account can’t sign in. Contact support for help.',
  email_address_not_authorized:
    'We can’t send email to this address yet. Contact support for help.',
  session_not_found: SESSION_ENDED,
  session_expired: SESSION_ENDED,
  // Secure password change (task 6.2): a session older than 24 hours needs an emailed nonce to
  // change the password. Change password signs in again first, so these are only a fallback.
  reauthentication_needed:
    'For your security, sign out and sign in again, then change your password.',
  reauthentication_not_valid: 'That code is wrong or has expired. Check it, or ask for a new one.',
};

const WEAK_PASSWORD = 'Use at least 8 characters with letters and numbers.';
const PWNED_PASSWORD = 'That password has appeared in a data breach. Choose a different one.';

function field(error: object, name: string): unknown {
  return (error as Record<string, unknown>)[name];
}

/** True for "couldn't reach the server" failures (no response at all). */
export function isNetworkError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  if (field(error, 'name') === 'AuthRetryableFetchError') {
    const status = field(error, 'status');
    return status === undefined || status === 0;
  }
  return error instanceof TypeError && /network|fetch/i.test(error.message);
}

/** Maps a Supabase Auth error to text for the person. */
export function authErrorMessage(error: unknown): string {
  if (isNetworkError(error)) return OFFLINE_ERROR;
  if (typeof error !== 'object' || error === null) return GENERIC_ERROR;

  const code = field(error, 'code');
  if (code === 'weak_password') {
    const reasons = field(error, 'reasons');
    return Array.isArray(reasons) && reasons.includes('pwned') ? PWNED_PASSWORD : WEAK_PASSWORD;
  }
  if (typeof code === 'string' && AUTH_CODES[code]) return AUTH_CODES[code];

  if (
    field(error, 'name') === 'AuthRetryableFetchError' &&
    field(error, 'status') === 500 &&
    error instanceof Error &&
    error.message === 'Database error saving new user'
  ) {
    return SIGN_UP_DATABASE_ERROR;
  }
  return GENERIC_ERROR;
}

const PROVIDER_NAMES = { google: 'Google', apple: 'Apple', facebook: 'Facebook' } as const;

/** Codes that mean the account itself can't sign in, whichever way the person tries. */
const SOCIAL_ACCOUNT_CODES = new Set(['user_banned', 'signup_disabled', 'over_request_rate_limit']);

/**
 * Sign in with Google, Apple or Facebook (task 6.1). `error` is a SocialSignInError (its
 * `reason`) or a Supabase Auth error from the token or code exchange.
 */
export function socialSignInMessage(provider: keyof typeof PROVIDER_NAMES, error: unknown): string {
  const name = PROVIDER_NAMES[provider];
  if (isNetworkError(error)) return OFFLINE_ERROR;
  if (typeof error === 'object' && error !== null) {
    const reason = field(error, 'name') === 'SocialSignInError' ? field(error, 'reason') : null;
    if (reason === 'NO_EMAIL') {
      return `Your ${name} account doesn’t share an email address, so it can’t be used here. Sign in another way.`;
    }
    if (reason === 'NOT_SET_UP') {
      return `Signing in with ${name} isn’t available right now. Sign in another way.`;
    }
    if (reason === 'PLAY_SERVICES') {
      return 'Update Google Play services on this phone, then try again.';
    }
    const code = field(error, 'code');
    if (typeof code === 'string' && SOCIAL_ACCOUNT_CODES.has(code) && AUTH_CODES[code]) {
      return AUTH_CODES[code];
    }
  }
  return `We couldn’t sign you in with ${name}. Try again.`;
}

/**
 * Change password (task 1.4) re-authenticates with the current password first, so
 * `invalid_credentials` can only mean that password is wrong; and GoTrue's `same_password` there
 * means the new password equals the current one. Everything else reads as elsewhere.
 */
const CHANGE_PASSWORD_CODES: Record<string, string> = {
  invalid_credentials: 'Your current password isn’t right. Check it and try again.',
  same_password: 'Choose a new password that’s different from your current one.',
};

export function changePasswordErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && !isNetworkError(error)) {
    const code = field(error, 'code');
    if (typeof code === 'string' && CHANGE_PASSWORD_CODES[code]) return CHANGE_PASSWORD_CODES[code];
  }
  return authErrorMessage(error);
}

/**
 * delete-account (task 1.5), called through `functions.invoke`. supabase-js reports a request that
 * never arrived as FunctionsFetchError and any non-2xx answer as FunctionsHttpError with the
 * Response in `context`. A 401 comes from the function (NOT_AUTHENTICATED) or from the gateway
 * (an invalid JWT); either way the session is no longer usable.
 */
const DELETE_NOT_DONE = 'Your account wasn’t deleted. Try again in a moment.';
const DELETE_SESSION_ENDED =
  'Your session has ended. Sign in again, then delete your account from Profile.';

export function deleteAccountErrorMessage(error: unknown): string {
  if (typeof error !== 'object' || error === null) return DELETE_NOT_DONE;
  const name = field(error, 'name');
  if (name === 'FunctionsFetchError') return OFFLINE_ERROR;
  if (name === 'FunctionsHttpError') {
    const context = field(error, 'context');
    const status =
      typeof context === 'object' && context !== null ? field(context, 'status') : undefined;
    if (status === 401) return DELETE_SESSION_ENDED;
  }
  return DELETE_NOT_DONE;
}

/**
 * Close my account (6.1aa): delete-account with `{ mode: 'close' }`. 409 is ACCOUNT_CLOSED (closed
 * on another phone meanwhile); 401 means the session is no longer usable.
 */
const CLOSE_NOT_DONE = 'Your account wasn’t closed. Try again in a moment.';
const CLOSE_SESSION_ENDED =
  'Your session has ended. Sign in again, then close your account from Profile.';
const ALREADY_CLOSED = 'This account is already closed.';

function functionStatus(error: object): number | undefined {
  if (field(error, 'name') !== 'FunctionsHttpError') return undefined;
  const context = field(error, 'context');
  const status =
    typeof context === 'object' && context !== null ? field(context, 'status') : undefined;
  return typeof status === 'number' ? status : undefined;
}

export function closeAccountErrorMessage(error: unknown): string {
  if (typeof error !== 'object' || error === null) return CLOSE_NOT_DONE;
  if (field(error, 'name') === 'FunctionsFetchError') return OFFLINE_ERROR;
  const status = functionStatus(error);
  if (status === 401) return CLOSE_SESSION_ENDED;
  if (status === 409) return ALREADY_CLOSED;
  return CLOSE_NOT_DONE;
}

/**
 * Restore my account (6.1aa): restore_account. TOO_LATE: the 30 days are up and it's being
 * deleted. NOT_CLOSED (restored on another phone) isn't an error: the screen just moves on.
 */
const RESTORE_NOT_DONE = 'Your account wasn’t restored. Try again in a moment.';
const RESTORE_TOO_LATE =
  'It’s too late to restore this account: it’s being deleted. You can sign up again once it’s gone.';

export function isNotClosedError(error: unknown): boolean {
  return rpcMessage(error) === 'NOT_CLOSED';
}

export function restoreAccountErrorMessage(error: unknown): string {
  if (isOfflineError(error)) return OFFLINE_ERROR;
  if (rpcMessage(error) === 'TOO_LATE') return RESTORE_TOO_LATE;
  return RESTORE_NOT_DONE;
}

/**
 * True when a database call (supabase-js .rpc / .from) never reached the server: supabase-js
 * reports a failed fetch as a PostgrestError whose message is the fetch error and whose code is
 * empty (task 2.4). Server errors always carry a code.
 */
export function isOfflineError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const code = field(error, 'code');
  const message = field(error, 'message');
  return (
    (code === '' || code === undefined) &&
    typeof message === 'string' &&
    /network request failed|failed to fetch|fetch failed/i.test(message)
  );
}

const STUDY_NOT_ACCESSIBLE =
  'This study isn’t available. You can open yesterday’s, today’s and tomorrow’s studies, and the ones in My Studies.';
const STUDY_OFFLINE = 'You’re offline. Connect to the internet to open this study.';
const STUDY_FAILED = 'We couldn’t open this study. Try again.';

/** get_study() failures (task 2.5, SPEC §6). */
export function studyErrorMessage(error: unknown): string {
  if (isOfflineError(error)) return STUDY_OFFLINE;
  if (
    typeof error === 'object' &&
    error !== null &&
    field(error, 'message') === 'STUDY_NOT_ACCESSIBLE'
  ) {
    return STUDY_NOT_ACCESSIBLE;
  }
  return STUDY_FAILED;
}

export const JOURNAL_OFFLINE =
  'You’re offline. Your writing is kept on this phone. Save again when you’re connected.';
const JOURNAL_STUDY_NOT_ACCESSIBLE =
  'That study can’t be linked now. Choose another study or remove the link.';
const JOURNAL_INVALID = 'Write something first. An entry can be up to 10,000 characters.';
const JOURNAL_NOT_FOUND = 'This entry no longer exists.';
const JOURNAL_FAILED = 'We couldn’t save your entry. Try again.';

/** create_journal_entry / update_journal_entry / delete failures (task 3.2, SPEC §6). */
export function journalErrorMessage(error: unknown): string {
  if (isOfflineError(error)) return JOURNAL_OFFLINE;
  const message = typeof error === 'object' && error !== null ? field(error, 'message') : undefined;
  if (message === 'STUDY_NOT_ACCESSIBLE') return JOURNAL_STUDY_NOT_ACCESSIBLE;
  if (message === 'INVALID_INPUT') return JOURNAL_INVALID;
  if (message === 'NOT_FOUND') return JOURNAL_NOT_FOUND;
  return JOURNAL_FAILED;
}

const BOOKMARK_OFFLINE = 'You’re offline. Connect to the internet to change what’s saved.';
const BOOKMARK_NOT_ACCESSIBLE = 'This study can’t be saved now.';
const BOOKMARK_FAILED = 'We couldn’t change what’s saved. Try again.';

/** add_bookmark / bookmark delete failures (task 3.3, SPEC §6). */
export function bookmarkErrorMessage(error: unknown): string {
  if (isOfflineError(error)) return BOOKMARK_OFFLINE;
  const message = typeof error === 'object' && error !== null ? field(error, 'message') : undefined;
  if (message === 'STUDY_NOT_ACCESSIBLE') return BOOKMARK_NOT_ACCESSIBLE;
  return BOOKMARK_FAILED;
}

function rpcMessage(error: unknown): unknown {
  return typeof error === 'object' && error !== null ? field(error, 'message') : undefined;
}

export const GROUPS_OFFLINE = 'You’re offline. Connect to the internet and try again.';
const GROUP_NOT_FOUND = 'This group no longer exists.';

/** create_group refused a new group: the person owns 5 already (R5, 6.1z). */
export function isGroupLimitError(error: unknown): boolean {
  return rpcMessage(error) === 'GROUP_LIMIT';
}

/** create_group failures (task 4.2, SPEC §6). */
export function createGroupErrorMessage(error: unknown): string {
  if (isOfflineError(error)) return GROUPS_OFFLINE;
  const message = rpcMessage(error);
  if (message === 'GROUP_LIMIT')
    return 'You already own 5 groups, the most one person can own. To start another, delete one or make another member its owner.';
  if (message === 'BLOCKED_CONTENT') return GROUP_BLOCKED_CONTENT;
  if (message === 'BLOCKED_LINK') return GROUP_BLOCKED_LINK;
  if (message === 'INVALID_INPUT')
    return 'Check the name, description and password, then try again.';
  return 'We couldn’t create the group. Try again.';
}

/** join_group failures that are errors (task 4.2). WRONG_PASSWORD and RATE_LIMITED are results. */
export function joinGroupErrorMessage(error: unknown): string {
  if (isOfflineError(error)) return GROUPS_OFFLINE;
  const message = rpcMessage(error);
  if (message === 'GROUP_FULL') return 'This group is full. Groups hold up to 200 members.';
  if (message === 'NOT_FOUND') return GROUP_NOT_FOUND;
  return 'We couldn’t join the group. Try again.';
}

/** report_content failures (task 4.2; posts and people from 4.3). */
export function reportErrorMessage(error: unknown): string {
  if (isOfflineError(error)) return GROUPS_OFFLINE;
  const message = rpcMessage(error);
  if (message === 'NOT_FOUND') return 'This has already been removed.';
  if (message === 'INVALID_INPUT') return 'Say briefly what’s wrong, in up to 500 characters.';
  return 'We couldn’t send your report. Try again.';
}

// Task 4.3: posts, blocking and owner tools (codes from SPEC §6).
const NOT_IN_GROUP = 'You’re no longer in this group.';
const BLOCKED_CONTENT =
  'Your post includes words this community doesn’t allow. Change them and try again.';
/** 6.1ac: a link to a site on the server's blocked list (or a shortened link). */
const BLOCKED_LINK =
  'Your post links to a site that isn’t allowed in Grow365. Remove the link and try again.';
const GROUP_BLOCKED_CONTENT =
  'The name or description includes words this community doesn’t allow. Change them and try again.';
const GROUP_BLOCKED_LINK =
  'The name or description links to a site that isn’t allowed in Grow365. Remove the link and try again.';
const NAME_BLOCKED_CONTENT =
  'Your name includes words this community doesn’t allow. Choose another name.';
const NAME_BLOCKED_LINK =
  'Names can’t include links to sites that aren’t allowed. Choose another name.';

/** Lou's updates (6.1l): only the people who post its updates can write there. */
const READ_ONLY_GROUP = 'Only updates are posted in this group.';

/** create_group_post and edit_group_post. */
export function postErrorMessage(error: unknown): string {
  if (isOfflineError(error)) return GROUPS_OFFLINE;
  const message = rpcMessage(error);
  if (message === 'BLOCKED_CONTENT') return BLOCKED_CONTENT;
  if (message === 'BLOCKED_LINK') return BLOCKED_LINK;
  if (message === 'EDIT_WINDOW_CLOSED')
    return 'Posts can be edited for 15 minutes after they’re written. You can still delete it.';
  if (message === 'STUDY_NOT_ACCESSIBLE')
    return 'That study can’t be linked now. Choose another study or remove the link.';
  if (message === 'NOT_MEMBER') return NOT_IN_GROUP;
  if (message === 'NOT_FOUND') return 'That post has been removed.';
  if (message === 'READ_ONLY_GROUP') return READ_ONLY_GROUP;
  if (message === 'INVALID_INPUT') return 'Write something first, in up to 2,000 characters.';
  return 'We couldn’t send your post. Try again.';
}

/** record_practice ("I did it", task 6.1f, R13). */
export function practiceErrorMessage(error: unknown): string {
  if (isOfflineError(error))
    return 'You’re offline. Your note is still here. Share it when you’re connected.';
  const message = rpcMessage(error);
  if (message === 'I_DID_IT_TODAY')
    return 'You’ve already said “Did it” today. You can share your next one tomorrow.';
  if (message === 'I_DID_IT_LIMIT')
    return 'You’ve shared 10 times in the last hour. Wait a little, then share this one.';
  if (message === 'BLOCKED_CONTENT')
    return 'Your note includes words this community doesn’t allow. Change them and try again.';
  if (message === 'BLOCKED_LINK')
    return 'Your note links to a site that isn’t allowed in Grow365. Remove the link and try again.';
  if (message === 'NOT_MEMBER')
    return 'You’re no longer in one of these groups. Close this and open it again to see your groups.';
  if (message === 'STUDY_NOT_ACCESSIBLE') return 'This study can’t be shared now.';
  if (message === 'READ_ONLY_GROUP') return READ_ONLY_GROUP;
  if (message === 'INVALID_INPUT') return 'Keep your note to 1,000 characters or fewer.';
  return 'We couldn’t share it. Try again.';
}

/** set_prayed ("I prayed" on a prayer request). */
export function prayedErrorMessage(error: unknown): string {
  if (isOfflineError(error)) return GROUPS_OFFLINE;
  if (rpcMessage(error) === 'NOT_FOUND') return 'That prayer request has been removed.';
  return 'We couldn’t save that. Try again.';
}

/** delete_group_post, blocking, leaving, and the owner and admin tools. */
export function groupActionErrorMessage(error: unknown): string {
  if (isOfflineError(error)) return GROUPS_OFFLINE;
  const message = rpcMessage(error);
  if (message === 'OWNER_MUST_TRANSFER')
    return 'You started this group. Make another member the owner before you leave.';
  if (message === 'CANT_LEAVE')
    return 'Everyone who uses Grow365 is in this group, so it can’t be left. You can mute it.';
  if (message === 'NOT_OWNER') return 'Only the group’s owner can do that.';
  if (message === 'NOT_GROUP_ADMIN') return 'Only the group’s owner and admins can do that.';
  if (message === 'NOT_MEMBER') return 'They’re no longer in this group.';
  if (message === 'NOT_ALLOWED') return 'You can’t do that to this post.';
  // 6.1ac: Edit group (update_group) checks the name and description.
  if (message === 'BLOCKED_CONTENT') return GROUP_BLOCKED_CONTENT;
  if (message === 'BLOCKED_LINK') return GROUP_BLOCKED_LINK;
  if (message === 'INVALID_INPUT') return 'Check what you typed, then try again.';
  return 'That didn’t work. Try again.';
}

/** Task 4.4: resolve_report in the moderation queue. */
export function moderationErrorMessage(error: unknown): string {
  if (isOfflineError(error)) return GROUPS_OFFLINE;
  const message = rpcMessage(error);
  if (message === 'NOT_FOUND') return 'Someone already handled this report. Pull down to refresh.';
  if (message === 'NOT_ALLOWED') return 'Only moderators can do this.';
  // 6.1ab: keeping something up needs a reason the people who reported it will see.
  if (message === 'REASON_REQUIRED') return 'Write a reason for the people who reported it.';
  if (message === 'INVALID_INPUT') return 'Keep the message to 500 characters or fewer.';
  return 'That didn’t work. Try again.';
}

/** 6.1ab: Your reports and Blocked people (Profile → Safety). */
export function safetyErrorMessage(error: unknown, what: 'reports' | 'blocks' | 'unblock'): string {
  if (isOfflineError(error) || isNetworkError(error)) {
    return what === 'unblock'
      ? 'You’re offline. Connect to the internet, then unblock them.'
      : `You’re offline. Connect to the internet to see ${
          what === 'reports' ? 'your reports' : 'who you’ve blocked'
        }.`;
  }
  if (what === 'unblock') return 'They’re still blocked. Try again.';
  return what === 'reports'
    ? 'We couldn’t load your reports.'
    : 'We couldn’t load the people you’ve blocked.';
}

/** Task 5.1: saving the display name on Edit profile (profiles update; SPEC §6 profile rules). */
export function displayNameErrorMessage(error: unknown): string {
  if (isOfflineError(error) || isNetworkError(error))
    return 'You’re offline. Connect, then save your name again.';
  if (rpcMessage(error) === 'INVALID_DISPLAY_NAME')
    return 'Use 1 to 40 letters, numbers or punctuation.';
  // 6.1ao: twice in the first 28 days, then once every 40 days.
  if (rpcMessage(error) === 'NAME_CHANGE_LIMIT')
    return 'You’ve changed your name recently, so it can’t change again yet.';
  if (rpcMessage(error) === 'BLOCKED_CONTENT') return NAME_BLOCKED_CONTENT;
  if (rpcMessage(error) === 'BLOCKED_LINK') return NAME_BLOCKED_LINK;
  return 'Your name wasn’t saved. Try again.';
}

/** Task 6.1: accepting the Terms after a first Google, Apple or Facebook sign-in. */
export function acceptTermsErrorMessage(error: unknown): string {
  if (isOfflineError(error) || isNetworkError(error)) {
    return 'You’re offline. Connect to the internet, then try again.';
  }
  if (rpcMessage(error) === 'INVALID_DISPLAY_NAME') {
    return 'Use 1 to 40 letters, numbers or punctuation for your name.';
  }
  if (rpcMessage(error) === 'BLOCKED_CONTENT') return NAME_BLOCKED_CONTENT;
  if (rpcMessage(error) === 'BLOCKED_LINK') return NAME_BLOCKED_LINK;
  return 'That didn’t save. Try again.';
}

/**
 * Task 5.1: choosing a profile photo. Covers the photo preparation (AvatarImageError codes, read
 * by name so this file doesn't depend on a feature), the upload and the profile update.
 */
export function avatarErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && field(error, 'name') === 'AvatarImageError') {
    return field(error, 'code') === 'TOO_LARGE'
      ? 'That photo is too large. Choose a different one.'
      : 'That photo couldn’t be read. Choose a different one.';
  }
  if (isOfflineError(error) || isNetworkError(error))
    return 'You’re offline. Connect, then choose the photo again.';
  return 'Your photo wasn’t saved. Try again.';
}

/**
 * Task 6.1c: a group's picture. Preparing the photo fails like a profile photo does (the same
 * AvatarImageError codes); saving or removing it can fail offline, or for someone who is no
 * longer the owner or an admin.
 */
export function groupImageErrorMessage(error: unknown, action: 'save' | 'remove'): string {
  if (typeof error === 'object' && error !== null && field(error, 'name') === 'AvatarImageError') {
    return avatarErrorMessage(error);
  }
  if (isOfflineError(error) || isNetworkError(error)) {
    return action === 'save'
      ? 'You’re offline. Connect, then choose the picture again.'
      : 'You’re offline. Connect, then try again.';
  }
  if (rpcMessage(error) === 'NOT_GROUP_ADMIN')
    return 'Only the group’s owner and admins can do that.';
  return action === 'save'
    ? 'The picture wasn’t saved. Try again.'
    : 'The picture wasn’t removed. Try again.';
}

/** Saving a notification setting (task 5.3). The switch goes back to what's saved. */
export function notificationPrefsErrorMessage(error: unknown): string {
  if (isOfflineError(error) || isNetworkError(error)) {
    return 'You’re offline, so that change wasn’t saved. Connect, then try again.';
  }
  return 'That change wasn’t saved. Try again.';
}
