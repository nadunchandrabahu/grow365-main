import { z } from 'zod';

/**
 * Public app settings from EXPO_PUBLIC_* variables, checked once at startup.
 *
 * These end up in the app bundle, so they must be safe for anyone to read: the Supabase
 * URL and the publishable key (sb_publishable_…). A secret key (sb_secret_…) is rejected
 * with its own message, because shipping one would bypass every RLS policy.
 *
 * Messages name the variable and the problem but never include the value.
 */

export const APP_ENVS = ['local', 'dev', 'prod'] as const;
export type AppEnv = (typeof APP_ENVS)[number];

export type Env = {
  supabaseUrl: string;
  supabasePublishableKey: string;
  appEnv: AppEnv;
  /**
   * Google sign-in (task 6.1): the Web OAuth client ID that Supabase accepts ID tokens for, and
   * the iOS client ID. Both are public (they're in every Google ID token). Null hides the
   * Google button on that build.
   */
  googleWebClientId: string | null;
  googleIosClientId: string | null;
  /**
   * Crash reporting (task 6.3): the Sentry project's DSN. It is public by design (it only lets
   * the app send reports). Null turns crash reporting off on that build.
   */
  sentryDsn: string | null;
};

export type EnvProblem = { variable: string; message: string };

export type EnvResult = { ok: true; env: Env } | { ok: false; problems: EnvProblem[] };

export type RawEnv = {
  EXPO_PUBLIC_SUPABASE_URL?: string;
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  EXPO_PUBLIC_APP_ENV?: string;
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?: string;
  EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?: string;
  EXPO_PUBLIC_SENTRY_DSN?: string;
};

const MISSING = 'is missing';

/** Optional Google OAuth client ID: blank means "not set up"; anything else must look right. */
const googleClientId = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : null))
  .refine(
    (value) => value === null || /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(value),
    {
      error: 'must be a Google OAuth client ID (…apps.googleusercontent.com)',
    },
  );

/** Optional Sentry DSN: blank means off; otherwise an https DSN for Sentry's ingest hosts. */
const sentryDsn = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : null))
  .refine(
    (value) =>
      value === null ||
      /^https:\/\/[0-9a-f]+@o[0-9]+\.ingest(\.[a-z]{2})?\.sentry\.io\/[0-9]+$/.test(value),
    { error: 'must be a Sentry DSN (https://…@….ingest.sentry.io/…)' },
  );

const schema = z
  .object({
    EXPO_PUBLIC_SUPABASE_URL: z
      .string({ error: MISSING })
      .trim()
      .min(1, { error: MISSING })
      .pipe(z.url({ protocol: /^https?$/, error: 'must be an http or https URL' })),
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
      .string({ error: MISSING })
      .trim()
      .min(1, { error: MISSING })
      .refine((key) => !key.startsWith('sb_secret_'), {
        error: 'is a secret key. Only the publishable key (sb_publishable_…) may be in the app',
      })
      .refine((key) => key.startsWith('sb_publishable_'), {
        error: 'must be a publishable key (starts with sb_publishable_)',
        abort: true,
      }),
    EXPO_PUBLIC_APP_ENV: z.enum(APP_ENVS, { error: `must be one of ${APP_ENVS.join(', ')}` }),
    EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: googleClientId,
    EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: googleClientId,
    EXPO_PUBLIC_SENTRY_DSN: sentryDsn,
  })
  .superRefine((value, ctx) => {
    // Cloud projects are always https; only the local stack runs over plain http.
    if (
      value.EXPO_PUBLIC_APP_ENV !== 'local' &&
      !value.EXPO_PUBLIC_SUPABASE_URL.startsWith('https://')
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['EXPO_PUBLIC_SUPABASE_URL'],
        message: `must use https when EXPO_PUBLIC_APP_ENV is ${value.EXPO_PUBLIC_APP_ENV}`,
      });
    }
  });

export function parseEnv(raw: RawEnv): EnvResult {
  const result = schema.safeParse(raw);
  if (result.success) {
    return {
      ok: true,
      env: {
        supabaseUrl: result.data.EXPO_PUBLIC_SUPABASE_URL.replace(/\/+$/, ''),
        supabasePublishableKey: result.data.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        appEnv: result.data.EXPO_PUBLIC_APP_ENV,
        googleWebClientId: result.data.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
        googleIosClientId: result.data.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
        sentryDsn: result.data.EXPO_PUBLIC_SENTRY_DSN,
      },
    };
  }
  const problems = result.error.issues.map((issue) => ({
    variable: String(issue.path[0] ?? 'environment'),
    message: issue.message,
  }));
  // One line per variable: the first problem is the one to fix.
  const seen = new Set<string>();
  return {
    ok: false,
    problems: problems.filter((p) => !seen.has(p.variable) && seen.add(p.variable)),
  };
}

let cached: EnvResult | null = null;

/** The app's settings. Expo inlines EXPO_PUBLIC_* only for static `process.env.NAME` reads. */
export function getEnv(): EnvResult {
  cached ??= parseEnv({
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    EXPO_PUBLIC_APP_ENV: process.env.EXPO_PUBLIC_APP_ENV,
    EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    EXPO_PUBLIC_SENTRY_DSN: process.env.EXPO_PUBLIC_SENTRY_DSN,
  });
  return cached;
}

/** The settings, for code that only runs after the root layout has checked getEnv(). */
export function requireEnv(): Env {
  const result = getEnv();
  if (!result.ok) {
    throw new Error(
      `App settings are invalid: ${result.problems.map((p) => p.variable).join(', ')}`,
    );
  }
  return result.env;
}
