import * as Sentry from '@sentry/react-native';

import {
  crashReportingOptions,
  scrubBreadcrumb,
  scrubEvent,
  scrubText,
  startCrashReporting,
} from '@/lib/crashReporting';
import type { Env, EnvResult } from '@/lib/env';

// Task 6.3: crash reports to Sentry, sent without personal data.

// The boundary mock is in jest.setup.js (Sentry.init is a jest.fn there).

const DSN = 'https://0123456789abcdef@o1.ingest.us.sentry.io/2';
const ENV: Env = {
  supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co',
  supabasePublishableKey: 'sb_publishable_cloudkey',
  appEnv: 'dev',
  googleWebClientId: null,
  googleIosClientId: null,
  sentryDsn: DSN,
};

describe('crashReportingOptions', () => {
  it('is off without a DSN, and on the local stack', () => {
    expect(crashReportingOptions({ ...ENV, sentryDsn: null }, false)).toBeNull();
    expect(crashReportingOptions({ ...ENV, appEnv: 'local' }, false)).toBeNull();
  });

  it('names the environment, marking debug builds', () => {
    expect(crashReportingOptions(ENV, false)?.environment).toBe('dev');
    expect(crashReportingOptions({ ...ENV, appEnv: 'prod' }, false)?.environment).toBe('prod');
    expect(crashReportingOptions(ENV, true)?.environment).toBe('dev-debug');
  });

  it('collects no personal data, screens, taps, requests, logs or performance traces', () => {
    const options = crashReportingOptions(ENV, false);
    expect(options).toMatchObject({
      dsn: DSN,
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
    });
    expect(options?.beforeSend).toBe(scrubEvent);
    expect(options?.beforeBreadcrumb).toBe(scrubBreadcrumb);
  });
});

describe('scrubText', () => {
  it('hides email addresses', () => {
    expect(scrubText('No account for alice.smith+x@example.co.uk here')).toBe(
      'No account for [email] here',
    );
  });

  it('hides JWTs, Supabase keys and bearer tokens', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.abc_DEF-123';
    expect(scrubText(`token ${jwt} end`)).toBe('token [token] end');
    expect(scrubText('key sb_publishable_AbC123_x and sb_secret_Zz9')).toBe('key [key] and [key]');
    expect(scrubText('Authorization: Bearer abc.def-123')).toBe('Authorization: Bearer [token]');
  });

  it('drops query strings and fragments from URLs, keeping the path', () => {
    expect(
      scrubText(
        'GET https://x.supabase.co/auth/v1/verify?token=123456&type=signup failed; see grow365://auth/callback#access_token=abc',
      ),
    ).toBe('GET https://x.supabase.co/auth/v1/verify failed; see grow365://auth/callback');
  });

  it('leaves ordinary text alone', () => {
    expect(scrubText('TypeError: undefined is not a function')).toBe(
      'TypeError: undefined is not a function',
    );
  });
});

describe('scrubEvent', () => {
  it('drops the user and request details and scrubs every string', () => {
    const event = {
      message: 'Failed for bob@example.com',
      user: { id: 'u1', email: 'bob@example.com', ip_address: '1.2.3.4' },
      request: {
        url: 'https://x.supabase.co/rest/v1/profiles?id=eq.1',
        headers: { apikey: 'sb_publishable_x' },
        cookies: { a: 'b' },
        data: { password: 'hunter2' },
        query_string: 'id=eq.1',
      },
      exception: {
        values: [{ type: 'Error', value: 'JWT eyJa.eyJb.c expired', stacktrace: { frames: [] } }],
      },
      breadcrumbs: [{ category: 'navigation', data: { to: '/groups/join/abc?password=pw' } }],
      extra: { note: ['bob@example.com'] },
    };
    const scrubbed = scrubEvent(event as never) as unknown as typeof event;
    expect(scrubbed.user).toBeUndefined();
    expect(scrubbed.message).toBe('Failed for [email]');
    expect(scrubbed.request).toEqual({ url: 'https://x.supabase.co/rest/v1/profiles' });
    expect(scrubbed.exception.values[0].value).toBe('JWT [token] expired');
    expect(scrubbed.breadcrumbs[0].data.to).toBe('/groups/join/abc');
    expect(scrubbed.extra.note).toEqual(['[email]']);
  });
});

describe('scrubBreadcrumb', () => {
  it('drops console lines and taps, which could carry names or typed text', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'x' })).toBeNull();
    expect(scrubBreadcrumb({ category: 'ui.click', message: 'Carol. More about them' })).toBeNull();
    expect(scrubBreadcrumb({ category: 'touch', message: 'x' })).toBeNull();
  });

  it('keeps navigation and requests, without query strings or bodies', () => {
    expect(
      scrubBreadcrumb({
        category: 'fetch',
        type: 'http',
        data: { url: 'https://x.supabase.co/rest/v1/journal_entries?id=eq.5', method: 'GET' },
      }),
    ).toEqual({
      category: 'fetch',
      type: 'http',
      data: { url: 'https://x.supabase.co/rest/v1/journal_entries', method: 'GET' },
    });
  });
});

describe('startCrashReporting', () => {
  beforeEach(() => jest.mocked(Sentry.init).mockClear());

  it('starts Sentry once when a DSN is set', () => {
    const result: EnvResult = { ok: true, env: ENV };
    expect(startCrashReporting(result, false)).toBe(true);
    expect(startCrashReporting(result, false)).toBe(true);
    expect(Sentry.init).toHaveBeenCalledTimes(1);
    expect(jest.mocked(Sentry.init).mock.calls[0][0]).toMatchObject({ dsn: DSN });
  });
});

describe('startCrashReporting when off', () => {
  beforeEach(() => {
    jest.resetModules();
  });

  it('does nothing without a DSN or with invalid settings', () => {
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fresh = require('@/lib/crashReporting') as typeof import('@/lib/crashReporting');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const sentry = require('@sentry/react-native') as typeof Sentry;
      expect(fresh.startCrashReporting({ ok: true, env: { ...ENV, sentryDsn: null } }, false)).toBe(
        false,
      );
      expect(fresh.startCrashReporting({ ok: false, problems: [] }, false)).toBe(false);
      expect(sentry.init).not.toHaveBeenCalled();
    });
  });
});
