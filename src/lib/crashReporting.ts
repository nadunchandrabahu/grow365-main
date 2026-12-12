import * as Sentry from '@sentry/react-native';
import type { Breadcrumb, ErrorEvent, ReactNativeOptions } from '@sentry/react-native';

import type { Env, EnvResult } from '@/lib/env';

/**
 * Crash reporting (task 6.3; the human chose Sentry's free tier, 2026-12-12).
 *
 * Reports say what broke and where in the code, nothing about who: no user, no IP address, no
 * screenshots or screen contents, no taps (their labels can hold people's names), no console
 * lines, no request bodies, no performance traces or replays. Every string in a report passes
 * through scrubText, which hides email addresses, tokens and keys and drops URL query strings
 * and fragments (reset links, invite passwords, auth callbacks). It is off on the local stack and
 * whenever the build has no DSN.
 */

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const JWT = /\beyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
const SUPABASE_KEY = /\bsb_(?:publishable|secret)_[A-Za-z0-9_-]+/g;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
// A query string or fragment: from ? or # to the next space or quote.
const URL_TAIL = /([A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s?#"'<>]*|\/[^\s?#"'<>]*)[?#][^\s"'<>]*/g;

export function scrubText(text: string): string {
  return text
    .replace(BEARER, 'Bearer [token]')
    .replace(JWT, '[token]')
    .replace(SUPABASE_KEY, '[key]')
    .replace(URL_TAIL, '$1')
    .replace(EMAIL, '[email]');
}

function scrubDeep(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return scrubText(value);
  if (depth > 12 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => scrubDeep(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) out[key] = scrubDeep(item, depth + 1);
  return out;
}

/** Sentry's beforeSend: no user or request details, and every string scrubbed. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const { user: _user, request, ...rest } = event;
  const scrubbed = scrubDeep(rest) as ErrorEvent;
  if (request?.url) scrubbed.request = { url: scrubText(request.url) };
  return scrubbed;
}

const DROPPED_CATEGORIES = /^(console|ui\.|touch)/;

/** Sentry's beforeBreadcrumb: drops console lines and taps, scrubs the rest. */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  if (breadcrumb.category && DROPPED_CATEGORIES.test(breadcrumb.category)) return null;
  return scrubDeep(breadcrumb) as Breadcrumb;
}

/** The options for Sentry.init, or null when crash reporting is off for this build. */
export function crashReportingOptions(env: Env, isDebug: boolean): ReactNativeOptions | null {
  if (env.sentryDsn === null || env.appEnv === 'local') return null;
  return {
    dsn: env.sentryDsn,
    environment: isDebug ? `${env.appEnv}-debug` : env.appEnv,
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    reportAccessibilityIdentifier: false,
    enableCaptureFailedRequests: false,
    enableUserInteractionTracing: false,
    enableLogs: false,
    tracesSampleRate: 0,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    maxBreadcrumbs: 30,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  };
}

let started = false;

/** Starts Sentry once, if this build has crash reporting on. Returns whether it is on. */
export function startCrashReporting(result: EnvResult, isDebug: boolean = __DEV__): boolean {
  if (started) return true;
  if (!result.ok) return false;
  const options = crashReportingOptions(result.env, isDebug);
  if (!options) return false;
  Sentry.init(options);
  started = true;
  return true;
}
