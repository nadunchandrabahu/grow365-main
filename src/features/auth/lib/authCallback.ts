import { z } from 'zod';

/**
 * Facebook sign-in (task 6.1) opens Facebook's page in a browser sheet, which returns to the app
 * at `<scheme>://auth/callback?code=…` (or `?error=…`). The sign-in code reads that URL from the
 * browser sheet's result; the router must ignore it, or it would look for a page called
 * "auth/callback".
 */
export const AUTH_CALLBACK_PATH = 'auth/callback';

/** The app's own return URL for its scheme, e.g. `grow365-dev://auth/callback`. */
export function authCallbackUrl(scheme: string): string {
  return `${scheme}://${AUTH_CALLBACK_PATH}`;
}

/** True when a deep link (full URL or path) is the sign-in return. */
export function isAuthCallback(path: string): boolean {
  const withoutScheme = path.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^\/+/, '');
  const route = withoutScheme.split(/[?#]/)[0]?.replace(/\/+$/, '') ?? '';
  return route === AUTH_CALLBACK_PATH;
}

const callbackParams = z.union([
  z.object({ code: z.string().regex(/^[A-Za-z0-9._~-]{8,512}$/) }),
  z.object({
    error: z.string().max(200),
    error_description: z.string().max(1000).optional(),
    error_code: z.string().max(100).optional(),
  }),
]);

export type AuthCallback =
  { kind: 'code'; code: string } | { kind: 'error'; noEmail: boolean } | { kind: 'invalid' };

/**
 * Reads the return URL. Supabase puts the code (PKCE) or an error in the query; errors can also
 * arrive in the fragment. Anything else is `invalid`. Facebook accounts made with a phone number
 * have no email, which Supabase refuses: that one gets its own message.
 */
export function parseAuthCallback(url: string): AuthCallback {
  const params: Record<string, string> = {};
  const [beforeHash, hash = ''] = url.split('#', 2);
  const query = beforeHash?.split('?', 2)[1] ?? '';
  for (const part of [query, hash]) {
    new URLSearchParams(part).forEach((value, key) => {
      params[key] ??= value;
    });
  }
  const parsed = callbackParams.safeParse(params);
  if (!parsed.success) return { kind: 'invalid' };
  if ('code' in parsed.data) return { kind: 'code', code: parsed.data.code };
  const description = `${parsed.data.error_description ?? ''} ${parsed.data.error_code ?? ''}`;
  return { kind: 'error', noEmail: /email/i.test(description) };
}

/** `+native-intent`: leave the sign-in return to the browser sheet; pass everything else on. */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  try {
    if (!isAuthCallback(path)) return path;
    // A cold start from the return link (the app was closed meanwhile) just opens the app.
    return initial ? '/' : null;
  } catch {
    return initial ? '/' : null;
  }
}
