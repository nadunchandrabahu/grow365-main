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
};

export type EnvProblem = { variable: string; message: string };

export type EnvResult = { ok: true; env: Env } | { ok: false; problems: EnvProblem[] };

export type RawEnv = {
  EXPO_PUBLIC_SUPABASE_URL?: string;
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  EXPO_PUBLIC_APP_ENV?: string;
};

const MISSING = 'is missing';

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
