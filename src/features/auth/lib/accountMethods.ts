import type { Session } from '@supabase/supabase-js';

/**
 * How an account signs in, from the session's app metadata (written only by Supabase Auth):
 * `providers` lists every linked method, e.g. ['email'], ['google'] or ['email', 'google'].
 */
function providers(session: Session | null): string[] {
  const value: unknown = session?.user.app_metadata.providers;
  return Array.isArray(value) ? value.filter((p): p is string => typeof p === 'string') : [];
}

/** True when the account has an email + password (so Change password applies; task 6.1). */
export function hasPassword(session: Session | null): boolean {
  return providers(session).includes('email');
}

/** True when the account was made with email sign-up, whose Terms are accepted before it exists. */
export function signedUpWithEmail(session: Session | null): boolean {
  return session?.user.app_metadata.provider === 'email';
}
